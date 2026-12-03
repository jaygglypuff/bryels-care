/**
 * The send agent (ADR-146, docs/offline/design.md §4): one per browser tab, bound to ONE person.
 *
 * - Opens only that person's store (`bc-offline-u-<userId>`); a different person signing in gets their own store, so
 *   one person's saved work is never shown to, or sent as, another person.
 * - Sends on the `online` event, when the tab comes back to the front, every 15 s while online, after each save, on
 *   "Send now" and when the service worker asks (Background Sync). One sender per person (Web Locks).
 * - Refreshes the person's authorization snapshot on every send and every 30 min, and their offline data for the
 *   current site when missing or older than 1 hour (A-OFF-13).
 * - Sign-out sends what it can, then deletes the person's offline data and keeps their unsent work (A-OFF-12).
 *
 * Publishes a small state object for the indicator and the pages (useSyncExternalStore).
 */
import Dexie from "dexie";
import { deviceKeyOf, resetDeviceKey } from "./device";
import { migrateLegacyStore } from "./migrate";
import { type EnqueueInput, OfflineRefused, enqueue, flush, outboxStats, pruneSynced, recoverInterrupted, resetForSyncNow, restartSchedule, unsentCommands, waitingFor } from "./outbox";
import type { OutboxStats } from "./outbox";
import { cachedPaperPack, cachedPaperPacks, httpPackFetcher, refreshPaperPacks, savePaperPack } from "./paper-packs";
import { REFERENCE_AUTO_REFRESH_MS, isReferenceStale } from "./policy";
import { OFFLINE_COMMANDS, type AuthSnapshot } from "./protocol";
import { referenceTimes, saveReference } from "./reference-cache";
import { DEVICE_KEYS, DeviceDb, META, OfflineDb, type OutboxEntry, clearForSignOut, deviceGet, deviceSet, getMeta, getSnapshot, log, nextDeviceSequence, personDbName, setMeta } from "./store";
import { TransportError, fetchReference, fetchSnapshot, httpTransport, postDiscards, requestRegistration } from "./transport";

export type SyncState = {
  ready: boolean;
  supported: boolean;
  /** The person whose store is open (null: nobody signed in on this device). */
  userId: string | null;
  online: boolean;
  syncing: boolean;
  needsSignIn: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  stats: OutboxStats;
  snapshot: AuthSnapshot | null;
  referenceAt: Record<string, string>;
  truncated: Record<string, boolean>;
  permissionsChangedAt: string | null;
  deviceKey: string | null;
};

const EMPTY_STATS: OutboxStats = { pending: 0, syncing: 0, synced: 0, failed: 0, conflict: 0, oldestPendingAt: null };
const INITIAL: SyncState = {
  ready: false,
  supported: true,
  userId: null,
  online: true,
  syncing: false,
  needsSignIn: false,
  lastSyncAt: null,
  lastError: null,
  stats: EMPTY_STATS,
  snapshot: null,
  referenceAt: {},
  truncated: {},
  permissionsChangedAt: null,
  deviceKey: null,
};

const TICK_MS = 15_000;
const SNAPSHOT_REFRESH_MS = 30 * 60_000;
export const BACKGROUND_SYNC_TAG = "bc-send";
const TASK_PERMISSIONS = Object.values(OFFLINE_COMMANDS).map((c) => c.permission as string);

/** What the indicator counts (the server's open list when known; the phone's own refused rows otherwise). */
export function indicatorCounts(s: SyncState) {
  const waiting = s.stats.pending + s.stats.syncing + s.stats.failed;
  const problems = s.snapshot?.openProblems ?? s.stats.conflict;
  return { waiting, stuck: s.stats.failed, problems };
}

class SyncAgent {
  private state: SyncState = INITIAL;
  private listeners = new Set<() => void>();
  private device: DeviceDb | null = null;
  private db: OfflineDb | null = null;
  private starting: Promise<void> | null = null;
  private startedFor: string | null | undefined = undefined;
  private flushing: Promise<void> | null = null;
  private lastSnapshotAt = 0;
  private wired = false;
  private key: string | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(p: Partial<SyncState>) {
    this.state = { ...this.state, ...p };
    for (const l of this.listeners) l();
  }

  private deviceDb(): DeviceDb {
    if (!this.device) this.device = new DeviceDb();
    return this.device;
  }

  get deviceKey(): string | null {
    return this.key;
  }

  /**
   * Starts once per tab for one person. `userId` is the person the server says is signed in; null (the static Offline
   * page) means "the person who signed in last on this device".
   */
  start(userId: string | null = null): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    if (!("indexedDB" in window)) {
      this.set({ supported: false, ready: true, online: navigator.onLine });
      return Promise.resolve();
    }
    if (this.starting && (userId === null || userId === this.startedFor)) return this.starting;
    this.startedFor = userId;
    this.starting = this.boot(userId);
    return this.starting;
  }

  private async boot(userId: string | null) {
    const device = this.deviceDb();
    this.key = await deviceKeyOf(device, safeLocalStorage()).catch(() => null);
    await migrateLegacyStore().catch(() => undefined);
    if (userId) await deviceSet(device, DEVICE_KEYS.activeUserId, userId);
    const uid = userId ?? (await deviceGet<string>(device, DEVICE_KEYS.activeUserId));
    if (this.db && this.db.name !== (uid ? personDbName(uid) : "")) {
      this.db.close();
      this.db = null;
    }
    this.state = { ...INITIAL, userId: uid, online: navigator.onLine, deviceKey: this.key };
    if (uid) {
      this.db = new OfflineDb(personDbName(uid));
      await recoverInterrupted(this.db);
      await this.refreshState();
    }
    this.set({ ready: true });
    this.wire();
    if (uid && navigator.onLine && userId) {
      await this.refreshSnapshot().catch(() => undefined);
      await this.autoRefreshReference().catch(() => undefined);
    }
    await this.flushNow();
  }

  private wire() {
    if (this.wired) return;
    this.wired = true;
    window.addEventListener("online", () => {
      this.set({ online: true });
      if (this.db) void restartSchedule(this.db, new Date()).then(() => this.flushNow());
    });
    window.addEventListener("offline", () => this.set({ online: false }));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void this.flushNow();
    });
    // The service worker asks an open tab to send (Background Sync, sw.ts).
    navigator.serviceWorker?.addEventListener?.("message", (e: MessageEvent) => {
      if (e.data && e.data.type === "bc-send") void this.flushNow();
    });
    setInterval(() => void this.tick(), TICK_MS);
  }

  private async tick() {
    if (!navigator.onLine || !this.db) return;
    if (Date.now() - this.lastSnapshotAt > SNAPSHOT_REFRESH_MS && this.startedFor) await this.refreshSnapshot().catch(() => undefined);
    await this.flushNow();
    await this.autoRefreshReference().catch(() => undefined);
  }

  async refreshState() {
    const db = this.db;
    if (!db) return;
    await pruneSynced(db, new Date());
    this.set({
      stats: await outboxStats(db),
      snapshot: await getSnapshot(db),
      referenceAt: await referenceTimes(db),
      truncated: (await getMeta<Record<string, boolean>>(db, META.truncated)) ?? {},
      lastSyncAt: await getMeta<string>(db, META.lastSyncAt),
      permissionsChangedAt: await getMeta<string>(db, META.permissionsChanged),
    });
  }

  /** GET /api/v1/sync/snapshot; handles a device an administrator removed and a session that ended. */
  async refreshSnapshot(): Promise<AuthSnapshot | null> {
    const db = this.db;
    const uid = this.state.userId;
    if (!db || !uid) return null;
    try {
      let snap = await fetchSnapshot(this.key);
      this.lastSnapshotAt = Date.now();
      if (snap.userId !== uid) {
        // Another person's session in this browser (e.g. the Offline page after someone else signed in): not ours.
        this.set({ online: true, needsSignIn: true });
        return null;
      }
      if (snap.device?.status === "removed") {
        // An administrator removed this device: its offline data goes; unsent work stays for its owner; a new key.
        await clearForSignOut(db);
        this.key = await resetDeviceKey(this.deviceDb(), safeLocalStorage());
        await log(db, "reset", "device removed by an administrator; offline data deleted and a new device key made");
        snap = await fetchSnapshot(this.key);
      }
      await setMeta(db, META.snapshot, snap);
      this.set({ online: true, needsSignIn: false, lastError: null, deviceKey: this.key });
      await this.refreshState();
      return snap;
    } catch (e) {
      if (e instanceof TransportError && e.kind === "unauthenticated") {
        // An ended sign-in blocks new offline work at once; what is saved stays.
        const stored = await getSnapshot(db);
        if (stored) await setMeta(db, META.snapshot, { ...stored, sessionExpiresAt: new Date().toISOString() });
        this.set({ needsSignIn: true });
        await this.refreshState();
        return null;
      }
      if (e instanceof TransportError && e.kind === "network") this.set({ online: false });
      throw e;
    }
  }

  /** Sends what is due. One sender per person across tabs (Web Locks where the browser has them). */
  async flushNow(): Promise<void> {
    if (!this.db || !this.state.userId) return;
    if (this.flushing) return this.flushing;
    const db = this.db;
    const owner = this.state.userId;
    this.flushing = (async () => {
      this.set({ syncing: true });
      try {
        const run = async () => {
          const sum = await flush(db, { transport: httpTransport(() => this.key), now: () => new Date(), owner });
          if (sum.sent) {
            this.set({ online: !sum.transportError, needsSignIn: sum.needsSignIn || sum.otherPerson, lastError: sum.transportError ? `Could not reach the server (${sum.transportError}).` : null });
          }
        };
        const locks = (navigator as Navigator & { locks?: { request: (name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => Promise<void>) => Promise<void> } }).locks;
        if (locks?.request) await locks.request(`bc-send-${owner}`, { ifAvailable: true }, async (lock) => (lock ? run() : undefined));
        else await run();
      } catch (e) {
        this.set({ lastError: e instanceof Error ? e.message : "Could not send." });
      } finally {
        await this.refreshState().catch(() => undefined);
        this.set({ syncing: false });
        this.flushing = null;
      }
    })();
    return this.flushing;
  }

  /** "Send now": what was tried many times gets a fresh budget; then send, then refresh sign-in and offline data. */
  async syncNow(siteId?: string) {
    if (!this.db) return;
    await resetForSyncNow(this.db, new Date());
    await this.flushNow();
    await this.refreshSnapshot().catch(() => undefined);
    const site = siteId ?? this.state.snapshot?.currentSiteId;
    if (site) await this.refreshReference(site).catch(() => undefined);
  }

  async refreshReference(siteId: string) {
    if (!this.db) return;
    const ref = await fetchReference(siteId, this.key);
    await saveReference(this.db, ref);
    await this.refreshState();
  }

  /** ADR-146: offline data saved by itself for the current site when the person has an offline task there. */
  private async autoRefreshReference() {
    const snap = this.state.snapshot;
    if (!snap || !this.db || !navigator.onLine) return;
    const now = new Date();
    const sites = new Set([snap.currentSiteId, ...Object.keys(this.state.referenceAt)]);
    for (const siteId of sites) {
      const hasTask = (snap.permissions[siteId] ?? []).some((p) => TASK_PERMISSIONS.includes(p));
      if (!hasTask) continue;
      const at = this.state.referenceAt[siteId];
      if (!at || now.getTime() - new Date(at).getTime() > REFERENCE_AUTO_REFRESH_MS || isReferenceStale(at, now, snap.policy.fullRefreshAfterHours)) await this.refreshReference(siteId);
    }
  }

  /** Saves one task for later. Throws OfflineRefused with the plain reason. */
  async enqueue(input: EnqueueInput): Promise<OutboxEntry> {
    if (!this.db) throw new OfflineRefused("no_snapshot", "Sign in on this phone with Wi-Fi once first.");
    const device = this.deviceDb();
    const entry = await enqueue(this.db, input, { now: new Date(), sequence: () => nextDeviceSequence(device) });
    await this.refreshState();
    void registerBackgroundSend();
    if (navigator.onLine) void this.flushNow();
    return entry;
  }

  /** Work of one record still waiting on this phone (e.g. one ingredient of a batch). */
  async waiting(recordKey: string): Promise<OutboxEntry[]> {
    return this.db ? waitingFor(this.db, recordKey) : [];
  }

  async registerDevice(a: { label: string; deviceClass: string; siteId: string }) {
    const ua = navigator.userAgent;
    const platform = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : /windows/i.test(ua) ? "windows" : /mac os/i.test(ua) ? "macos" : "other";
    const browser = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : null;
    const key = this.key ?? (await deviceKeyOf(this.deviceDb(), safeLocalStorage()));
    const r = await requestRegistration({ deviceKey: key, label: a.label, platform, browser, deviceClass: a.deviceClass, siteId: a.siteId });
    await this.refreshSnapshot().catch(() => undefined);
    return r;
  }

  async unsent(): Promise<OutboxEntry[]> {
    return this.db ? unsentCommands(this.db) : [];
  }

  async listQueue(): Promise<OutboxEntry[]> {
    return this.db ? (await this.db.outbox.toArray()).sort((a, b) => b.sequence - a.sequence) : [];
  }

  /** Removes one unsent command (audited on the server as `platform.sync_command.discarded`; needs internet). */
  async removeFromQueue(id: string) {
    const db = this.db;
    if (!db) return;
    const e = await db.outbox.get(id);
    if (!e || (e.status !== "pending" && e.status !== "failed")) throw new OfflineRefused("state", "Only things not sent yet can be removed.");
    await postDiscards({ reason: "removed_from_queue", commands: [{ id: e.id, type: e.type, siteId: e.siteId, clientCreatedAt: e.createdAt, summary: e.summary, status: e.status }] }, this.key);
    await db.outbox.delete(id);
    await this.refreshState();
  }

  /**
   * Sign-out (ADR-146, A-OFF-12): sends what it can (while online, up to 8 s), then deletes this person's offline data
   * and paper copies; unsent work stays for them. Never needs the server. Returns how many stayed.
   */
  async signOut(): Promise<number> {
    if (typeof window === "undefined") return 0;
    await this.start();
    const db = this.db;
    let left = 0;
    if (db) {
      if (navigator.onLine) await Promise.race([this.flushNow(), new Promise((r) => setTimeout(r, 8000))]);
      left = await clearForSignOut(db);
      if (left === 0) {
        db.close();
        await Dexie.delete(db.name).catch(() => undefined);
        this.db = null;
      }
    }
    await deviceSet(this.deviceDb(), DEVICE_KEYS.activeUserId, null).catch(() => undefined);
    if ("caches" in window) {
      for (const name of await caches.keys()) if (!name.includes("precache")) await caches.delete(name);
    }
    this.starting = null;
    this.startedFor = undefined;
    this.state = { ...INITIAL, ready: true, deviceKey: this.key };
    for (const l of this.listeners) l();
    return left;
  }

  /**
   * ADR-134: paper batch record packs of today's and the next batches, saved for printing with no internet. `userId` is
   * the person signed in (the server's answer on app pages, the stored person on the Offline page).
   */
  async refreshPaperPacks(userId: string) {
    await this.start(userId);
    return this.db ? refreshPaperPacks(this.db, userId, httpPackFetcher) : { saved: 0, kept: 0, removed: 0 };
  }

  /** Downloads and saves the pack of one batch (the batch page). Null when the batch has no pack yet. */
  async savePaperPackOf(userId: string, batchId: string) {
    await this.start(userId);
    const p = await httpPackFetcher.pack(batchId);
    return p && this.db ? savePaperPack(this.db, userId, p) : null;
  }

  async paperPack(userId: string, batchId: string) {
    await this.start(userId);
    return this.db ? cachedPaperPack(this.db, userId, batchId) : null;
  }

  async paperPacks(userId: string) {
    await this.start(userId);
    return this.db ? cachedPaperPacks(this.db, userId) : [];
  }

  /** Saved offline data for the capture screens. */
  async reference() {
    const db = this.db;
    if (!db) return { materials: [], locations: [], lots: [], counts: [], batches: [] };
    return { materials: await db.materials.toArray(), locations: await db.locations.toArray(), lots: await db.lots.toArray(), counts: await db.counts.toArray(), batches: await db.batches.toArray() };
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Asks the browser to wake the service worker when the connection is back (Chrome on Android; elsewhere a no-op). */
export async function registerBackgroundSend() {
  try {
    // getRegistration, not `ready`: `ready` never settles where no service worker is installed (next dev).
    const reg = (await navigator.serviceWorker?.getRegistration()) as (ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }) | undefined;
    await reg?.sync?.register(BACKGROUND_SYNC_TAG);
  } catch {
    // Not supported or not allowed: the open tab sends on the `online` event instead.
  }
}

let agent: SyncAgent | null = null;
export function syncAgent(): SyncAgent {
  if (!agent) agent = new SyncAgent();
  return agent;
}
export const SERVER_STATE: SyncState = INITIAL;
export { OfflineRefused };
