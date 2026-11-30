/**
 * ADR-144 §1 customer-only products ("Only for these customers"). Owner 2026-11-30: "Products may only be specific
 * for specific customers so they can't see all products."
 *
 * Proves, on the full seed (W3D + W4E portal tenants): the product appears in the portal catalogue only for its
 * listed customers in every catalogue mode (customer_price_list, all_priced, curated), even when a general list
 * prices it; a direct portal order by product id is refused; staff orders, price offers and customer price lists
 * for another customer are refused with "Only for <name>"; existing documents are not changed but are listed as a
 * warning; add/remove are audited; negative tests for a role without the permission, another site and another
 * customer.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, portalCatalogItems, priceListLines, priceLists, products, salesOrderLines, salesOrders } from "@/db/schema";
import { addPortalCatalogItem, placePortalOrder, portalCatalogue, setPortalCatalogMode, type PortalAuthContext } from "@/modules/portal";
import {
  addProductCustomer,
  createOrder,
  createPriceList,
  createQuote,
  customerOnlyProducts,
  productCustomerView,
  removeProductCustomer,
  setProductOnlyForCustomers,
} from "@/modules/sales";
import { resetTestDatabase } from "../../support/db";
import { asUser, expectCode } from "../../support/kit";
import { inDays, withPermissions } from "../../support/w3d";
import { loadW4e, portalSignIn, type W4e } from "../../support/w4e";

let w: W4e;
let joy: PortalAuthContext; // Mabuhay buyer (own price list)
let carla: PortalAuthContext; // Salon Amihan buyer (all_priced)
let spa: string; // the Salon-only product
let generalId: string;

const order = (lines: { productId: string; qty: string }[]) => ({ lines, requestedDeliveryOn: inDays(14) });

beforeAll(async () => {
  await resetTestDatabase();
  w = await loadW4e();
  joy = (await portalSignIn("portal.mabuhay@bryels-care.test")).ctx;
  carla = (await portalSignIn("portal.salon@bryels-care.test")).ctx;
  const [p] = await db.insert(products).values({ organizationId: w.orgId, skuCode: "T144-SPA-01", name: "Fictional Salon Spa Body Oil", family: "lotion", unitNetMassG: "100" }).returning();
  spa = p.id;
  const [general] = await db.select().from(priceLists).where(and(eq(priceLists.code, "PL-GENERAL"), eq(priceLists.status, "approved")));
  generalId = general.id;
  // Priced on the approved general list: before ADR-144 every all_priced customer would see it.
  await db.insert(priceListLines).values({ priceListId: general.id, productId: spa, unitAmount: "150.00" });
});

describe("only for these customers: the portal catalogue", () => {
  it("before: an all_priced customer sees a product the general list prices", async () => {
    await setPortalCatalogMode(w.sales, w.mabuhayTenantId, "all_priced");
    expect((await portalCatalogue(joy)).some((i) => i.productId === spa)).toBe(true);
  });

  it("only the listed customer sees it, in every mode; the staff change is audited", async () => {
    await addProductCustomer(w.sales, spa, w.salonId);
    const [p] = await db.select().from(products).where(eq(products.id, spa));
    expect(p.onlyForListedCustomers).toBe(true);
    expect((await portalCatalogue(carla)).some((i) => i.productId === spa)).toBe(true);
    // all_priced
    expect((await portalCatalogue(joy)).some((i) => i.productId === spa)).toBe(false);
    // curated, even when staff put it on Mabuhay's list
    await setPortalCatalogMode(w.sales, w.mabuhayTenantId, "curated");
    await expectCode(addPortalCatalogItem(w.sales, w.mabuhayTenantId, spa), "validation");
    await db.insert(portalCatalogItems).values({ organizationId: w.orgId, tenantId: w.mabuhayTenantId, productId: spa, createdBy: w.sales.userId }); // as if added before
    expect((await portalCatalogue(joy)).some((i) => i.productId === spa)).toBe(false);
    // customer_price_list, even when an (older) approved list of Mabuhay prices it
    await setPortalCatalogMode(w.sales, w.mabuhayTenantId, "customer_price_list");
    const [own] = await db.select().from(priceLists).where(and(eq(priceLists.customerId, w.mabuhayId), eq(priceLists.status, "approved")));
    await db.insert(priceListLines).values({ priceListId: own.id, productId: spa, unitAmount: "140.00" });
    expect((await portalCatalogue(joy)).some((i) => i.productId === spa)).toBe(false);
    const ev = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, spa), eq(auditEvents.action, "sales.product_customer.added")));
    expect(ev).toHaveLength(1);
    expect(ev[0].after).toMatchObject({ customerId: w.salonId });
  });

  it("another customer cannot order it by product id from the portal", async () => {
    const e = await placePortalOrder(joy, order([{ productId: spa, qty: "24" }])).catch((x) => x);
    expect(e.code).toBe("validation");
    expect(JSON.stringify(e.details)).toMatch(/not in your approved catalogue/);
    expect(JSON.stringify(e.details)).not.toMatch(/Salon/); // never names the other customer to a customer
    // the listed customer can
    const r = await placePortalOrder(carla, order([{ productId: spa, qty: "24" }]));
    expect(["confirmed", "pending_approval"]).toContain(r.status);
  });
});

describe("only for these customers: staff documents", () => {
  it("a customer order for another customer is refused with the plain reason; the listed customer is fine", async () => {
    const e = await createOrder(w.sales, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(14), lines: [{ productId: spa, qtyUnits: "24" }] }).catch((x) => x);
    expect(e.code).toBe("validation");
    expect(e.message).toMatch(/Only for Salon Amihan/);
    const ok = await createOrder(w.sales, { customerId: w.salonId, requestedDeliveryOn: inDays(14), lines: [{ productId: spa, qtyUnits: "24" }] });
    expect(ok.status).toBe("draft");
  });

  it("the restriction holds at every site; a person at another site only cannot enter an order here", async () => {
    // RVS: same rule (products and customers are organization records).
    const rvsCtx = await asUser(w, "sales@bryels-care.test", "sales_cs", [w.rvs, w.nfd]);
    await expectCode(createOrder(rvsCtx, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(14), lines: [{ productId: spa, qtyUnits: "24" }], siteId: w.rvs.id } as never), "validation");
    // sales2 works only at RVS: no order at NFD even for the listed customer.
    await expectCode(createOrder(w.salesRvs, { customerId: w.salonId, requestedDeliveryOn: inDays(14), lines: [{ productId: spa, qtyUnits: "24" }], siteId: w.nfd.id } as never), "not_found"); // a site outside the assignment is not even named
  });

  it("a price offer and a customer price list for another customer are refused; the general list may price it", async () => {
    const q = await createQuote(w.sales, { customerId: w.mabuhayId, lines: [{ productId: spa, qtyUnits: "24" }] }).catch((x) => x);
    expect(q.message).toMatch(/Only for Salon Amihan/);
    const pl = await createPriceList(w.sales, { partyKind: "customer", customerId: w.mabuhayId, effectiveFrom: inDays(30), lines: [{ productId: spa, unitAmount: "100" }] }).catch((x) => x);
    expect(pl.code).toBe("validation");
    expect(pl.message).toMatch(/Only for Salon Amihan/);
    // Salon's own list may price it (there is no open Salon draft in the seed? create a new code to be safe)
    const salonList = await createPriceList(w.sales, { code: "PL-T144-SALON", partyKind: "customer", customerId: w.salonId, effectiveFrom: inDays(30), lines: [{ productId: spa, unitAmount: "145" }] });
    expect(salonList.status).toBe("draft");
    expect(generalId).toBeTruthy();
  });

  it("existing open documents are not changed, but the product page lists them as a warning", async () => {
    // An order of Mabuhay written before the restriction (inserted directly: the service now refuses it).
    const [any] = await db.select().from(salesOrders).where(and(eq(salesOrders.customerId, w.mabuhayId), eq(salesOrders.status, "confirmed"))).limit(1);
    await db.insert(salesOrderLines).values({ salesOrderId: any.id, lineNo: 99, productId: spa, qtyUnits: "12", unitPrice: "150" });
    const v = await productCustomerView(w.sales, spa);
    expect(v.only).toBe(true);
    expect(v.customers.map((c) => c.name)).toEqual(["Salon Amihan"]);
    expect(v.words).toBe("Only for Salon Amihan");
    expect(v.otherCustomersOpen.some((d) => d.kind === "customer_order" && d.number === any.orderNumber && d.customerName.startsWith("Mabuhay"))).toBe(true);
    expect(v.otherCustomersOpen.some((d) => d.kind === "price_list")).toBe(true); // Mabuhay's own approved list above
    const [still] = await db.select().from(salesOrderLines).where(and(eq(salesOrderLines.salesOrderId, any.id), eq(salesOrderLines.lineNo, 99)));
    expect(still.qtyUnits).toBe("12.000000");
  });

  it("the customer page lists the customer's own products", async () => {
    expect((await customerOnlyProducts(w.sales, w.salonId)).map((p) => p.sku)).toContain("T144-SPA-01");
    expect((await customerOnlyProducts(w.sales, w.mabuhayId)).map((p) => p.sku)).not.toContain("T144-SPA-01");
  });
});

describe("who may change it", () => {
  it("roles without sales.product_customer.admin are refused; the auditor and the warehouse only read", async () => {
    await expectCode(addProductCustomer(w.warehouse, spa, w.mabuhayId), "forbidden");
    await expectCode(addProductCustomer(w.auditor, spa, w.mabuhayId), "forbidden");
    await expectCode(addProductCustomer(withPermissions(w.sales, ["sales.sales_order.view", "masterdata.product.view"]), spa, w.mabuhayId), "forbidden");
    await expectCode(setProductOnlyForCustomers(w.warehouse, spa, false, "Test"), "forbidden");
    expect((await productCustomerView(w.auditor, spa)).words).toBe("Only for Salon Amihan");
  });

  it("an unknown product or customer is not found; the same customer twice is one row", async () => {
    await expectCode(addProductCustomer(w.sales, "00000000-0000-7000-8000-000000000000", w.salonId), "not_found");
    await expectCode(addProductCustomer(w.sales, spa, "00000000-0000-7000-8000-000000000000"), "not_found");
    await addProductCustomer(w.sales, spa, w.salonId);
    expect((await productCustomerView(w.sales, spa)).customers).toHaveLength(1);
  });

  it("removing the last customer keeps it only for nobody (never open to all by accident); switching off needs a reason", async () => {
    await removeProductCustomer(w.sales, spa, w.salonId, "Contract ended (fictional)");
    expect((await portalCatalogue(carla)).some((i) => i.productId === spa)).toBe(false);
    expect((await productCustomerView(w.sales, spa)).words).toBe("Only for: nobody yet");
    await expectCode(setProductOnlyForCustomers(w.sales, spa, false, ""), "validation");
    await setProductOnlyForCustomers(w.sales, spa, false, "Sell to everyone again (fictional)");
    expect((await portalCatalogue(carla)).some((i) => i.productId === spa)).toBe(true);
    const actions = (await db.select({ a: auditEvents.action }).from(auditEvents).where(eq(auditEvents.entityId, spa))).map((r) => r.a);
    expect(actions).toEqual(expect.arrayContaining(["sales.product_customer.added", "sales.product_customer.removed", "sales.product_customer.mode_changed"]));
  });
});
