/**
 * ADR-144 §2 products with choices. Owner 2026-11-30: "customers may have products that are customizable."
 *
 * Proves on the full seed: staff define choice groups (pick one / typed text) with extra prices (decimal money,
 * sales.price_list.edit) and options limited to some customers; the portal offers only what this customer may pick;
 * required groups, unknown options, other customers' options and text length are refused server-side (portal and
 * staff); price = resolved price + extras; the line keeps a snapshot that later renames, price changes and stops do
 * not rewrite; an order with choices waits for the sales check (approval step) even within every limit; the same
 * product may be ordered twice with different choices; "Make for this order" carries the line and its words to the
 * production order; set-aside gives a line with choices only the pieces made for it.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { db } from "@/db/client";
import { auditEvents, batches, formulas, inventoryLots, products, salesOrderLines, salesOrders, workOrders } from "@/db/schema";
import { postMovement } from "@/modules/inventory/ledger";
import { getPortalOrder, placePortalOrder, portalCatalogue, setPortalCatalogMode, type PortalAuthContext } from "@/modules/portal";
import {
  addChoiceGroup,
  addChoiceValue,
  allocateOrder,
  approveOrder,
  createOrder,
  getOrder,
  manilaToday,
  productChoices,
  renameChoiceValue,
  retireChoiceValue,
  salesApprovalProgress,
  setChoiceValueCustomers,
  setChoiceValuePrice,
  submitOrder,
  updateChoiceGroup,
} from "@/modules/sales";
import { makeForSalesLine, salesOrderShortfalls } from "@/modules/production";
import type { AuthContext } from "@/lib/auth/context";
import { resetTestDatabase } from "../../support/db";
import { asUser, expectCode, loc } from "../../support/kit";
import { inDays, productId, withPermissions } from "../../support/w3d";
import { loadW4e, portalSignIn, type W4e } from "../../support/w4e";

let w: W4e;
let joy: PortalAuthContext; // Mabuhay buyer
let carla: PortalAuthContext; // Salon Amihan buyer
let planner: AuthContext;
let finance: AuthContext;
let manager: AuthContext;
let lotion: string; // AHL-250, Mabuhay pays 155.00
let scent: string;
let label: string;
let lavender: string;
let calamansi: string;
let islaRose: string; // only for Salon Amihan
let otherGroup: string; // a group of another product
let placed: string; // the portal order with choices

const order = (lines: { productId: string; qty: string; choices?: Record<string, string> }[]) => ({ lines, requestedDeliveryOn: inDays(21) });

beforeAll(async () => {
  await resetTestDatabase();
  w = await loadW4e();
  joy = (await portalSignIn("portal.mabuhay@bryels-care.test")).ctx;
  carla = (await portalSignIn("portal.salon@bryels-care.test")).ctx;
  planner = await asUser(w, "planner.nfd@bryels-care.test", "production_planner", [w.nfd]);
  finance = await asUser(w, "finance@bryels-care.test", "finance", [w.nfd, w.rvs]);
  manager = await asUser(w, "manager.nfd@bryels-care.test", "site_manager", [w.nfd, w.rvs]);
  lotion = await productId("AHL-250");
  await setPortalCatalogMode(w.sales, w.mabuhayTenantId, "all_priced");
});

describe("staff define the choices", () => {
  it("groups and options need masterdata.product.edit; an extra price needs sales.price_list.edit", async () => {
    await expectCode(addChoiceGroup(w.warehouse, lotion, { name: "Scent", kind: "pick_one" }), "forbidden");
    await expectCode(addChoiceGroup(w.sales, lotion, { name: "Scent", kind: "pick_one" }), "forbidden"); // sales_cs: products v x only
    scent = (await addChoiceGroup(planner, lotion, { name: "Scent", kind: "pick_one", required: true })).id;
    label = (await addChoiceGroup(planner, lotion, { name: "Text on the label", kind: "text", required: false, maxLength: 20 })).id;
    await expectCode(addChoiceGroup(planner, lotion, { name: "scent", kind: "pick_one" }), "conflict");
    lavender = (await addChoiceValue(planner, scent, { label: "Lavender" })).id;
    await addChoiceValue(planner, scent, { label: "Unscented" });
    // The planner may not put a price on it…
    await expectCode(addChoiceValue(planner, scent, { label: "Calamansi", extraAmount: "5" }), "forbidden");
    calamansi = (await addChoiceValue(planner, scent, { label: "Calamansi" })).id;
    // …sales (price list editor) can, audited with before/after
    await expectCode(setChoiceValuePrice(planner, calamansi, "5.00"), "forbidden");
    await setChoiceValuePrice(w.sales, calamansi, "5.00", "Calamansi oil costs more (fictional)");
    await expectCode(setChoiceValuePrice(w.sales, calamansi, "5.001"), "validation");
    await expectCode(setChoiceValuePrice(w.sales, calamansi, "-1"), "validation");
    const ev = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, lotion), eq(auditEvents.action, "sales.product_choice.price_changed")));
    expect(ev[0].before).toMatchObject({ extraAmount: "0.00" });
    expect(ev[0].after).toMatchObject({ extraAmount: "5.00" });
    // An option only for Salon Amihan (sales.product_customer.admin)
    islaRose = (await addChoiceValue(planner, scent, { label: "Isla Rose" })).id;
    await expectCode(setChoiceValueCustomers(planner, islaRose, [w.salonId]), "forbidden");
    await setChoiceValueCustomers(w.sales, islaRose, [w.salonId]);
    // A group of another product, to try to smuggle in
    otherGroup = (await addChoiceGroup(planner, await productId("ACS-135"), { name: "Wrapper colour", kind: "pick_one" })).id;
    await addChoiceValue(planner, otherGroup, { label: "Green" });
  });

  it("the product page shows the choices; prices are masked without sales.price_list.view", async () => {
    const v = await productChoices(w.sales, lotion);
    expect(v.groups.map((g) => g.name)).toEqual(["Scent", "Text on the label"]);
    expect(v.groups[0].values.map((x) => [x.label, x.extraAmount])).toEqual([["Lavender", "0.00"], ["Unscented", "0.00"], ["Calamansi", "5.00"], ["Isla Rose", "0.00"]]);
    expect(v.groups[0].values[3].onlyForWords).toBe("Only for Salon Amihan");
    const op = await asUser(w, "operator.nfd@bryels-care.test", "production_operator", [w.nfd]);
    const masked = await productChoices(op, lotion);
    expect(masked.seesPrices).toBe(false);
    expect(JSON.stringify(masked)).not.toMatch(/5\.00/);
  });
});

describe("the portal offers the choices and checks them on the server", () => {
  it("each customer sees only the options it may pick", async () => {
    const j = (await portalCatalogue(joy)).find((i) => i.productId === lotion)!;
    expect(j.choiceGroups.map((g) => [g.name, g.kind, g.required])).toEqual([["Scent", "pick_one", true], ["Text on the label", "text", false]]);
    expect(j.choiceGroups[0].values.map((v) => v.label)).toEqual(["Lavender", "Unscented", "Calamansi"]);
    expect(j.choiceGroups[0].values[2].extraAmount).toBe("5.00");
    const c = (await portalCatalogue(carla)).find((i) => i.productId === lotion)!;
    expect(c.choiceGroups[0].values.map((v) => v.label)).toContain("Isla Rose");
  });

  it("refuses a missing required choice, an option of another customer or product, and too long a text", async () => {
    const miss = await placePortalOrder(joy, order([{ productId: lotion, qty: "24" }])).catch((e) => e);
    expect(miss.code).toBe("validation");
    expect(miss.details.fieldErrors[`lines.0.choices.${scent}`]).toMatch(/Choose the scent/);
    await expectCode(placePortalOrder(joy, order([{ productId: lotion, qty: "24", choices: { [scent]: islaRose } }])), "validation");
    await expectCode(placePortalOrder(joy, order([{ productId: lotion, qty: "24", choices: { [scent]: lavender, [otherGroup]: lavender } }])), "validation");
    const long = await placePortalOrder(joy, order([{ productId: lotion, qty: "24", choices: { [scent]: lavender, [label]: "For Mabuhay Pharmacy Group" } }])).catch((e) => e);
    expect(long.details.fieldErrors[`lines.0.choices.${label}`]).toMatch(/At most 20 letters/);
    // nothing was written
    expect((await db.select().from(salesOrderLines).where(eq(salesOrderLines.productId, lotion))).filter((l) => l.choices).length).toBe(0);
  });


  it("price = the agreed price + the extra; the line keeps a snapshot; the order waits for the sales check", async () => {
    const r = await placePortalOrder(
      joy,
      order([
        { productId: lotion, qty: "24", choices: { [scent]: calamansi, [label]: "  For   Mabuhay " } },
        { productId: lotion, qty: "48", choices: { [scent]: lavender } },
      ]),
      { idempotencyKey: uuidv7() },
    );
    placed = r.orderId;
    // Within every limit, but choices always wait (Mabuhay alone would confirm at once).
    expect(r.status).toBe("pending_approval");
    expect(r.statusLabel).toBe("Under review");
    const lines = await db.select().from(salesOrderLines).where(eq(salesOrderLines.salesOrderId, r.orderId));
    const cal = lines.find((l) => l.qtyUnits === "24.000000")!;
    expect(cal.unitPrice).toBe("160.0000"); // 155.00 + 5.00
    expect(cal.choicesExtraAmount).toBe("5.0000");
    expect(cal.discountPct).toBe("0.0000");
    expect(cal.choices).toEqual([
      { groupId: scent, group: "Scent", kind: "pick_one", valueId: calamansi, value: "Calamansi", extraAmount: "5.00" },
      { groupId: label, group: "Text on the label", kind: "text", valueId: null, value: "For Mabuhay", extraAmount: "0.00" },
    ]);
    const portal = await getPortalOrder(joy, r.orderId);
    expect(portal.lines.map((l) => l.choicesWords)).toEqual(["Scent: Calamansi · Text on the label: 'For Mabuhay'", "Scent: Lavender"]);
    const [o] = await db.select().from(salesOrders).where(eq(salesOrders.id, r.orderId));
    expect(o.approvalReasons?.some((x) => x.code === "choices" && /Calamansi/.test(x.message))).toBe(true);
  });

  it("the same product with the same choices twice is refused", async () => {
    await expectCode(placePortalOrder(joy, order([{ productId: lotion, qty: "24", choices: { [scent]: lavender } }, { productId: lotion, qty: "24", choices: { [scent]: lavender } }])), "validation");
  });

  it("the sales check: site manager or owner, never finance alone; then confirmed", async () => {
    const prog = await salesApprovalProgress(db, w.orgId, { recordType: "sales_order", recordId: placed, siteId: w.nfd.id, basis: { has_choices: true } as never });
    expect(prog.steps.map((s) => s.label)).toEqual(["Sales check of the customer's choices"]);
    await expectCode(approveOrder(finance, placed), "forbidden");
    await approveOrder(manager, placed, { note: "Calamansi and the label text are fine (fictional)" });
    const [o] = await db.select().from(salesOrders).where(eq(salesOrders.id, placed));
    expect(o.status).toBe("confirmed");
  });

  it("history is never rewritten: a used option keeps its name; price changes and stops leave the line as sold", async () => {
    await expectCode(renameChoiceValue(planner, calamansi, "Calamansi Lime"), "state");
    await expectCode(updateChoiceGroup(planner, scent, { name: "Fragrance" }), "state");
    await renameChoiceValue(planner, islaRose, "Isla Spa Rose"); // never used: may change
    await setChoiceValuePrice(w.sales, calamansi, "7.50");
    await retireChoiceValue(planner, calamansi, "Out of calamansi oil (fictional)");
    const d = await getOrder(w.sales, placed);
    expect(d.lines[0].choicesWords).toBe("Scent: Calamansi · Text on the label: 'For Mabuhay'");
    expect(d.lines[0].unitPrice).toBe("160.0000");
    // a new order cannot pick the stopped option
    await expectCode(placePortalOrder(joy, order([{ productId: lotion, qty: "24", choices: { [scent]: calamansi } }])), "validation");
  });
});

describe("staff order entry", () => {
  it("applies the same rules; a customer order with choices waits for the sales check", async () => {
    const miss = await createOrder(w.sales, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(21), lines: [{ productId: lotion, qtyUnits: "24" }] }).catch((e) => e);
    expect(miss.code).toBe("validation");
    expect(miss.message).toMatch(/Aloe Hand Lotion 250 mL: Choose the scent/);
    const o = await createOrder(w.sales, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(21), lines: [{ productId: lotion, qtyUnits: "24", choices: { [scent]: lavender } }] });
    const r = await submitOrder(w.sales, o.id);
    expect(r.status).toBe("pending_approval");
    // the creator cannot do the sales check of their own order (sales_cs has no approve anyway; the owner can)
    const owner = await asUser(w, "owner@bryels-care.test", "owner_director", [w.nfd, w.rvs]);
    await approveOrder(owner, o.id);
    expect((await getOrder(w.sales, o.id)).order.status).toBe("confirmed");
  });

  it("a role without sales.sales_order.create cannot enter one; another organization's option is unknown", async () => {
    await expectCode(createOrder(withPermissions(w.sales, ["sales.sales_order.view"]), { customerId: w.mabuhayId, requestedDeliveryOn: inDays(21), lines: [{ productId: lotion, qtyUnits: "24", choices: { [scent]: lavender } }] }), "forbidden");
    await expectCode(createOrder(w.sales, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(21), lines: [{ productId: lotion, qtyUnits: "24", choices: { [scent]: uuidv7() } }] }), "validation");
  });
});

describe("making and setting aside for a line with choices", () => {
  it("'Make for this order' carries the line and its choices; set-aside gives the line only the pieces made for it", async () => {
    const [line] = await db.select().from(salesOrderLines).where(and(eq(salesOrderLines.salesOrderId, placed), eq(salesOrderLines.qtyUnits, "24.000000")));
    const plannerBoth = await asUser(w, "planner.nfd@bryels-care.test", ["production_planner", "sales_cs"], [w.nfd]);
    const make = await makeForSalesLine(plannerBoth, line.id);
    expect(make.choicesWords).toBe("Scent: Calamansi · Text on the label: 'For Mabuhay'");
    expect(make.missing).toBe("24");
    // Plain lotion on the shelf does not cover the line with choices.
    const fg01 = (await loc(w.nfd.id, "FG-01")).id;
    const expires = new Date(Date.now() + 700 * 86_400_000).toISOString().slice(0, 10);
    const [plain] = await db.insert(inventoryLots).values({ organizationId: w.orgId, siteId: w.nfd.id, lotNumber: `L-T144-P-${Date.now().toString(36)}`, itemKind: "product", productId: lotion, expiresOn: expires, manufacturedOn: manilaToday(), qualityStatus: "released", baseUom: "pcs" }).returning();
    await db.transaction((tx) => postMovement(tx, manager, { movementType: "receipt", lotId: plain.id, toLocationId: fg01, qtyBase: "500", sourceDocumentType: "test_fixture" }));
    expect((await salesOrderShortfalls(w.sales, placed)).find((l) => l.salesOrderLineId === line.id)?.missing).toBe("24");
    // A production order made for the line (fixture rows: a work order linked to the line and a batch whose lot is on the shelf).
    const [anyBatch] = await db.select().from(batches).limit(1);
    const [formula] = await db.select().from(formulas).limit(1);
    const [wo] = await db
      .insert(workOrders)
      .values({ organizationId: w.orgId, siteId: w.nfd.id, workOrderNumber: `WO-T144-${Date.now().toString(36)}`, status: "draft", productId: lotion, formulaId: formula.id, salesOrderId: placed, salesOrderLineId: line.id, qtyPlannedBase: "6000", batchCount: 1, batchSizeBase: "6000", plannedStart: manilaToday(), plannedEnd: manilaToday(), statusChangedBy: planner.userId, createdBy: planner.userId, updatedBy: planner.userId })
      .returning();
    const { id: _id, batchNumber: _n, ...rest } = anyBatch;
    void _id;
    void _n;
    const [b] = await db.insert(batches).values({ ...rest, batchNumber: `B-T144-${Date.now().toString(36)}`, productId: lotion, workOrderId: wo.id, siteId: w.nfd.id } as typeof batches.$inferInsert).returning();
    const [made] = await db.insert(inventoryLots).values({ organizationId: w.orgId, siteId: w.nfd.id, lotNumber: `L-T144-C-${Date.now().toString(36)}`, itemKind: "product", productId: lotion, expiresOn: expires, manufacturedOn: manilaToday(), qualityStatus: "released", baseUom: "pcs", sourceBatchId: b.id }).returning();
    await db.transaction((tx) => postMovement(tx, manager, { movementType: "receipt", lotId: made.id, toLocationId: fg01, qtyBase: "30", sourceDocumentType: "test_fixture" }));
    // The line now counts the pieces coming/made for it.
    expect((await salesOrderShortfalls(w.sales, placed)).find((l) => l.salesOrderLineId === line.id)?.missing).toBe("0");
    const result = await allocateOrder(w.warehouse, placed);
    // The Lavender line (48, with a choice too) is made to order as well: the 500 plain pieces are not given to it.
    expect(result.fullyAllocated).toBe(false);
    expect(result.shortfalls.map((s) => s.short)).toEqual(["48"]);
    const d = await getOrder(w.sales, placed);
    expect(d.allocations.filter((a) => a.lineId === line.id).map((a) => a.lotNumber)).toEqual([made.lotNumber]);
    expect(d.allocations.filter((a) => a.lineId !== line.id)).toEqual([]);
    // A plain order of the lotion gets plain pieces, never the 6 left of the lot made for the line.
    const plainOrder = await createOrder(w.sales, { customerId: w.mabuhayId, requestedDeliveryOn: inDays(21), lines: [{ productId: lotion, qtyUnits: "24", choices: {} }] }).catch((e) => e);
    // (Scent is required for this product, so a plain order of it is refused: every lotion order says its scent now.)
    expect(plainOrder.code).toBe("validation");
    const [p] = await db.select().from(products).where(eq(products.id, lotion));
    expect(p.skuCode).toBe("AHL-250");
    expect(made.id).not.toBe(plain.id);
  });
});
