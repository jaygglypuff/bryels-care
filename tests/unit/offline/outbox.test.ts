/**
 * Phone outbox and retry rules (ADR-146; US-7-02, US-7-03; docs/offline/design.md §4) on fake-indexeddb with a
 * fixed clock: persistence across restarts, FIFO per person and per record with stable ids and keys, duplicate taps,
 * the A-OFF-08 backoff and attempt limit, terminal server decisions, dependency_failed, person scoping (never sent as
 * another person, kept at sign-out), the device key and sequence, and the move from the W4D store.
 */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { uuidv7 } from "uuidv7";
import { OFFLINE_WORKFLOWS as SCHEMA_WORKFLOWS, SYNC_CONFLICT_REASONS as SCHEMA_REASONS } from "@/db/schema/offline";
import { OfflineRefused, type Transport, type TransportResult, dueBatch, enqueue, flush, outboxStats, pruneSynced, recoverInterrupted, resetForSyncNow, unsentCommands, waitingFor } from "@/lib/offline/outbox";
import { canQueueOffline, isReferenceStale, isTransientStatus, queueAgeWarning, retryDelayMs } from "@/lib/offline/policy";
import { OFFLINE_WORKFLOWS, SYNC_CONFLICT_REASONS, type AuthSnapshot, type SyncCommandWire } from "@/lib/offline/protocol";
import { deviceKeyOf, resetDeviceKey } from "@/lib/offline/device";
import { migrateLegacyStore } from "@/lib/offline/migrate";
import { saveReference } from "@/lib/offline/reference-cache";
import { DeviceDb, LEGACY_DB_NAME, META, OfflineDb, clearForSignOut, nextDeviceSequence, personDbName, setMeta, wipe } from "@/lib/offline/store";

const SITE = "0199f6a2-1c2b-7d3e-8f40-123456789abc";
const OTHER = "0199f6a2-1c2b-7d3e-8f40-123456789abd";
const T0 = new Date("2026-10-25T08:00:00Z");
const H = 3_600_000;

function snapshot(o: Partial<AuthSnapshot> = {}, at = T0): AuthSnapshot {
  return {
    userId: "0199f6a2-1c2b-7d3e-8f40-0000000000aa",
    displayName: "Lito Pascual",
    organizationId: "0199f6a2-1c2b-7d3e-8f40-0000000000bb",
    sessionId: "0199f6a2-1c2b-7d3e-8f40-0000000000cc",
    issuedAt: at.toISOString(),
    expiresAt: new Date(at.getTime() + 12 * H).toISOString(),
    sessionExpiresAt: new Date(at.getTime() + 24 * H).toISOString(),
    currentSiteId: SITE,
    sites: [{ id: SITE, code: "NFD", name: "North Fields Plant" }],
    permissions: { [SITE]: ["inventory.stock_count.submit", "production.dispense_record.create"] },
    siteWorkflows: { [SITE]: ["dispensing", "stock_count"] },
    device: { id: "0199f6a2-1c2b-7d3e-8f40-0000000000dd", status: "active", label: "Tablet 1", siteId: SITE, siteCode: "NFD", allowedWorkflows: ["stock_count", "dispensing"] },
    policy: { retryScheduleSeconds: [5, 30, 120, 600, 1800], maxAttempts: 3, maxQueueAgeHours: 72, snapshotMaxAgeHours: 12, fullRefreshAfterHours: 24, clockSkewFlagMinutes: 10 },
    serverTime: at.toISOString(),
    ...o,
  };
}

let dbSeq = 0;
async function freshDb(snap: AuthSnapshot | null = snapshot()) {
  const name = `test-offline-${++dbSeq}`;
  const db = new OfflineDb(name);
  if (snap) await setMeta(db, META.snapshot, snap);
  return { db, name };
}

let seq = 0;
const countPayload = () => ({ countId: uuidv7(), locationId: uuidv7(), lotId: uuidv7(), qty: "12" });
const add = (db: OfflineDb, now = T0, extra: Partial<Parameters<typeof enqueue>[1]> = {}) =>
  enqueue(db, { type: "inventory.stock_count.record", payload: countPayload(), siteId: SITE, summary: "Count line", ...extra }, { now, sequence: () => ++seq });
const weigh = (db: OfflineDb, batchMaterialId: string, now = T0, extra: Partial<Parameters<typeof enqueue>[1]> = {}) =>
  enqueue(db, { type: "production.dispense_record.create", payload: { batchId: uuidv7(), batchMaterialId, lotRef: "BC:LOT:L-2612-00010", lotVia: "scan", qty: "500", uom: "g" }, siteId: SITE, summary: "Purified Water 500 g", ...extra }, { now, sequence: () => ++seq });

/** A transport that records what it was sent and answers from a script. */
function scripted(answers: ((cmds: SyncCommandWire[]) => TransportResult)[]) {
  const calls: SyncCommandWire[][] = [];
  const t: Transport = async (cmds) => {
    calls.push(cmds);
    const a = answers.shift();
    if (!a) throw new Error("unexpected send");
    return a(cmds);
  };
  return { t, calls };
}
const allApplied = (cmds: SyncCommandWire[]): TransportResult => ({ kind: "ok", results: cmds.map((c) => ({ id: c.id, status: "applied" as const })), snapshot: snapshot(), permissionsChanged: false });

describe("retry schedule and policy (A-OFF-08, A-OFF-02)", () => {
  it("waits 5 s, 30 s, 2 min, 10 min, 30 min, then 30 min again, each ±20 %", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map((n) => retryDelayMs(n, undefined, 0.5))).toEqual([5000, 30000, 120000, 600000, 1800000, 1800000, 1800000]);
    expect(retryDelayMs(1, undefined, 0)).toBe(4000);
    expect(retryDelayMs(1, undefined, 0.99999999)).toBeLessThanOrEqual(6000);
    expect(retryDelayMs(2, [7], 0.5)).toBe(7000);
  });

  it("treats timeouts, 429 and 5xx as transient; other answers are decisions", () => {
    expect([408, 429, 500, 502, 503].every(isTransientStatus)).toBe(true);
    expect([400, 401, 403, 404, 409, 422].some(isTransientStatus)).toBe(false);
  });

  it("offline.auth_snapshot_too_old / expired session / device grant / permission decide whether work may be queued", () => {
    const s = snapshot();
    expect(canQueueOffline(null, "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "no_snapshot" });
    expect(canQueueOffline(s, "inventory.stock_count.record", SITE, new Date(T0.getTime() + H)).ok).toBe(true);
    expect(canQueueOffline(s, "inventory.stock_count.record", SITE, new Date(T0.getTime() + 12 * H + 1))).toMatchObject({ ok: false, code: "snapshot_expired" });
    expect(canQueueOffline(snapshot({ sessionExpiresAt: new Date(T0.getTime() + H).toISOString() }), "inventory.stock_count.record", SITE, new Date(T0.getTime() + 2 * H))).toMatchObject({ ok: false, code: "session_expired" });
    expect(canQueueOffline(s, "quality.disposition.approve", SITE, T0)).toMatchObject({ ok: false, code: "not_offline_capable" });
    expect(canQueueOffline(s, "inventory.stock_count.record", OTHER, T0)).toMatchObject({ ok: false, code: "site_not_allowed" });
    // ADR-146: stock moves are not an offline task any more.
    expect(canQueueOffline(s, "inventory.movement.transfer", SITE, T0)).toMatchObject({ ok: false, code: "not_offline_capable" });
    // ADR-146 (A-OFF-11): no registered device needed unless the site turns it on; a stopped device is always refused.
    const anon = snapshot({ device: null });
    expect(canQueueOffline(anon, "inventory.stock_count.record", SITE, T0).ok).toBe(true);
    expect(canQueueOffline(anon, "production.dispense_record.create", SITE, T0).ok).toBe(true);
    expect(canQueueOffline(snapshot({ device: null, requireRegisteredDevice: true }), "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "device_not_registered" });
    expect(canQueueOffline(snapshot({ requireRegisteredDevice: true }), "inventory.stock_count.record", SITE, T0).ok).toBe(true);
    expect(canQueueOffline(snapshot({ device: { ...s.device!, status: "suspended" } }), "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "device_blocked" });
    expect(canQueueOffline(snapshot({ device: { ...s.device!, status: "removed" } }), "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "device_blocked" });
    // The reason is in plain words (ADR-146).
    expect(canQueueOffline(null, "inventory.stock_count.record", SITE, T0)).toMatchObject({ message: expect.stringMatching(/Open the app once with Wi-Fi/) });
    expect(canQueueOffline(snapshot({ siteWorkflows: { [SITE]: ["dispensing"] } }), "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "workflow_not_allowed" });
    expect(canQueueOffline(snapshot({ permissions: { [SITE]: [] } }), "inventory.stock_count.record", SITE, T0)).toMatchObject({ ok: false, code: "permission_missing" });
  });

  it("warns before the queue age limit (A-OFF-09) and marks reference data stale after 24 h (A-OFF-01)", () => {
    const created = T0.toISOString();
    expect(queueAgeWarning(created, new Date(T0.getTime() + 10 * H), 72)).toBeNull();
    expect(queueAgeWarning(created, new Date(T0.getTime() + 60 * H), 72)).toEqual({ hoursLeft: 12, expired: false });
    expect(queueAgeWarning(created, new Date(T0.getTime() + 73 * H), 72)).toEqual({ hoursLeft: 0, expired: true });
    expect(isReferenceStale(null, T0, 24)).toBe(true);
    expect(isReferenceStale(new Date(T0.getTime() - 23 * H).toISOString(), T0, 24)).toBe(false);
    expect(isReferenceStale(new Date(T0.getTime() - 25 * H).toISOString(), T0, 24)).toBe(true);
  });

  it("device and server catalogues agree", () => {
    expect([...OFFLINE_WORKFLOWS]).toEqual([...SCHEMA_WORKFLOWS]);
    expect([...SYNC_CONFLICT_REASONS]).toEqual([...SCHEMA_REASONS]);
  });
});

describe("outbox (US-7-02)", () => {
  it("refuses to queue with an expired snapshot or an invalid payload; keeps the queue", async () => {
    const { db } = await freshDb();
    await expect(add(db, new Date(T0.getTime() + 13 * H))).rejects.toBeInstanceOf(OfflineRefused);
    await expect(enqueue(db, { type: "inventory.stock_count.record", payload: { countId: "x" }, siteId: SITE, summary: "bad" }, { now: T0, sequence: () => ++seq })).rejects.toMatchObject({ code: "validation" });
    expect(await db.outbox.count()).toBe(0);
  });

  it("offline.tab_closed_pending / offline.app_restart: queued commands survive a new store instance and flush once, in order", async () => {
    const { db, name } = await freshDb();
    const a = await add(db);
    const b = await add(db);
    const c = await add(db);
    db.close();
    const reopened = new OfflineDb(name);
    expect(await reopened.outbox.count()).toBe(3);
    const s = scripted([allApplied]);
    const sum = await flush(reopened, { transport: s.t, now: () => T0 });
    expect(sum).toMatchObject({ sent: 3, synced: 3 });
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0].map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    expect(s.calls[0][0]).toMatchObject({ idempotencyKey: a.idempotencyKey, authSnapshotUserId: snapshot().userId, clientSequence: a.sequence });
    expect(await flush(reopened, { transport: s.t, now: () => T0 })).toMatchObject({ sent: 0 });
  });

  it("a command left `syncing` by a crash goes back to pending and is resent with the same id and key", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    await db.outbox.update(a.id, { status: "syncing" });
    await recoverInterrupted(db);
    const s = scripted([allApplied]);
    await flush(db, { transport: s.t, now: () => T0 });
    expect(s.calls[0][0]).toMatchObject({ id: a.id, idempotencyKey: a.idempotencyKey });
  });

  it("offline.partial_connectivity / replay_after_lost_response: a transport failure backs off and resends the batch unchanged", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    const s = scripted([() => ({ kind: "transient", message: "the request timed out" }), allApplied]);
    const first = await flush(db, { transport: s.t, now: () => T0, random: () => 0.5 });
    expect(first).toMatchObject({ sent: 1, retrying: 1, transportError: "the request timed out" });
    const row = await db.outbox.get(a.id);
    expect(row).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: T0.getTime() + 5000 });
    // Not due yet: nothing is sent.
    expect((await flush(db, { transport: s.t, now: () => new Date(T0.getTime() + 4000) })).sent).toBe(0);
    await flush(db, { transport: s.t, now: () => new Date(T0.getTime() + 5000) });
    expect(s.calls).toHaveLength(2);
    expect(s.calls[1][0]).toEqual(s.calls[0][0]);
    expect((await db.outbox.get(a.id))?.status).toBe("synced");
  });

  it("offline.retry_max_attempts_failed: after max attempts the command is `failed` and no longer sent; Sync now gives it one fresh budget", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    const fail = () => ({ kind: "transient", message: "no connection" }) as TransportResult;
    const s = scripted([fail, fail, fail, allApplied]);
    let t = T0.getTime();
    for (let i = 0; i < 3; i++) {
      await flush(db, { transport: s.t, now: () => new Date(t), random: () => 0.5 });
      t += 2 * H;
    }
    expect(await db.outbox.get(a.id)).toMatchObject({ status: "failed", attempts: 3 });
    expect((await flush(db, { transport: s.t, now: () => new Date(t + 10 * H) })).sent).toBe(0);
    expect(s.calls).toHaveLength(3);
    expect((await outboxStats(db)).failed).toBe(1);
    await resetForSyncNow(db, new Date(t));
    await flush(db, { transport: s.t, now: () => new Date(t) });
    expect(s.calls).toHaveLength(4);
    expect((await db.outbox.get(a.id))?.status).toBe("synced");
  });

  it("a server decision is final: a conflict is never resent; `retry` answers back off", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    const b = await add(db);
    const s = scripted([
      (cmds) => ({
        kind: "ok",
        results: [
          { id: cmds[0].id, status: "conflict", reasonCode: "count_closed", errorMessage: "Count closed", conflictId: uuidv7() },
          { id: cmds[1].id, status: "retry", errorMessage: "Read-only window" },
        ],
        snapshot: snapshot(),
        permissionsChanged: true,
      }),
      allApplied,
    ]);
    const sum = await flush(db, { transport: s.t, now: () => T0, random: () => 0.5 });
    expect(sum).toMatchObject({ conflicts: 1, retrying: 1, permissionsChanged: true });
    expect(await db.outbox.get(a.id)).toMatchObject({ status: "conflict", reasonCode: "count_closed", lastError: "Count closed" });
    await flush(db, { transport: s.t, now: () => new Date(T0.getTime() + 10_000) });
    expect(s.calls[1].map((x) => x.id)).toEqual([b.id]);
  });

  it("offline.dependency_failed: a command depending on a conflicted one is closed locally and never sent", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    await db.outbox.update(a.id, { status: "conflict" });
    const b = await add(db, T0, { dependsOn: a.id });
    const c = await add(db);
    const due = await dueBatch(db, T0);
    expect(due.map((x) => x.id)).toEqual([c.id]);
    expect(await db.outbox.get(b.id)).toMatchObject({ status: "conflict", reasonCode: "dependency_failed" });
  });

  it("offline.expired_session: a 401 keeps the queue pending without spending attempts", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    const s = scripted([() => ({ kind: "unauthenticated" })]);
    const sum = await flush(db, { transport: s.t, now: () => T0 });
    expect(sum.needsSignIn).toBe(true);
    expect(await db.outbox.get(a.id)).toMatchObject({ status: "pending", attempts: 0 });
    expect(await unsentCommands(db)).toHaveLength(1);
  });

  it("a refused batch (HTTP 4xx) is terminal on the device", async () => {
    const { db } = await freshDb();
    const a = await add(db);
    const s = scripted([() => ({ kind: "refused", status: 422, message: "The sync batch is malformed." })]);
    await flush(db, { transport: s.t, now: () => T0 });
    expect(await db.outbox.get(a.id)).toMatchObject({ status: "conflict", errorCode: "HTTP_422" });
  });

  it("wipe leaves no rows (device removed by an administrator)", async () => {
    const { db } = await freshDb();
    await add(db);
    await saveReference(db, {
      siteId: SITE,
      generatedAt: T0.toISOString(),
      full: true,
      cursor: T0.toISOString(),
      materials: [{ id: uuidv7(), code: "MAT-0012", name: "Coconut Oil", baseUom: "g", materialKind: "raw_material" }],
      locations: [{ id: uuidv7(), siteId: SITE, code: "A-01", name: "Oils rack", kind: "storage", isActive: true }],
      lots: [],
      counts: [],
      batches: [],
    });
    expect(await db.materials.count()).toBe(1);
    await wipe(db);
    for (const t of [db.outbox, db.meta, db.materials, db.locations, db.lots, db.counts, db.batches, db.syncLog]) expect(await t.count()).toBe(0);
  });
});

describe("ADR-146: order, duplicate taps and the person", () => {
  it("FIFO per record: a later weighing of the same ingredient waits while an earlier one is not decided; other ingredients go on", async () => {
    const { db } = await freshDb();
    const line = uuidv7();
    const a = await weigh(db, line);
    const b = await weigh(db, line);
    const c = await weigh(db, uuidv7());
    expect(a.recordKey).toBe(`batch_material:${line}`);
    // Both of the same record go in order in one batch; the server holds the later one if the first must wait.
    expect((await dueBatch(db, T0)).map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    // The first one backs off: the second one of the same record waits too; the other ingredient is sent.
    await db.outbox.update(a.id, { nextAttemptAt: T0.getTime() + 60_000 });
    expect((await dueBatch(db, T0)).map((x) => x.id)).toEqual([c.id]);
    // A `retry` answer for the first keeps the second back on the next send as well.
    await db.outbox.update(a.id, { nextAttemptAt: T0.getTime() });
    const s = scripted([
      (cmds) => ({
        kind: "ok",
        results: [
          { id: cmds[0].id, status: "retry", errorCode: "IDEMPOTENCY_IN_PROGRESS" },
          { id: cmds[1].id, status: "retry", errorCode: "WAITING_FOR_EARLIER" },
          { id: cmds[2].id, status: "applied" },
        ],
        snapshot: snapshot(),
        permissionsChanged: false,
      }),
      allApplied,
    ]);
    await flush(db, { transport: s.t, now: () => T0, random: () => 0.5 });
    expect((await db.outbox.get(c.id))?.status).toBe("synced");
    expect((await dueBatch(db, new Date(T0.getTime() + 1000))).map((x) => x.id)).toEqual([]);
    await flush(db, { transport: s.t, now: () => new Date(T0.getTime() + 60_000), random: () => 0.5 });
    expect(s.calls[1].map((x) => x.id)).toEqual([a.id, b.id]);
    expect(await waitingFor(db, `batch_material:${line}`)).toHaveLength(0);
  });

  it("a refused command does not block later ones of the same record (the server re-checks them)", async () => {
    const { db } = await freshDb();
    const line = uuidv7();
    const a = await weigh(db, line);
    const b = await weigh(db, line);
    await db.outbox.update(a.id, { status: "conflict" });
    expect((await dueBatch(db, T0)).map((x) => x.id)).toEqual([b.id]);
  });

  it("duplicate taps: the same form key gives the same entry; a new key gives a new one", async () => {
    const { db } = await freshDb();
    const key = crypto.randomUUID();
    const line = uuidv7();
    const [x, y] = await Promise.all([weigh(db, line, T0, { idempotencyKey: key }), weigh(db, line, T0, { idempotencyKey: key })]);
    expect(x.id).toBe(y.id);
    expect(x.idempotencyKey).toBe(key);
    expect(await db.outbox.count()).toBe(1);
    await weigh(db, line, T0, { idempotencyKey: crypto.randomUUID() });
    expect(await db.outbox.count()).toBe(2);
    expect(await waitingFor(db, `batch_material:${line}`)).toHaveLength(2);
  });

  it("the device sequence is atomic: many saves at once never share a number", async () => {
    const d = new DeviceDb(`device-${++dbSeq}`);
    const nums = await Promise.all(Array.from({ length: 40 }, () => nextDeviceSequence(d)));
    expect(new Set(nums).size).toBe(40);
    expect(Math.min(...nums)).toBe(1);
    const { db } = await freshDb();
    const saved = await Promise.all(
      Array.from({ length: 10 }, () => enqueue(db, { type: "inventory.stock_count.record", payload: countPayload(), siteId: SITE, summary: "x" }, { now: T0, sequence: () => nextDeviceSequence(d) })),
    );
    expect(new Set(saved.map((e) => e.sequence)).size).toBe(10);
  });

  it("never sent as another person: only the owner's entries are taken; the server's OTHER_PERSON hold keeps them, untouched", async () => {
    const { db } = await freshDb();
    const mine = await add(db);
    const theirs = await add(db);
    await db.outbox.update(theirs.id, { authSnapshotUserId: "0199f6a2-1c2b-7d3e-8f40-0000000000ff" });
    const owner = snapshot().userId;
    expect((await dueBatch(db, T0, 50, owner)).map((x) => x.id)).toEqual([mine.id]);
    const s = scripted([
      (cmds) => ({ kind: "ok", results: cmds.map((c) => ({ id: c.id, status: "retry" as const, errorCode: "OTHER_PERSON" })), snapshot: snapshot({ userId: "0199f6a2-1c2b-7d3e-8f40-0000000000ee" }), permissionsChanged: false }),
    ]);
    const sum = await flush(db, { transport: s.t, now: () => T0, owner });
    expect(s.calls[0].map((x) => x.id)).toEqual([mine.id]);
    expect(sum.otherPerson).toBe(true);
    expect(await db.outbox.get(mine.id)).toMatchObject({ status: "pending", attempts: 0 });
    // The other person's snapshot is not stored in this person's store.
    expect(((await db.meta.get(META.snapshot))?.value as AuthSnapshot).userId).toBe(owner);
  });

  it("A-OFF-12: sign-out keeps unsent work for the person and removes their offline data, sent and refused rows", async () => {
    const { db } = await freshDb();
    const waiting = await add(db);
    const sent = await add(db);
    const refused = await add(db);
    const flying = await add(db);
    await db.outbox.update(sent.id, { status: "synced" });
    await db.outbox.update(refused.id, { status: "conflict" });
    await db.outbox.update(flying.id, { status: "syncing" });
    await saveReference(db, {
      siteId: SITE,
      generatedAt: T0.toISOString(),
      full: true,
      cursor: T0.toISOString(),
      materials: [],
      locations: [{ id: uuidv7(), siteId: SITE, code: "A-01", name: "Oils rack", kind: "storage", isActive: true }],
      lots: [],
      counts: [],
      batches: [],
    });
    expect(await clearForSignOut(db)).toBe(2);
    expect((await unsentCommands(db)).map((e) => e.id)).toEqual([waiting.id, flying.id]);
    expect(await db.locations.count()).toBe(0);
    expect(await db.meta.count()).toBe(0);
    // Signed out: nothing new can be saved for later in this person's name.
    await expect(add(db)).rejects.toMatchObject({ code: "no_snapshot" });
  });

  it("each person has their own store: one person's work is not in another person's list", async () => {
    const a = new OfflineDb(personDbName("0199f6a2-1c2b-7d3e-8f40-00000000a001"));
    const b = new OfflineDb(personDbName("0199f6a2-1c2b-7d3e-8f40-00000000b002"));
    await setMeta(a, META.snapshot, snapshot());
    await setMeta(b, META.snapshot, snapshot({ userId: "0199f6a2-1c2b-7d3e-8f40-00000000b002" }));
    await add(a);
    expect(await unsentCommands(b)).toHaveLength(0);
    expect(await unsentCommands(a)).toHaveLength(1);
  });

  it("decided rows are pruned after a day; waiting ones never", async () => {
    const { db } = await freshDb();
    const w = await add(db);
    const s = await add(db);
    const r = await add(db);
    await db.outbox.update(s.id, { status: "synced", updatedAt: T0.toISOString() });
    await db.outbox.update(r.id, { status: "conflict", updatedAt: T0.toISOString() });
    await pruneSynced(db, new Date(T0.getTime() + 25 * H));
    expect((await db.outbox.toArray()).map((e) => e.id)).toEqual([w.id]);
  });

  it("the device key survives, takes over the W4D key and sequence once, and is replaced when the device is removed", async () => {
    const store = new Map<string, string>([["bc.device.v1", JSON.stringify({ key: "k".repeat(43), nextSequence: 41 })]]);
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    const d = new DeviceDb(`device-${++dbSeq}`);
    expect(await deviceKeyOf(d, ls)).toBe("k".repeat(43));
    expect(await nextDeviceSequence(d)).toBe(41);
    expect(await deviceKeyOf(d, ls)).toBe("k".repeat(43));
    const fresh = await resetDeviceKey(d, ls);
    expect(fresh).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await deviceKeyOf(d, ls)).toBe(fresh);
    expect(await nextDeviceSequence(d)).toBe(42);
    const other = new DeviceDb(`device-${++dbSeq}`);
    expect(await deviceKeyOf(other, null)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("the W4D store is moved once: unsent work goes to the store of the person who saved it; the old store is deleted", async () => {
    const old = new OfflineDb(LEGACY_DB_NAME);
    await setMeta(old, META.snapshot, snapshot());
    const a = await add(old);
    const b = await add(old);
    const c = await add(old);
    const rhea = snapshot().userId;
    const jun = "0199f6a2-1c2b-7d3e-8f40-00000000c003";
    await old.outbox.update(b.id, { authSnapshotUserId: jun, status: "syncing" });
    await old.outbox.update(c.id, { status: "synced" });
    await old.outbox.update(a.id, { recordKey: undefined });
    old.close();
    expect(await migrateLegacyStore()).toEqual({ moved: 2, people: 2 });
    const r = new OfflineDb(personDbName(rhea));
    const j = new OfflineDb(personDbName(jun));
    expect((await r.outbox.toArray()).map((e) => [e.id, e.recordKey?.startsWith("count:")])).toEqual([[a.id, true]]);
    expect(await j.outbox.get(b.id)).toMatchObject({ status: "pending", authSnapshotUserId: jun });
    expect(await migrateLegacyStore()).toEqual({ moved: 0, people: 0 });
  });
});
