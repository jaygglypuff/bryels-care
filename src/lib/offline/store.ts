/**
 * The phone's local stores (IndexedDB via Dexie; ADR-146, docs/offline/design.md §4).
 *
 * - One database per person, `bc-offline-u-<userId>` (`OfflineDb`): their outbox, a little meta (the authorization
 *   snapshot, times, the last sequence), offline data for their sites, paper batch record copies and a short log.
 *   A person's screens only open their own database, so one person's saved work is never shown to, or sent as,
 *   another person. Sign-out deletes the offline data and keeps the unsent commands (A-OFF-12).
 * - One small database per device, `bc-offline-device` (`DeviceDb`): the device key, the device-wide command sequence
 *   and who signed in last (for the static No internet page and the service worker). No business data.
 * - The W4D database `bryels-care-offline` is moved once by `migrateLegacyStore` and deleted.
 *
 * No prices, costs, payroll or personal data are ever stored.
 */
import Dexie, { type Table } from "dexie";
import type { AuthSnapshot, ReferenceBatch, ReferenceCount, ReferenceLocation, ReferenceLot, ReferenceMaterial, SyncConflictReason } from "./protocol";

/** The W4D device-wide database (before ADR-146). */
export const LEGACY_DB_NAME = "bryels-care-offline";
/** @deprecated kept for imports that name the old store; use `personDbName`. */
export const OFFLINE_DB_NAME = LEGACY_DB_NAME;
export const DEVICE_DB_NAME = "bc-offline-device";
export const PERSON_DB_PREFIX = "bc-offline-u-";
export const personDbName = (userId: string) => `${PERSON_DB_PREFIX}${userId}`;

/** Device-side outbox status (docs/offline-sync.md §4.2); words in `words.ts` ITEM_WORD. */
export type OutboxStatus = "pending" | "syncing" | "synced" | "failed" | "conflict";

export type OutboxEntry = {
  id: string;
  idempotencyKey: string;
  type: string;
  payload: Record<string, unknown>;
  siteId: string;
  /** Plain-language line for the lists and the sign-out warning, e.g. "Purified Water 17.821 kg". */
  summary: string;
  /** Device time when the person saved it. */
  createdAt: string;
  sequence: number;
  /** ADR-146: the record it changes (FIFO per record), e.g. `batch_material:<id>`. Absent on W4D rows (= own key). */
  recordKey?: string;
  dependsOn: string | null;
  authSnapshotIssuedAt: string;
  authSnapshotSessionId: string | null;
  /** The person who saved it: the only person it is ever sent as (ADR-146). */
  authSnapshotUserId: string;
  status: OutboxStatus;
  attempts: number;
  /** Epoch ms of the next send attempt. */
  nextAttemptAt: number;
  lastError: string | null;
  errorCode: string | null;
  reasonCode: SyncConflictReason | null;
  conflictId: string | null;
  appliedEntityNumber: string | null;
  /** Server time when it was received (from the answer), for the person's list. */
  receivedAt?: string | null;
  updatedAt: string;
};

/**
 * ADR-134: a printable paper batch record pack kept on the device for printing with no internet. The server only sends
 * packs the signed-in person may see (batch and documents, at their sites); the copies are deleted at sign-out.
 */
export type CachedPaperPack = {
  batchId: string;
  siteId: string;
  batchNumber: string;
  productName: string;
  status: string;
  plannedStartOn: string | null;
  packId: string;
  version: string;
  madeAtText: string;
  pages: { reference: string; documentNumber: string | null; stepNo: number; stepName: string; status: string }[];
  html: string;
  /** Who the copy was downloaded for (the person signed in). */
  userId: string;
  savedAt: string;
};

export type MetaRow = { key: string; value: unknown };
export type SyncLogRow = { id?: number; at: string; kind: "flush" | "refresh" | "discard" | "reset" | "error"; detail: string };

type Deps = { indexedDB: IDBFactory; IDBKeyRange: typeof IDBKeyRange };

export class OfflineDb extends Dexie {
  outbox!: Table<OutboxEntry, string>;
  meta!: Table<MetaRow, string>;
  materials!: Table<ReferenceMaterial, string>;
  locations!: Table<ReferenceLocation, string>;
  lots!: Table<ReferenceLot, string>;
  counts!: Table<ReferenceCount, string>;
  batches!: Table<ReferenceBatch, string>;
  syncLog!: Table<SyncLogRow, number>;
  paperPacks!: Table<CachedPaperPack, string>;

  constructor(name: string, deps?: Deps) {
    super(name, deps);
    this.version(1).stores({
      outbox: "id, status, sequence, siteId",
      meta: "key",
      materials: "id, code",
      locations: "id, siteId, code",
      lots: "id, siteId, lotNumber, materialId",
      counts: "id, siteId",
      batches: "id, siteId",
      syncLog: "++id, at",
    });
    // ADR-134: printable paper batch records.
    this.version(2).stores({ paperPacks: "batchId, siteId, userId" });
    // ADR-146: FIFO per record; a second tap with the same form key finds the first entry.
    this.version(3).stores({ outbox: "id, status, sequence, siteId, recordKey, idempotencyKey" });
  }
}

/** The device's own small store (ADR-146). */
export class DeviceDb extends Dexie {
  kv!: Table<MetaRow, string>;
  constructor(name = DEVICE_DB_NAME, deps?: Deps) {
    super(name, deps);
    this.version(1).stores({ kv: "key" });
  }
}

export const DEVICE_KEYS = { deviceKey: "device_key", sequence: "next_sequence", activeUserId: "active_user_id" } as const;

export async function deviceGet<T>(d: DeviceDb, key: string): Promise<T | null> {
  return ((await d.kv.get(key))?.value as T | undefined) ?? null;
}
export async function deviceSet(d: DeviceDb, key: string, value: unknown) {
  await d.kv.put({ key, value });
}

/**
 * Reserves the next command number of this device. One read-write transaction, so two tabs (or a tab and the service
 * worker) never get the same number (audit O-12). Numbers are shared by everyone on the device: the server keeps them
 * unique per registered device. Gaps are harmless; order is what matters.
 */
export async function nextDeviceSequence(d: DeviceDb, seedFrom = 1): Promise<number> {
  return d.transaction("rw", d.kv, async () => {
    const cur = (await deviceGet<number>(d, DEVICE_KEYS.sequence)) ?? seedFrom;
    const n = Number.isSafeInteger(cur) && cur > 0 ? cur : 1;
    await deviceSet(d, DEVICE_KEYS.sequence, n + 1);
    return n;
  });
}

export const META = {
  snapshot: "snapshot",
  /** siteId → ISO time of the last full reference refresh. */
  reference: "reference",
  /** siteId → true when a cap cut the saved list. */
  truncated: "reference_truncated",
  lastSyncAt: "last_sync_at",
  permissionsChanged: "permissions_changed",
} as const;

export async function getMeta<T>(db: OfflineDb, key: string): Promise<T | null> {
  return ((await db.meta.get(key))?.value as T | undefined) ?? null;
}
export async function setMeta(db: OfflineDb, key: string, value: unknown) {
  await db.meta.put({ key, value });
}

export const getSnapshot = (db: OfflineDb) => getMeta<AuthSnapshot>(db, META.snapshot);

export async function log(db: OfflineDb, kind: SyncLogRow["kind"], detail: string, now = new Date()) {
  await db.syncLog.add({ at: now.toISOString(), kind, detail: detail.slice(0, 300) });
  const n = await db.syncLog.count();
  if (n > 200) {
    const old = await db.syncLog.orderBy("id").limit(n - 200).primaryKeys();
    await db.syncLog.bulkDelete(old);
  }
}

/** Removes every table of the store (device removed by an administrator). */
export async function wipe(db: OfflineDb) {
  await db.transaction("rw", [db.outbox, db.meta, db.materials, db.locations, db.lots, db.counts, db.batches, db.syncLog, db.paperPacks], async () => {
    await Promise.all([db.outbox.clear(), db.meta.clear(), db.materials.clear(), db.locations.clear(), db.lots.clear(), db.counts.clear(), db.batches.clear(), db.syncLog.clear(), db.paperPacks.clear()]);
  });
}

/**
 * Sign-out (ADR-146, A-OFF-12): offline data, paper copies, meta and the log go; commands the server has not
 * decided stay for this person and are sent the next time they sign in here. Returns how many stayed.
 */
export async function clearForSignOut(db: OfflineDb): Promise<number> {
  return db.transaction("rw", [db.outbox, db.meta, db.materials, db.locations, db.lots, db.counts, db.batches, db.syncLog, db.paperPacks], async () => {
    await Promise.all([db.materials.clear(), db.locations.clear(), db.lots.clear(), db.counts.clear(), db.batches.clear(), db.syncLog.clear(), db.paperPacks.clear()]);
    // The snapshot goes too: nobody can save new work for later in this person's name until they sign in again.
    await db.meta.clear();
    // Decided ones (sent, could not save) are on the server and on the person's page; keep only what is unsent.
    await db.outbox.where("status").anyOf(["synced", "conflict"]).delete();
    await db.outbox.where("status").equals("syncing").modify({ status: "pending" });
    return db.outbox.count();
  });
}
