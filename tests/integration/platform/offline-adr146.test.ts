/**
 * ADR-146 against a real database: the commands endpoint (`replaySyncBatch`, what POST /api/v1/sync/commands runs) with
 * the phone's own outbox (`enqueue` / `flush`, fake-indexeddb) on the other side.
 * - replay once: offline weighing saved on the phone, sent twice (lost answer), recorded once;
 * - duplicate tap: one key, one entry on the phone; a reused key with another id is refused and listed;
 * - rejection: never dropped, listed for the person (openProblems) with the reason;
 * - cross-site and role escalation: a site that is not yours, a task you may not do, or claiming to be someone else;
 * - stale state: a line weighed online meanwhile is a conflict for the supervisor, nothing consumed twice;
 * - FIFO per record: a held command holds the later ones of the same record only;
 * - a taken device number (two tabs, reset phone) still records the command.
 * Fictional seed data only.
 */
import "fake-indexeddb/auto";
import { randomBytes, randomUUID } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { batchMaterials, batches, dispenseRecords, inventoryLots, sessions, stockCountEntries, syncCommands, syncConflicts, users } from "@/db/schema";
import { AuthContext, type SiteRef } from "@/lib/auth/context";
import { SIGNED_OUT_REASON, createSessionRecord } from "@/lib/auth/session-store";
import { ROLE_BUNDLES } from "@/lib/permissions";
import { type Transport, enqueue, flush } from "@/lib/offline/outbox";
import type { AuthSnapshot, SyncCommandWire } from "@/lib/offline/protocol";
import { activateDevice, requestDeviceRegistration } from "@/lib/offline/server/devices";
import { type ReplayResponse, replaySyncBatch } from "@/lib/offline/server/replay";
import { buildAuthSnapshot } from "@/lib/offline/server/snapshot";
import { META, OfflineDb, setMeta } from "@/lib/offline/store";
import { queuedWeighCommand } from "@/lib/offline/weigh-queue";
import { cancelCount, createCount, releaseCount } from "@/modules/inventory";
import { createBatch, recordDispense, startBatch } from "@/modules/production";
import { registerAppHooks } from "@/modules/wiring";
import { resetTestDatabase } from "../../support/db";
import { type Kit, loadKit, loc, makeLot } from "../../support/kit";
import { acapulcoRevisionId, allowDirectBatches, cleanEquipment, lotBySupplierLot, manilaDay, signChecklist, snapshotOf } from "../../support/w2b";

type Actor = { ctx: AuthContext; sessionId: string };
let kit: Kit;
let manager: Actor;
let warehouse: Actor;
let warehouse2: Actor;
let operator: Actor;
let checker: Actor;
let whRvs: Actor;
let deviceKey: string;

async function actor(email: string, roles: string[], siteList: SiteRef[], perms?: string[]): Promise<Actor> {
  const [u] = await db.select().from(users).where(eq(users.email, email));
  const { session } = await createSessionRecord({ userId: u.id });
  const p = new Set(perms ?? roles.flatMap((r) => ROLE_BUNDLES[r]?.permissions ?? []));
  const ctx = new AuthContext(u.id, kit.orgId, u.displayName, u.email, roles, p, siteList, siteList[0].id, { session: { id: session.id, reauthenticatedAt: null, mfaVerifiedAt: null, privileged: false } });
  return { ctx, sessionId: session.id };
}

let seq = 1_000;
function command(a: Actor, type: string, payload: Record<string, unknown>, o: { siteId?: string; userId?: string; sequence?: number; dependsOn?: string } = {}): SyncCommandWire {
  const now = new Date();
  return {
    id: uuidv7(),
    idempotencyKey: randomUUID(),
    type,
    payload,
    siteId: o.siteId ?? kit.nfd.id,
    clientCreatedAt: now.toISOString(),
    clientSequence: o.sequence ?? seq++,
    dependsOn: o.dependsOn ?? null,
    authSnapshotIssuedAt: new Date(now.getTime() - 60_000).toISOString(),
    authSnapshotSessionId: a.sessionId,
    authSnapshotUserId: o.userId ?? a.ctx.userId,
  };
}

async function send(a: Actor, cmds: SyncCommandWire[], key: string | null = deviceKey) {
  const r = await replaySyncBatch(a.ctx, { body: { deviceSentAt: new Date().toISOString(), commands: cmds }, deviceKey: key });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  if (!r.body.ok) throw new Error("not ok");
  return r.body.data as ReplayResponse;
}

/** The phone side: the person's outbox sends through the real endpoint as `a`. */
function transportAs(a: Actor): Transport {
  return async (commands) => {
    const d = await send(a, commands);
    return { kind: "ok", results: d.results, snapshot: d.snapshot as AuthSnapshot, permissionsChanged: d.permissionsChanged, serverTime: d.serverTime };
  };
}

async function phoneFor(a: Actor) {
  const db0 = new OfflineDb(`adr146-${a.ctx.userId}-${Date.now()}-${Math.random()}`);
  const snap = (await buildAuthSnapshot(a.ctx, deviceKey)) as AuthSnapshot;
  await setMeta(db0, META.snapshot, snap);
  return db0;
}

async function openCount(code: string, counters: string[]) {
  const l = await loc(kit.nfd.id, code);
  const c = await createCount(manager.ctx, { countKind: "spot", isBlind: true, locationIds: [l.id], counterUserIds: counters });
  await releaseCount(manager.ctx, c.id);
  return { countId: c.id, locationId: l.id };
}

async function batchReadyToWeigh() {
  const { batchId } = await createBatch(manager.ctx, { formulaRevisionId: await acapulcoRevisionId(), plannedSizeKg: "17.6", plannedStartOn: manilaDay(0) });
  await startBatch(operator.ctx, batchId);
  await cleanEquipment(operator.ctx, "SC-01");
  const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
  await signChecklist(operator.ctx, checker.ctx, batchId, [...snapshotOf(b).steps].sort((x, y) => x.stepNo - y.stepNo)[0]);
  const lines = await db.select().from(batchMaterials).where(eq(batchMaterials.batchId, batchId)).orderBy(batchMaterials.lineNo);
  return { batchId, coconut: lines[0], palm: lines[1], coconutLot: (await lotBySupplierLot("LOS-24871")).lotNumber, palmLot: (await lotBySupplierLot("MPC-7731")).lotNumber };
}

let count1: { countId: string; locationId: string };
let lotId: string;

beforeAll(async () => {
  await resetTestDatabase();
  registerAppHooks();
  kit = await loadKit();
  manager = await actor("manager.nfd@bryels-care.test", ["site_manager"], [kit.nfd]);
  warehouse = await actor("warehouse.nfd@bryels-care.test", ["warehouse_operator"], [kit.nfd]);
  warehouse2 = await actor("warehouse2.nfd@bryels-care.test", ["warehouse_operator"], [kit.nfd]);
  operator = await actor("operator.nfd@bryels-care.test", ["production_operator"], [kit.nfd]);
  checker = await actor("checker.nfd@bryels-care.test", ["production_operator"], [kit.nfd]);
  whRvs = await actor("warehouse.rvs@bryels-care.test", ["warehouse_operator"], [kit.rvs]);
  deviceKey = randomBytes(32).toString("base64url");
  const reg = await requestDeviceRegistration(warehouse.ctx, { deviceKey, label: "Shared floor phone", platform: "android", deviceClass: "floor_shared", siteId: kit.nfd.id });
  await activateDevice(manager.ctx, { deviceId: reg.deviceId, workflows: ["stock_count", "dispensing"] });
  await allowDirectBatches(kit);
  lotId = (await makeLot(manager.ctx, kit.nfd.id, (await loc(kit.nfd.id, "A-01")).id, "30")).id;
  count1 = await openCount("A-01", [warehouse.ctx.userId, warehouse2.ctx.userId]);
}, 240_000);

afterAll(async () => {
  await cancelCount(manager.ctx, count1.countId, "test done").catch(() => undefined);
});

const entries = async (countId: string) => (await db.select({ n: count() }).from(stockCountEntries).where(eq(stockCountEntries.stockCountId, countId)))[0].n;

describe("ADR-146 commands endpoint with the person's outbox", () => {
  it("offline weighing saved on the phone is recorded once, even when the answer is lost and it is sent again", async () => {
    const w = await batchReadyToWeigh();
    const phone = await phoneFor(operator);
    const key = randomUUID();
    const input = { ...queuedWeighCommand({ siteId: kit.nfd.id, batchId: w.batchId, batchMaterialId: w.coconut.id, materialName: "Coconut Oil", qty: "3723.2", unit: "g", lotCode: `BC:LOT:${w.coconutLot}`, lotNumber: w.coconutLot, lotVia: "scan", locationId: null, requiresScale: true, scale: "SC-01" }), idempotencyKey: key };
    const e1 = await enqueue(phone, input, { now: new Date(), sequence: () => seq++ });
    // Duplicate tap: the same key gives back the same entry, nothing new on the phone.
    const e2 = await enqueue(phone, input, { now: new Date(), sequence: () => seq++ });
    expect(e2.id).toBe(e1.id);
    expect(await phone.outbox.count()).toBe(1);
    // The answer is lost the first time: the phone sends again with the same id and key.
    let lost = true;
    const lossy: Transport = async (cmds) => {
      const r = await transportAs(operator)(cmds);
      if (lost) {
        lost = false;
        return { kind: "transient", message: "Network lost" };
      }
      return r;
    };
    await flush(phone, { transport: lossy, now: () => new Date(), owner: operator.ctx.userId });
    await phone.outbox.update(e1.id, { nextAttemptAt: 0 });
    await flush(phone, { transport: lossy, now: () => new Date(Date.now() + 60_000), owner: operator.ctx.userId });
    expect((await phone.outbox.get(e1.id))?.status).toBe("synced");
    expect(await db.select().from(dispenseRecords).where(eq(dispenseRecords.batchMaterialId, w.coconut.id))).toHaveLength(1);
    expect(await db.select().from(syncCommands).where(eq(syncCommands.idempotencyKey, key))).toHaveLength(1);
  });

  it("a key reused with another id is refused and listed; a refused save is never dropped and shows in the person's count", async () => {
    const a = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "30" });
    expect((await send(warehouse, [a])).results[0].status).toBe("applied");
    const reused = { ...command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "31" }), idempotencyKey: a.idempotencyKey };
    expect((await send(warehouse, [reused])).results[0]).toMatchObject({ status: "rejected", reasonCode: "duplicate_key_mismatch" });
    // A refused save (unknown label) is kept on the server list for the person with the reason.
    const bad = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotRef: "NO-SUCH-LOT", qty: "1" });
    const d = await send(warehouse, [bad]);
    expect(d.results[0]).toMatchObject({ status: "rejected", reasonCode: "validation_failed" });
    expect(d.results[0].conflictId).toBeTruthy();
    expect(d.snapshot.openProblems).toBeGreaterThanOrEqual(1);
    const [conf] = await db.select().from(syncConflicts).where(eq(syncConflicts.syncCommandId, bad.id));
    expect(conf).toMatchObject({ status: "open", userId: warehouse.ctx.userId });
  });

  it("the shelf form's saved label and unit are checked on the server like online (lotRef, qtyUom)", async () => {
    const [lot] = await db.select({ n: inventoryLots.lotNumber }).from(inventoryLots).where(eq(inventoryLots.id, lotId));
    const before = await entries(count1.countId);
    const c = command(warehouse2, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotRef: `BC:LOT:${lot.n}`, qty: "30000", qtyUom: "g", lotVia: "scan" });
    expect((await send(warehouse2, [c])).results[0].status).toBe("applied");
    expect(await entries(count1.countId)).toBe(before + 1);
  });

  it("cross-site and role escalation: not your site, not your task, or claiming to be someone else are never applied", async () => {
    const before = await entries(count1.countId);
    // Another site's person names this site.
    const x = command(whRvs, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "1" });
    expect((await send(whRvs, [x], null)).results[0]).toMatchObject({ status: "rejected", reasonCode: "site_not_allowed" });
    // An operator who may not count sends a count.
    const y = command(operator, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "1" });
    expect((await send(operator, [y])).results[0]).toMatchObject({ status: "rejected", reasonCode: "permission_denied" });
    // A command that says it was saved by the warehouse person, sent under the operator's sign-in: held, not recorded.
    const z = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "1" });
    expect((await send(operator, [z])).results[0]).toMatchObject({ status: "retry", errorCode: "OTHER_PERSON" });
    expect(await db.select().from(syncCommands).where(eq(syncCommands.id, z.id))).toHaveLength(0);
    // A QA release can never be saved for later.
    const qa = command(manager, "quality.disposition.approve", { lotId });
    expect((await send(manager, [qa])).results[0]).toMatchObject({ status: "rejected", errorCode: "ONLINE_ONLY" });
    expect(await entries(count1.countId)).toBe(before);
  });

  it("the phone never sends one person's work under another person's sign-in, and keeps it for them", async () => {
    const phone = await phoneFor(warehouse);
    const e = await enqueue(phone, { type: "inventory.stock_count.record", siteId: kit.nfd.id, payload: { countId: count1.countId, locationId: count1.locationId, lotId, qty: "29" }, summary: "Count A-01" }, { now: new Date(), sequence: () => seq++ });
    // Someone else is signed in on the phone: the server holds it; the phone keeps it waiting, no attempt counted.
    const s1 = await flush(phone, { transport: transportAs(warehouse2), now: () => new Date(), owner: warehouse.ctx.userId });
    expect(s1.otherPerson).toBe(true);
    const held = await phone.outbox.get(e.id);
    expect(held).toMatchObject({ status: "pending", attempts: 0 });
    // The owner signs in again: it is sent, as them.
    await phone.outbox.update(e.id, { nextAttemptAt: 0 });
    await flush(phone, { transport: transportAs(warehouse), now: () => new Date(), owner: warehouse.ctx.userId });
    expect((await phone.outbox.get(e.id))?.status).toBe("synced");
    const [row] = await db.select().from(syncCommands).where(eq(syncCommands.id, e.id));
    expect(row.userId).toBe(warehouse.ctx.userId);
  });

  it("stale state: a line weighed online while the phone had no internet becomes a check for the supervisor; nothing is used twice", async () => {
    const w = await batchReadyToWeigh();
    await recordDispense(operator.ctx, { batchId: w.batchId, batchMaterialId: w.palm.id, lotRef: `BC:LOT:${w.palmLot}`, lotVia: "scan", qty: w.palm.theoreticalQtyG, equipmentRef: "SC-01", idempotencyKey: randomUUID() });
    const late = command(operator, "production.dispense_record.create", { batchId: w.batchId, batchMaterialId: w.palm.id, lotRef: `BC:LOT:${w.palmLot}`, lotVia: "scan", qty: w.palm.theoreticalQtyG, equipmentRef: "SC-01" });
    const r = (await send(operator, [late])).results[0];
    expect(["conflict", "rejected"]).toContain(r.status);
    expect(r.conflictId).toBeTruthy();
    expect(await db.select().from(dispenseRecords).where(eq(dispenseRecords.batchMaterialId, w.palm.id))).toHaveLength(1);
  });

  it("FIFO per record: while an earlier save of a record waits, later saves of that record wait too; other records go on", async () => {
    // An earlier command the server has received but not finished (e.g. a request cut in the middle).
    const pending = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "1" });
    await db.insert(syncCommands).values({ id: pending.id, organizationId: kit.orgId, siteId: kit.nfd.id, userId: warehouse.ctx.userId, commandType: pending.type, payload: pending.payload, idempotencyKey: pending.idempotencyKey, clientCreatedAt: new Date(), authSnapshotIssuedAt: new Date(), syncBatchId: uuidv7(), status: "received", correlationId: uuidv7() });
    const first = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "2" }, { dependsOn: pending.id });
    const second = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "3" });
    const otherLot = await makeLot(manager.ctx, kit.nfd.id, (await loc(kit.nfd.id, "A-02")).id, "5");
    const other = await openCount("A-02", [warehouse.ctx.userId]);
    const elsewhere = command(warehouse, "inventory.stock_count.record", { countId: other.countId, locationId: other.locationId, lotId: otherLot.id, qty: "5" });
    const d = await send(warehouse, [first, second, elsewhere]);
    const by = Object.fromEntries(d.results.map((r) => [r.id, r]));
    expect(by[first.id]).toMatchObject({ status: "retry", errorCode: "DEPENDENCY_PENDING" });
    expect(by[second.id]).toMatchObject({ status: "retry", errorCode: "WAITING_FOR_EARLIER" });
    expect(by[elsewhere.id].status).toBe("applied");
    expect(await db.select().from(syncCommands).where(eq(syncCommands.id, second.id))).toHaveLength(0);
    await db.delete(syncCommands).where(and(eq(syncCommands.id, pending.id), eq(syncCommands.status, "received")));
    await db.delete(syncCommands).where(and(eq(syncCommands.id, first.id), eq(syncCommands.status, "received")));
    await cancelCount(manager.ctx, other.countId, "test done");
  });

  it("work saved before the person signed out themselves is sent under their next sign-in; an administrator's revocation still parks it (A-OFF-12)", async () => {
    const before = await entries(count1.countId);
    const own = await createSessionRecord({ userId: warehouse.ctx.userId });
    const savedAt = new Date();
    await db.update(sessions).set({ revokedAt: new Date(savedAt.getTime() + 1000), revokedReason: SIGNED_OUT_REASON }).where(eq(sessions.id, own.session.id));
    const kept = { ...command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "26" }), authSnapshotSessionId: own.session.id };
    expect((await send(warehouse, [kept])).results[0].status).toBe("applied");
    expect(await entries(count1.countId)).toBe(before + 1);
    // Ended by an administrator (revokedBy set), even with the same words: parked for the supervisor.
    const ended = await createSessionRecord({ userId: warehouse.ctx.userId });
    await db.update(sessions).set({ revokedAt: new Date(Date.now() + 1000), revokedBy: manager.ctx.userId, revokedReason: SIGNED_OUT_REASON }).where(eq(sessions.id, ended.session.id));
    const parked = { ...command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "25" }), authSnapshotSessionId: ended.session.id };
    expect((await send(warehouse, [parked])).results[0]).toMatchObject({ status: "rejected", errorCode: "SESSION_REVOKED" });
    expect(await entries(count1.countId)).toBe(before + 1);
  });

  it("a device number already taken (two tabs, a reset phone) still records and checks the command", async () => {
    const n = seq++;
    const a = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "28" }, { sequence: n });
    const b = command(warehouse, "inventory.stock_count.record", { countId: count1.countId, locationId: count1.locationId, lotId, qty: "27" }, { sequence: n });
    expect((await send(warehouse, [a])).results[0].status).toBe("applied");
    expect((await send(warehouse, [b])).results[0].status).toBe("applied");
    const [row] = await db.select().from(syncCommands).where(eq(syncCommands.id, b.id));
    expect(row.clientSequence).toBeNull();
  });
});
