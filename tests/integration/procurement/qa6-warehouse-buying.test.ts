/**
 * QA round 6, warehouse and buying (ADR-142): one decision for a delivery problem (W-02), the receipt number in the
 * buyer's message (W-15), two supplier lots on one order line (W-06), QA decides a supplier (W-04), the warehouse
 * takes customer returns in (W-09, see sales/w3f-returns), shelves outside the item's section (W-07).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, goodsReceiptLines, goodsReceipts, inventoryBalances, locations, notifications, purchaseOrderLines, suppliers, warehouses } from "@/db/schema";
import { ROLE_BUNDLES } from "@/lib/permissions";
import { approveLineDiscrepancy, lotReleaseBlockers, putAwayLot, scanMove } from "@/modules/inventory";
import { createSupplier, decideSupplierQuality, updateSupplier } from "@/modules/masterdata";
import { decideDeliveryProblem, listDeliveryProblems, openDeliveryProblemCount, receiveAgainstPurchaseOrder } from "@/modules/procurement";
import { resetTestDatabase } from "../../support/db";
import { registerAppHooks } from "@/modules/wiring";
import { asUser, expectCode, loadKit, loc, makeLot, type Kit } from "../../support/kit";
import { sentPo, w4aUsers, type W4aUsers } from "./w4a-fixtures";
import { ctxFor } from "../../support/w1b";
import { lotLabelEntity } from "@/modules/documents/datasets";

let kit: Kit;
let u: W4aUsers;
const exp = () => new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  await resetTestDatabase();
  registerAppHooks();
  kit = await loadKit();
  u = await w4aUsers(kit);
});

async function shortDelivery(kind: "short" | "damaged" = "short", ref = `LOS-QA6-${randomUUID().slice(0, 6)}`) {
  const po = await sentPo(u, [{ code: "MAT-0012", qty: "50" }]);
  const [pl] = await db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, po.id));
  const r = await receiveAgainstPurchaseOrder(u.warehouse, {
    purchaseOrderId: po.id,
    supplierDocumentNumber: ref,
    lines: [{ purchaseOrderLineId: pl.id, materialId: pl.materialId, qty: "30", uom: "kg", supplierLotNumber: `${ref}-L`, expiresOn: exp(), locationId: (await loc(kit.nfd.id, "QUA-01")).id, storageConditionsConfirmed: true, discrepancyKind: kind, discrepancyNote: "Only 30 kg came" }],
    idempotencyKey: randomUUID(),
    intent: "post",
  });
  const [gl] = await db.select().from(goodsReceiptLines).where(eq(goodsReceiptLines.goodsReceiptId, r.receiptId));
  return { po, pl, receiptId: r.receiptId, receiptNumber: r.receiptNumber!, line: gl };
}

describe("W-02: one decision unlocks a delivery problem", () => {
  it("the buyer's decision on Delivery problems accepts the receipt line, and QA may then check the lot", async () => {
    const d = await shortDelivery();
    expect((await lotReleaseBlockers(db, d.line.lotId!)).join(" ")).toMatch(/Purchasing decides what happens on Delivery problems first/);
    expect((await openDeliveryProblemCount(u.proc, kit.nfd.id)).count).toBeGreaterThan(0);
    // Not a second decision on the receipt page.
    await expectCode(approveLineDiscrepancy(u.proc, { lineId: d.line.id, note: "Accept it" }), "state");
    await decideDeliveryProblem(u.proc, { goodsReceiptLineId: d.line.id, decision: "send_more", note: "Supplier sends 20 kg next week", idempotencyKey: randomUUID() });
    const [after] = await db.select().from(goodsReceiptLines).where(eq(goodsReceiptLines.id, d.line.id));
    expect(after.discrepancyApprovedBy).toBe(u.proc.userId);
    expect(after.discrepancyApprovalNote).toMatch(/^The supplier sends the rest: Supplier sends 20 kg/);
    expect(await lotReleaseBlockers(db, d.line.lotId!)).toEqual([]);
    const ev = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, d.line.id), eq(auditEvents.action, "procurement.goods_receipt_line.discrepancy_approved")));
    expect(ev).toHaveLength(1);
    expect(ev[0].after).toMatchObject({ via: "delivery_problem", decision: "send_more" });
    expect((await listDeliveryProblems(u.proc, { purchaseOrderId: d.po.id }))[0].decision).toMatchObject({ decision: "send_more" });
  });

  it("authz: needs the discrepancy approval too; the person who received the goods does not decide it", async () => {
    const d = await shortDelivery("damaged");
    // A buyer role without the accept permission may not decide (the decision also accepts the line).
    const noAccept = await ctxFor(kit.orgId, "auditor@bryels-care.test", ROLE_BUNDLES.procurement.permissions.filter((p) => p !== "procurement.receipt_discrepancy.approve"), [kit.nfd]);
    await expectCode(decideDeliveryProblem(noAccept, { goodsReceiptLineId: d.line.id, decision: "money_back", note: "Ask for a credit" }), "forbidden");
    // The receiver holding the buyer's permissions: separation of duties.
    const receiverAsBuyer = await asUser(kit, "warehouse.nfd@bryels-care.test", ["warehouse_operator", "procurement"], [kit.nfd]);
    await expectCode(decideDeliveryProblem(receiverAsBuyer, { goodsReceiptLineId: d.line.id, decision: "money_back", note: "Ask for a credit" }), "separation_of_duties");
    // Another site's buyer does not see it.
    const procRvs = await asUser(kit, "procurement@bryels-care.test", "procurement", [kit.rvs]);
    await expectCode(decideDeliveryProblem(procRvs, { goodsReceiptLineId: d.line.id, decision: "money_back", note: "Ask for a credit" }), "not_found");
    await expectCode(openDeliveryProblemCount(procRvs, kit.nfd.id), "not_found");
    await expectCode(decideDeliveryProblem(u.warehouse, { goodsReceiptLineId: d.line.id, decision: "money_back", note: "Ask for a credit" }), "forbidden");
    const [still] = await db.select().from(goodsReceiptLines).where(eq(goodsReceiptLines.id, d.line.id));
    expect(still.discrepancyApprovedBy).toBeNull();
  });

  it("W-15: the buyer's message names the delivery by its number, never 'draft …'", async () => {
    const d = await shortDelivery();
    const [n] = await db.select().from(notifications).where(and(eq(notifications.kind, "procurement.delivery_problem"), eq(notifications.entityId, d.po.id)));
    expect(n.body).toContain(`Delivery ${d.receiptNumber} came less than ordered`);
    expect(n.body).not.toMatch(/draft/);
    expect(n.link).toBe("/procurement/delivery-problems");
  });
});

describe("W-06: two supplier lots on one order line, one receipt", () => {
  it("both lines link to the same order line, each makes its own lot, and the order line adds them up", async () => {
    const po = await sentPo(u, [{ code: "MAT-0012", qty: "200" }]);
    const [pl] = await db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, po.id));
    const qua = (await loc(kit.nfd.id, "QUA-01")).id;
    const base = { purchaseOrderLineId: pl.id, materialId: pl.materialId, uom: "kg", expiresOn: exp(), locationId: qua, storageConditionsConfirmed: true };
    const r = await receiveAgainstPurchaseOrder(u.warehouse, { purchaseOrderId: po.id, supplierDocumentNumber: "LOS-QA6-2LOTS", lines: [{ ...base, qty: "120", supplierLotNumber: "LOS-A1" }, { ...base, qty: "80", supplierLotNumber: "LOS-A2" }], idempotencyKey: randomUUID(), intent: "post" });
    expect(r.posted).toBe(true);
    const lines = await db.select().from(goodsReceiptLines).where(eq(goodsReceiptLines.goodsReceiptId, r.receiptId));
    expect(lines).toHaveLength(2);
    expect(new Set(lines.map((l) => l.purchaseOrderLineId))).toEqual(new Set([pl.id]));
    expect(new Set(lines.map((l) => l.lotId)).size).toBe(2);
    expect(lines.every((l) => l.discrepancyKind === null)).toBe(true);
    const [after] = await db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.id, pl.id));
    expect(after.lineStatus).toBe("received");
    expect(String(Number(after.qtyReceivedBase))).toBe("200000");
    const [gr] = await db.select().from(goodsReceipts).where(eq(goodsReceipts.id, r.receiptId));
    expect(gr.status).toBe("posted");
  });
});

describe("W-04: QA decides whether we may buy from a supplier", () => {
  it("QA approves a new supplier; the buyer can neither add it as approved nor change its QA status", async () => {
    await expectCode(createSupplier(u.proc, { code: "", name: "QA6 Approved On Create (fictional)", qualityStatus: "approved" }), "forbidden");
    const s = await createSupplier(u.proc, { code: "", name: "QA6 Coconut Traders (fictional)", qualityStatus: "new" });
    const fields = { code: s.code, name: s.name, contactName: "Lea", isActive: true };
    await expectCode(updateSupplier(u.proc, s.id, { ...fields, qualityStatus: "approved" }), "forbidden");
    // The buyer's form leaves the QA status out: kept as it is.
    const kept = await updateSupplier(u.proc, s.id, fields);
    expect(kept.qualityStatus).toBe("new");
    await expectCode(decideSupplierQuality(u.proc, { supplierId: s.id, status: "approved" }), "forbidden");
    await expectCode(decideSupplierQuality(u.warehouse, { supplierId: s.id, status: "approved" }), "forbidden");
    await expectCode(decideSupplierQuality(u.qa, { supplierId: s.id, status: "conditional", reason: "" }), "validation");
    await expectCode(decideSupplierQuality(u.qa, { supplierId: s.id, status: "new" }), "validation");
    const r = await decideSupplierQuality(u.qa, { supplierId: s.id, status: "approved", reason: "Questionnaire and CoA checked" });
    expect(r.status).toBe("approved");
    const [row] = await db.select().from(suppliers).where(eq(suppliers.id, s.id));
    expect(row.qualityStatus).toBe("approved");
    const ev = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, s.id), eq(auditEvents.action, "masterdata.supplier.quality_decided")));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actorId: u.qa.userId, before: { qualityStatus: "new" }, after: { qualityStatus: "approved" } });
    await expectCode(decideSupplierQuality(u.qa2, { supplierId: s.id, status: "approved" }), "state");
    await decideSupplierQuality(u.qa2, { supplierId: s.id, status: "suspended", reason: "Failed the audit visit" });
    // The buyer saves contact details of a stopped supplier: the stop and its reason stay.
    const again = await updateSupplier(u.proc, s.id, { ...fields, contactName: "Lea Cruz" });
    expect(again).toMatchObject({ qualityStatus: "suspended", qualityStatusReason: "Failed the audit visit" });
  });

  it("the person who added the supplier does not approve it (A-QA6-SUP-01)", async () => {
    const qaBuyer = await asUser(kit, "qa.lead@bryels-care.test", ["qa_qc", "procurement"], [kit.nfd, kit.rvs]);
    const s = await createSupplier(qaBuyer, { code: "", name: "QA6 Self Check Co (fictional)", qualityStatus: "new" });
    await expectCode(decideSupplierQuality(qaBuyer, { supplierId: s.id, status: "approved" }), "separation_of_duties");
    await decideSupplierQuality(u.qa, { supplierId: s.id, status: "approved" });
  });
});

describe("W-12: packaging labels do not say RAW MATERIAL", () => {
  it("a wrapper lot's label says PACKAGING; an oil lot's label still says RAW MATERIAL", async () => {
    const a01 = (await loc(kit.nfd.id, "A-01")).id;
    const wrap = await makeLot(u.warehouse, kit.nfd.id, (await loc(kit.nfd.id, "PKG-01")).id, "2000", { materialCode: "PKG-0101" });
    const oil = await makeLot(u.warehouse, kit.nfd.id, a01, "1000");
    expect((await lotLabelEntity(u.warehouse, wrap.id)).entity.caption).toBe("PACKAGING");
    expect((await lotLabelEntity(u.warehouse, oil.id)).entity.caption).toBe("RAW MATERIAL");
  });
});

describe("W-09: the warehouse takes customer returns in", () => {
  it("the warehouse role holds the intake permission", () => {
    expect(ROLE_BUNDLES.warehouse_operator.permissions).toContain("sales.customer_return.post");
  });
});

describe("W-07: a shelf outside the item's section", () => {
  let shopId: string;
  let fgId: string;
  let rcvId: string;
  beforeAll(async () => {
    const fg = await loc(kit.nfd.id, "FG-01");
    fgId = fg.id;
    rcvId = (await loc(kit.nfd.id, "RCV")).id;
    const [wh] = await db.select().from(warehouses).where(eq(warehouses.id, fg.warehouseId));
    const [shop] = await db.insert(locations).values({ siteId: kit.nfd.id, warehouseId: wh.id, code: "SHOP-T6", name: "Online shop shelf (test)", kind: "storage", section: "finished_goods", takeoutShelf: true }).returning();
    shopId = shop.id;
  });

  it("put away: raw material is refused on the online shop shelf, and needs a reason on the finished-goods bay", async () => {
    const lot = await makeLot(u.warehouse, kit.nfd.id, rcvId, "10000");
    const e = await expectCode(putAwayLot(u.warehouse, { lotRef: lot.lotNumber, locationRef: "SHOP-T6", idempotencyKey: randomUUID(), reason: "No room" }), "validation");
    expect(e.details).toMatchObject({ rule: "V-SHOP", field: "location" });
    expect(e.message).toMatch(/online shop shelf: only finished products/);
    const e2 = await expectCode(putAwayLot(u.warehouse, { lotRef: lot.lotNumber, locationRef: "FG-01", idempotencyKey: randomUUID() }), "validation");
    expect(e2.details).toMatchObject({ rule: "V-SECTION", field: "reason" });
    expect(e2.message).toMatch(/Coconut Oil belongs in Raw materials, but Finished goods bay \(FG-01\) is in Finished goods/);
    const ok = await putAwayLot(u.warehouse, { lotRef: lot.lotNumber, locationRef: "FG-01", idempotencyKey: randomUUID(), reason: "Oils rack is full today" });
    expect(ok.toCode).toBe("FG-01");
    const [b] = await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.lotId, lot.id), eq(inventoryBalances.locationId, fgId)));
    expect(Number(b.qtyBase)).toBe(10000);
    // Its own section needs nothing.
    const lot2 = await makeLot(u.warehouse, kit.nfd.id, rcvId, "5000");
    expect((await putAwayLot(u.warehouse, { lotRef: lot2.lotNumber, locationRef: "A-01", idempotencyKey: randomUUID() })).toCode).toBe("A-01");
  });

  it("move: the same rules; the reason is kept on the transfer", async () => {
    const a01 = (await loc(kit.nfd.id, "A-01")).id;
    const lot = await makeLot(u.warehouse, kit.nfd.id, a01, "4000");
    const src = { kind: "lot" as const, lotId: lot.id, fromLocationId: a01, qty: "1000" };
    await expectCode(scanMove(u.warehouse, { idempotencyKey: randomUUID(), source: src, toLocationId: shopId, reason: "Shop" }), "validation");
    const e = await expectCode(scanMove(u.warehouse, { idempotencyKey: randomUUID(), source: src, toLocationId: fgId }), "validation");
    expect(e.details).toMatchObject({ rule: "V-SECTION", field: "reason" });
    const r = await scanMove(u.warehouse, { idempotencyKey: randomUUID(), source: src, toLocationId: fgId, reason: "Staging for the soap line" });
    expect(r.to.code).toBe("FG-01");
  });
});
