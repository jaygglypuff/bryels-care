/**
 * QA round 6, making and quality (ADR-141), on the full seed:
 *  P-05 "End the order with what was made": an order of 2 batches whose second batch will not be made ends with a
 *       reason; the batch not started is dropped, what was set aside goes back, the order is Made; who, when and why
 *       are kept; negatives (planner without the permission, another site, no reason, a batch being made, an order
 *       with nothing made, twice).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, batches, stockReservations, workOrders, workOrderStateTransitions } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { approveProductionOrder, createProductionOrder, endWorkOrderEarly, finishBatch, getProductionOrder } from "@/modules/production";
import { registerAppHooks } from "@/modules/wiring";
import { resetTestDatabase } from "../../support/db";
import { asUser, expectCode, loadKit, type Kit } from "../../support/kit";
import { type Crew, orderReadyToFinish } from "../../support/g3";
import { manilaDay } from "../../support/w2b";
import { productId } from "./w2a-fixtures";

let kit: Kit;
let manager: AuthContext;
let managerRvs: AuthContext;
let operator: AuthContext;
let checker: AuthContext;
let planner: AuthContext;
let warehouse: AuthContext;
let crew: Required<Crew>;
const key = () => `qa6-${randomUUID()}`;

beforeAll(async () => {
  await resetTestDatabase();
  registerAppHooks();
  kit = await loadKit();
  manager = await asUser(kit, "manager.nfd@bryels-care.test", "site_manager", [kit.nfd]);
  managerRvs = await asUser(kit, "manager.nfd@bryels-care.test", "site_manager", [kit.rvs]);
  operator = await asUser(kit, "operator.nfd@bryels-care.test", "production_operator", [kit.nfd]);
  checker = await asUser(kit, "checker.nfd@bryels-care.test", "production_operator", [kit.nfd]);
  planner = await asUser(kit, "planner.nfd@bryels-care.test", "production_planner", [kit.nfd]);
  warehouse = await asUser(kit, "warehouse.nfd@bryels-care.test", "warehouse_operator", [kit.nfd]);
  crew = { manager, operator, checker, planner, warehouse };
}, 180_000);

describe("P-05 end the order with what was made", () => {
  it("ends a 2-batch order after one batch: the other batch is dropped, set-aside stock goes back, the order is Made", async () => {
    const order = await orderReadyToFinish(kit, crew, { batches: 2, make: 1 });
    const wo = order.workOrderId;
    const [b1] = order.batches;
    const all = await db.select().from(batches).where(eq(batches.workOrderId, wo));
    const b2 = all.find((b) => b.id !== b1.batchId)!;
    expect(b2.status).toBe("planned");

    // Batch 1 is still being made: refused, nothing changes.
    await expectCode(endWorkOrderEarly(manager, wo, { reason: "Customer took fewer bars" }), "state");
    await finishBatch(operator, { batchId: b1.batchId, goodUnits: "60", samplesKept: "0", packaging: [{ materialId: b1.wrapperMaterialId, damaged: "0", leftOver: "10" }], idempotencyKey: key() }, { checker });

    // Negatives: no permission (planner), another site, no reason.
    await expectCode(endWorkOrderEarly(planner, wo, { reason: "Customer took fewer bars" }), "forbidden");
    await expectCode(endWorkOrderEarly(managerRvs, wo, { reason: "Customer took fewer bars" }), "not_found");
    await expectCode(endWorkOrderEarly(manager, wo, { reason: "no" }), "validation");
    expect((await db.select().from(workOrders).where(eq(workOrders.id, wo)))[0].status).toBe("in_progress");

    const k = key();
    const r = await endWorkOrderEarly(manager, wo, { reason: "Customer took fewer bars", idempotencyKey: k });
    expect(r).toMatchObject({ batchesMade: 1, batchCount: 2, batchesDropped: [b2.batchNumber] });
    // Same key: the same answer, nothing done twice.
    expect(await endWorkOrderEarly(manager, wo, { reason: "Customer took fewer bars", idempotencyKey: k })).toEqual(r);

    const [row] = await db.select().from(workOrders).where(eq(workOrders.id, wo));
    expect(row).toMatchObject({ status: "completed", endedEarlyReason: "Customer took fewer bars", endedEarlyBy: manager.userId });
    expect(row.endedEarlyAt).not.toBeNull();
    expect((await db.select().from(batches).where(eq(batches.id, b2.id)))[0].status).toBe("rejected");
    const active = await db.select().from(stockReservations).where(and(eq(stockReservations.demandId, wo), eq(stockReservations.status, "active")));
    expect(active).toHaveLength(0);
    const moves = await db.select().from(workOrderStateTransitions).where(and(eq(workOrderStateTransitions.workOrderId, wo), eq(workOrderStateTransitions.toState, "completed")));
    expect(moves.map((m) => m.reason)).toContain("Customer took fewer bars");
    const au = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, wo), eq(auditEvents.action, "production.work_order.ended_early")));
    expect(au).toHaveLength(1);

    // The order page says it in words.
    const v = await getProductionOrder(planner, wo);
    expect(v.endedEarly).toMatchObject({ reason: "Customer took fewer bars", byName: "Dino Reyes", made: 1, planned: 2 });
    expect(v.canEndEarly).toBe(false);

    // A new key on an order that already ended: refused.
    await expectCode(endWorkOrderEarly(manager, wo, { reason: "Customer took fewer bars" }), "state");
  }, 240_000);

  it("an order with nothing made is cancelled, not ended", async () => {
    const o = await createProductionOrder(planner, { productId: await productId("ACS-135"), plannedStart: manilaDay(0), batchCount: 1, batchSizeKg: "8.8" });
    await approveProductionOrder(manager, o.workOrderId);
    const e = await expectCode(endWorkOrderEarly(manager, o.workOrderId, { reason: "Not needed any more" }), "state");
    expect(String((e as Error).message)).toMatch(/Cancel it instead/);
    expect((await getProductionOrder(manager, o.workOrderId)).canEndEarly).toBe(false);
  }, 120_000);
});
