/**
 * QA round 6, sales and money (ADR-140, docs/qa/round6-sales.md) on a real database:
 * - S-03 credits (money back) and payments waiting for approval reach To approve, for the person whose step it is
 *   only (not the maker, not another site, not a role without the permission), and are decided with the same rules.
 * - S-01 the credit check counts what is not billed yet plus what is still to pay on invoices; paid orders drop out.
 * - S-02 the online shop shelf is left out of set aside unless the person chooses it.
 * - S-04 money refusals say pesos in words, without machine codes.
 */
import { beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { inventoryLots, invoices, locations, stockAllocations, salesOrderLines } from "@/db/schema";
import { toActionState } from "@/lib/errors";
import { postMovement } from "@/modules/inventory/ledger";
import { listMyApprovals, myApprovalInbox, refreshActionItems } from "@/modules/action-centre";
import { approveInvoice, createCreditNote, createInvoiceFromShipment, createPayment, decideCreditNote, decidePayment, issueInvoice, recordPayment, submitCreditNote, submitInvoice, submitPayment } from "@/modules/finance";
import { allocateOrder, confirmOrder, createOrder, creditExposure } from "@/modules/sales";
import { registerAppHooks } from "@/modules/wiring";
import { resetTestDatabase } from "../../support/db";
import { PW, bundle, customerByCode, loadW4b, productBySku, shipNfdOrder, stockUp, today, withPermissions, type W4b } from "../../support/w4b";

let w: W4b;

beforeAll(async () => {
  await resetTestDatabase();
  w = await loadW4b();
  registerAppHooks();
  await stockUp(w);
}, 240_000);

async function issuedInvoice(customer: string, qty: string, price: string) {
  const s = await shipNfdOrder(w, customer, [{ sku: "ACS-135", qty, price }]);
  const { invoiceId } = await createInvoiceFromShipment(w.sales, { shipmentId: s.shipment.id });
  await submitInvoice(w.sales, invoiceId);
  await approveInvoice(w.finance, invoiceId);
  await issueInvoice(w.finance, invoiceId, { password: PW });
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  return { inv, orderId: s.orderId };
}

const rowFor = async (ctx: Parameters<typeof listMyApprovals>[0], id: string) => (await listMyApprovals(ctx)).find((r) => r.entityId === id);

describe("S-03 credits and payments waiting for approval are in To approve", () => {
  it("a credit sent for approval: the other finance person decides it; the maker, another site and sales do not", async () => {
    const { inv } = await issuedInvoice("CUS-004", "24", "100");
    const cn = await createCreditNote(w.finance, { invoiceId: inv.id, amount: "100", reasonCode: "pricing_error", reason: "Wrong price on two pieces (fictional)" });
    await submitCreditNote(w.finance, cn.creditNoteId);
    await refreshActionItems(w.orgId);

    const r = await rowFor(w.finance2, cn.creditNoteId);
    expect(r).toBeTruthy();
    expect(r!.kind).toBe("approval.credit_note");
    expect(r!.canDecide).toBe(true);
    expect(r!.amountText).toBe("₱100.00");
    expect(r!.displayTitle).toContain("Credit (money back)");
    expect((await myApprovalInbox(w.finance2)).decidable.some((x) => x.entityId === cn.creditNoteId)).toBe(true);

    // The person who made and sent it sees it waiting, never decidable; the service refuses them too.
    const own = await rowFor(w.finance, cn.creditNoteId);
    expect(own?.canDecide ?? false).toBe(false);
    await expect(decideCreditNote(w.finance, cn.creditNoteId, { decision: "approved" })).rejects.toMatchObject({ code: expect.stringMatching(/separation_of_duties|forbidden/) });
    // Another site's manager and a role without the permission never see it (scoped query, not only the screen).
    expect(await rowFor(w.managerRvs, cn.creditNoteId)).toBeUndefined();
    expect(await rowFor(w.sales, cn.creditNoteId)).toBeUndefined();
    // Escalation: finance rights at the other site only do not reach an NFD credit.
    const rvsFinance = withPermissions(w.finance2, bundle("finance"), w.finance2.roleCodes, [w.rvs]);
    expect(await rowFor(rvsFinance, cn.creditNoteId)).toBeUndefined();
    await expect(decideCreditNote(rvsFinance, cn.creditNoteId, { decision: "approved" })).rejects.toMatchObject({ code: expect.stringMatching(/not_found|forbidden/) });

    await decideCreditNote(w.finance2, cn.creditNoteId, { decision: "approved" });
    await refreshActionItems(w.orgId);
    expect(await rowFor(w.finance2, cn.creditNoteId)).toBeUndefined();
  });

  it("a payment above the one-step amount: in To approve for the other finance person only", async () => {
    const { inv } = await issuedInvoice("CUS-004", "24", "100");
    const p = await createPayment(w.finance, { direction: "inbound", customerId: inv.customerId, method: "bank_transfer", paidOn: inv.issueDate!, amount: "500" });
    await submitPayment(w.finance, p.paymentId);
    await refreshActionItems(w.orgId);
    const r = await rowFor(w.finance2, p.paymentId);
    expect(r?.kind).toBe("approval.payment_record");
    expect(r?.canDecide).toBe(true);
    expect(r?.displayTitle).toMatch(/^Payment from /);
    expect((await rowFor(w.finance, p.paymentId))?.canDecide ?? false).toBe(false);
    expect(await rowFor(w.sales, p.paymentId)).toBeUndefined();
    await decidePayment(w.finance2, p.paymentId, { decision: "returned", note: "Wrong date (fictional)" });
    await refreshActionItems(w.orgId);
    expect(await rowFor(w.finance2, p.paymentId)).toBeUndefined();
  });
});

describe("S-01 the credit check counts unpaid invoices, not paid orders", () => {
  it("an order counts until billed; then its invoice counts until paid; a paid order counts nothing", async () => {
    const c = await customerByCode("CUS-005");
    const base = await creditExposure(db, w.orgId, c.id);
    const { inv, orderId } = await issuedInvoice("CUS-005", "10", "100"); // ₱1,000 (no tax configured)
    const total = new Decimal(inv.totalAmount);
    expect((await creditExposure(db, w.orgId, c.id)).minus(base).toFixed(2)).toBe(total.toFixed(2));
    // Part paid: only what is still to pay counts.
    const p = await createPayment(w.finance, { direction: "inbound", customerId: c.id, method: "cash", paidOn: inv.issueDate!, amount: "400" });
    await submitPayment(w.finance, p.paymentId);
    await decidePayment(w.finance2, p.paymentId, { decision: "approved" });
    await recordPayment(w.finance, p.paymentId, { password: PW });
    expect((await creditExposure(db, w.orgId, c.id)).minus(base).toFixed(2)).toBe(total.minus(400).toFixed(2));
    // Paid in full: the order and its invoice no longer use the customer's limit, although the order stays "billed".
    const p2 = await createPayment(w.finance, { direction: "inbound", customerId: c.id, method: "cash", paidOn: inv.issueDate!, amount: total.minus(400).toFixed(2) });
    await submitPayment(w.finance, p2.paymentId);
    await decidePayment(w.finance2, p2.paymentId, { decision: "approved" });
    await recordPayment(w.finance, p2.paymentId, { password: PW });
    expect((await creditExposure(db, w.orgId, c.id)).minus(base).toFixed(2)).toBe("0.00");
    expect(orderId).toBeTruthy();
  });

  it("a confirmed order not billed yet still counts at its value", async () => {
    const c = await customerByCode("CUS-005");
    const base = await creditExposure(db, w.orgId, c.id);
    const prod = await productBySku("ACS-135");
    const o = await createOrder(w.sales, { customerId: c.id, requestedDeliveryOn: today(), lines: [{ productId: prod.id, qtyUnits: "5", unitPrice: "100" }] });
    await confirmOrder(w.sales, o.id);
    expect((await creditExposure(db, w.orgId, c.id)).minus(base).toFixed(2)).toBe("500.00");
  });
});

describe("S-02 the online shop shelf is left out of set aside unless chosen", () => {
  it("set aside skips the shop shelf; 'also use the online shop shelf' takes it", async () => {
    const [fg] = await db.select().from(locations).where(and(eq(locations.siteId, w.nfd.id), eq(locations.code, "FG-01")));
    const [shop] = await db.insert(locations).values({ siteId: w.nfd.id, warehouseId: fg.warehouseId, code: "SHOP-QA6", name: "Online shop shelf (test)", kind: "storage", takeoutShelf: true }).returning();
    const prod = await productBySku("ACS-135");
    // The shop lot expires first, so first-expiry-first would choose it.
    const soon = new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10);
    const [lot] = await db.insert(inventoryLots).values({ organizationId: w.orgId, siteId: w.nfd.id, lotNumber: `L-QA6-SHOP-${Date.now().toString(36).toUpperCase()}`, itemKind: "product", productId: prod.id, expiresOn: soon, manufacturedOn: today(), qualityStatus: "released", baseUom: "pcs" }).returning();
    await db.transaction((tx) => postMovement(tx, w.manager, { movementType: "receipt", lotId: lot.id, toLocationId: shop.id, qtyBase: "30", sourceDocumentType: "test_fixture" }));

    const c = await customerByCode("CUS-003");
    const order = async () => {
      const o = await createOrder(w.sales, { customerId: c.id, requestedDeliveryOn: today(), lines: [{ productId: prod.id, qtyUnits: "10", unitPrice: "100" }] });
      await confirmOrder(w.sales, o.id);
      return o.id;
    };
    const placesOf = async (orderId: string) =>
      (await db.select({ loc: stockAllocations.locationId }).from(stockAllocations).innerJoin(salesOrderLines, eq(salesOrderLines.id, stockAllocations.salesOrderLineId)).where(eq(salesOrderLines.salesOrderId, orderId))).map((r) => r.loc);

    const a = await order();
    await allocateOrder(w.warehouse, a);
    expect(await placesOf(a)).not.toContain(shop.id);

    const b = await order();
    await allocateOrder(w.warehouse, b, { includeShopShelf: true });
    expect(await placesOf(b)).toContain(shop.id);
  });
});

describe("S-04 money refusals in words", () => {
  it("a credit larger than what is still to pay: pesos with the sign, no code under the field", async () => {
    const { inv } = await issuedInvoice("CUS-004", "24", "100");
    const err = await createCreditNote(w.finance, { invoiceId: inv.id, amount: "999999", reasonCode: "pricing_error", reason: "Too much (fictional)" }).catch((e) => e);
    const s = toActionState(err);
    expect(s?.fieldErrors?.amount).toMatch(/^Only ₱2,400\.00 is still to pay/);
    expect(s?.fieldErrors?.amount).not.toMatch(/OVER_APPLICATION/);
  });
});
