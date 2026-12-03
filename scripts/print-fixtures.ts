/**
 * Print fixtures (ADR-147, tests/e2e/print.cjs): adds to the lite demo, after `tests/e2e/demo-rehearsal.cjs`, the
 * records the storyline does not make, so every printed document can be checked: a quotation (sent), a stock count, a
 * complaint, a customer return and a credit note (issued). Everything goes through the module services as the demo
 * people (fictional data); it refuses to run outside demo mode.
 *   DATABASE_URL=… DEMO_MODE=true pnpm -s tsx --require ./scripts/worker-preload.cjs scripts/print-fixtures.ts
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "../src/db/client";
import * as s from "../src/db/schema";
import { buildContextForUser } from "../src/lib/auth/context";
import { createCreditNote, decideCreditNote, issueCreditNote, submitCreditNote } from "../src/modules/finance/credit-notes";
import { createCount } from "../src/modules/inventory/counts";
import { logComplaint } from "../src/modules/quality/complaints";
import { createQuote, submitQuote } from "../src/modules/sales/quotations";
import { createCustomerReturn } from "../src/modules/sales/returns";

async function as(email: string) {
  const [u] = await db.select().from(s.users).where(eq(s.users.email, email)).limit(1);
  if (!u) throw new Error(`No demo user ${email}`);
  const ctx = await buildContextForUser(u.id);
  if (!ctx) throw new Error(`No context for ${email}`);
  return ctx;
}

async function step(what: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    console.log(`[print-fixtures] ${what}: made`);
  } catch (e) {
    console.log(`[print-fixtures] ${what}: skipped (${(e as Error).message})`);
  }
}

async function main() {
  if (process.env.DEMO_MODE !== "true") throw new Error("Demo data only: set DEMO_MODE=true against a demo database.");
  const sales = await as("sales@bryels-care.test");
  const warehouse = await as("warehouse.nfd@bryels-care.test");
  const finance = await as("finance@bryels-care.test");

  const [customer] = await db.select().from(s.customers).where(eq(s.customers.organizationId, sales.organizationId)).orderBy(asc(s.customers.name)).limit(1);
  const [product] = await db.select().from(s.products).where(and(eq(s.products.organizationId, sales.organizationId), eq(s.products.status, "active"), eq(s.products.onlyForListedCustomers, false))).orderBy(asc(s.products.name)).limit(1);
  const [shipment] = await db.select().from(s.shipments).where(isNotNull(s.shipments.deliveryReceiptNumber)).orderBy(asc(s.shipments.createdAt)).limit(1);
  const [invoice] = await db.select().from(s.invoices).where(isNotNull(s.invoices.invoiceNumber)).orderBy(asc(s.invoices.invoiceNumber)).limit(1);

  await step("quotation", async () => {
    if (!customer || !product) throw new Error("no customer or product");
    const q = await createQuote(sales, { customerId: customer.id, lines: [{ productId: product.id, qtyUnits: "48" }], notesCustomer: "Prices valid for the quantities above (demo).", idempotencyKey: randomUUID() });
    // At the usual prices the quotation goes straight to "sent" (printable).
    await submitQuote(sales, q.id, { idempotencyKey: randomUUID() });
  });
  await step("stock count", async () => {
    const shelves = await db.select({ id: s.locations.id }).from(s.locations).where(eq(s.locations.siteId, warehouse.currentSiteId!)).orderBy(asc(s.locations.code)).limit(3);
    await createCount(warehouse, { countKind: "cycle", isBlind: false, locationIds: shelves.map((l) => l.id), counterUserIds: [warehouse.userId], notes: "Shelf check (demo)" });
  });
  await step("complaint", async () => {
    const [order] = shipment ? await db.select({ customerId: s.salesOrders.customerId }).from(s.salesOrders).where(eq(s.salesOrders.id, shipment.salesOrderId)).limit(1) : [];
    const customerId = order?.customerId ?? customer?.id;
    if (!customerId) throw new Error("no customer");
    await logComplaint(sales, { customerId, shipmentId: order ? shipment!.id : null, category: "packaging", description: "Two bottles arrived with loose caps (demo).", qtyAffected: "2", idempotencyKey: randomUUID() });
  });
  await step("customer return", async () => {
    if (!shipment) throw new Error("no shipped order");
    await createCustomerReturn(sales, { shipmentId: shipment.id, reasonCode: "damaged_in_transit", reasonNote: "Loose caps (demo).", idempotencyKey: randomUUID() });
  });
  await step("credit note", async () => {
    if (!invoice) throw new Error("no issued invoice");
    const cn = (await createCreditNote(finance, { invoiceId: invoice.id, amount: "100.00", reasonCode: "damaged_goods", reason: "Two bottles with loose caps (demo).", idempotencyKey: randomUUID() })) as { creditNoteId: string };
    const cnId = cn.creditNoteId;
    // Submitted by finance, approved by the owner (another person), issued by finance: numbered and printable.
    await submitCreditNote(finance, cnId);
    await decideCreditNote(await as("owner@bryels-care.test"), cnId, { decision: "approved", note: "OK (demo)" });
    await issueCreditNote(finance, cnId, { password: "demo1234", idempotencyKey: randomUUID() });
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
