import { execFileSync } from "node:child_process";
import { and, asc, count, eq, gt, ne } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { db } from "@/db/client";
import {
  auditEvents,
  batches,
  containers,
  customerPortalTenants,
  customers,
  portalUsers,
  stockTakeouts,
  equipment,
  formulaRevisions,
  formulas,
  inventoryBalances,
  inventoryLots,
  locations,
  materials,
  organizations,
  products,
  purchaseOrders,
  routingRevisions,
  routingSteps,
  routings,
  salesOrders,
  sites,
  stockAllocations,
  users,
  workOrders,
  bomLines,
} from "@/db/schema";
import { DEMO_SEED_VERSION, SANDBOX_ORG_NAME } from "@/lib/demo";
import { emptyTestDatabase } from "../../support/db";

/**
 * The lite demo profile (owner request 2026-11-06; src/db/seed-demo.ts, src/db/seeds/lite.ts, src/db/demo.ts):
 *   - loads on an empty database: one site, two products, two approved recipes and two approved routings only;
 *   - every storyline record stops at its stated step (made through the services);
 *   - start-up (`db:demo auto`) wipes and reloads once when the stored seed version or profile differs, and
 *     not on the next start;
 *   - the guards refuse: demo mode off, APP_ENV=production, real accounts (nothing changes).
 */
function runScript(file: string, args: string[], env: Record<string, string | undefined>) {
  try {
    const out = execFileSync(process.execPath, ["--import", "tsx", file, ...args], {
      env: { ...process.env, DEMO_MODE: "", ALLOW_DEMO_SEED: "", APP_ENV: "", DEMO_PROFILE: "", ...env },
      stdio: "pipe",
      encoding: "utf8",
    });
    return { code: 0, out };
  } catch (e) {
    const x = e as { status: number; stdout: string; stderr: string };
    return { code: x.status, out: `${x.stdout}\n${x.stderr}` };
  }
}

const demoOrg = async () => (await db.select().from(organizations).where(ne(organizations.name, SANDBOX_ORG_NAME)))[0];
const marker = async () => (await db.select().from(auditEvents).where(eq(auditEvents.action, "platform.demo.seeded")))[0];

beforeAll(async () => {
  await emptyTestDatabase();
  const r = runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true" });
  expect(r.code, r.out).toBe(0);
  expect(r.out).toContain("Empty database");
  expect(r.out).toContain("Demo data (lite) loaded");
}, 300_000);

describe("lite profile on an empty database", () => {
  it("one demo organization (plus the empty sandbox), one site, the demo accounts", async () => {
    const orgs = await db.select().from(organizations);
    expect(orgs.map((o) => o.name).sort()).toEqual(["Bryel's Care Corporation (demo)", SANDBOX_ORG_NAME].sort());
    const O = (await demoOrg()).id;
    expect((await db.select().from(sites).where(eq(sites.organizationId, O))).map((s) => s.name)).toEqual(["North Fields Plant"]);
    const emails = (await db.select({ e: users.email }).from(users).where(eq(users.organizationId, O))).map((u) => u.e);
    const firstNames = (await db.select({ n: users.displayName }).from(users).where(and(eq(users.organizationId, O), eq(users.status, "active")))).map((u) => u.n.split(" ")[0]);
    expect(new Set(firstNames).size, firstNames.join(", ")).toBe(firstNames.length);
    for (const e of ["owner@", "manager.nfd@", "planner.nfd@", "operator.nfd@", "checker.nfd@", "warehouse.nfd@", "qa.nfd@", "qa.lead@", "procurement@", "sales@", "finance@", "floor.nfd@"]) {
      expect(emails).toContain(`${e}bryels-care.test`);
    }
  });

  it("two products with recipes, two approved recipes, two approved routings with plain step names; ADR-144: two products to sell", async () => {
    const O = (await demoOrg()).id;
    const all = await db.select().from(products).where(eq(products.organizationId, O)).orderBy(asc(products.name));
    expect(all.map((p) => [p.name, p.labelling, p.unitsPerBox, p.status, p.onlyForListedCustomers])).toEqual([
      ["Acapulco Soap 135 g", "per_box", 24, "active", false],
      ["Aloe Hand Lotion 250 mL", "per_piece", 24, "active", false],
      ["Calm Hand Lotion 250 mL (your scent)", "per_box", 24, "active", false],
      ["Isla Spa Massage Oil 100 mL", "per_box", 24, "active", true],
    ]);
    const ps = all.filter((p) => p.name === "Acapulco Soap 135 g" || p.name === "Aloe Hand Lotion 250 mL");
    const fs = await db.select({ f: formulas, status: formulaRevisions.status }).from(formulas).innerJoin(formulaRevisions, eq(formulaRevisions.formulaId, formulas.id)).where(eq(formulas.organizationId, O));
    expect(fs.map((x) => x.status)).toEqual(["approved", "approved"]);
    const rs = await db.select({ id: routingRevisions.id, productId: routings.productId, status: routingRevisions.status }).from(routings).innerJoin(routingRevisions, eq(routingRevisions.routingId, routings.id)).where(eq(routings.organizationId, O));
    expect(rs.map((x) => x.status)).toEqual(["approved", "approved"]);
    const stepsOf = async (name: string) => {
      const p = ps.find((x) => x.name === name)!;
      const r = rs.find((x) => x.productId === p.id)!;
      return (await db.select().from(routingSteps).where(eq(routingSteps.routingRevisionId, r.id)).orderBy(asc(routingSteps.stepNo))).map((s) => s.name);
    };
    expect(await stepsOf("Acapulco Soap 135 g")).toEqual(["Check the area is clean", "Weigh the ingredients", "Heat and mix", "Pour into moulds", "Cure", "Cut", "Wrap and pack", "Move to the hold area"]);
    expect(await stepsOf("Aloe Hand Lotion 250 mL")).toEqual(["Check the area is clean", "Weigh", "Heat and mix", "Cool", "Check colour and smell", "Fill bottles", "Label and pack", "Move to the hold area"]);
    // ADR-137: the lotion shows the other ways of adding (counted sachets, mL, until the pH is right) and a QA-signed custom step.
    const lotionRev = rs.find((x) => x.productId === ps.find((p) => p.name === "Aloe Hand Lotion 250 mL")!.id)!;
    const custom = (await db.select().from(routingSteps).where(eq(routingSteps.routingRevisionId, lotionRev.id))).find((x) => x.name === "Check colour and smell")!;
    expect([custom.isCustom, custom.qaSigns]).toEqual([true, true]);
    const lotionLines = await db.select({ m: bomLines.addMethod }).from(bomLines).innerJoin(formulaRevisions, eq(formulaRevisions.id, bomLines.formulaRevisionId)).innerJoin(formulas, eq(formulas.id, formulaRevisions.formulaId)).where(eq(formulas.productId, ps.find((p) => p.name === "Aloe Hand Lotion 250 mL")!.id));
    expect(lotionLines.map((x) => x.m).filter((m) => m !== "weigh").sort()).toEqual(["as_needed", "count", "volume"]);
    const ms = await db.select().from(materials).where(eq(materials.organizationId, O));
    expect(ms).toHaveLength(15);
    expect(ms.filter((m) => m.materialKind === "packaging").map((m) => m.name).sort()).toEqual(["Lotion Bottle 250 mL", "Pump Cap", "Shipping Box (holds 24)", "Soap Wrapper 135 g"]);
    for (const m of [...ms, ...ps]) expect(m.name).not.toMatch(/PLACEHOLDER|^[A-Z]{2,4}-\d+$/);
  });

  it("the storyline: each record at its step", async () => {
    const O = (await demoOrg()).id;
    const wos = await db.select({ wo: workOrders, product: products.name }).from(workOrders).innerJoin(products, eq(products.id, workOrders.productId)).where(eq(workOrders.organizationId, O)).orderBy(asc(workOrders.workOrderNumber));
    const bs = await db.select().from(batches).where(eq(batches.organizationId, O)).orderBy(asc(batches.batchNumber));
    expect(wos.map((x) => [x.product, x.wo.status])).toEqual([
      ["Acapulco Soap 135 g", "closed"],
      ["Aloe Hand Lotion 250 mL", "completed"],
      ["Acapulco Soap 135 g", "in_progress"],
      ["Aloe Hand Lotion 250 mL", "released"],
    ]);
    expect(bs.map((b) => b.status)).toEqual(["closed", "awaiting_qc", "in_process", "planned"]);

    // The released soap: made in 5 boxes (4 × 24 + 22). ADR-138: the part box and one full box went to the online shop
    // shelf; 4 bars were taken out (Shopee 2, TikTok Shop 1, a sample for Isla Spa 1) from the part box, which is open now.
    const fg = (await db.select().from(locations).where(eq(locations.code, "FG-01")))[0];
    const shop = (await db.select().from(locations).where(eq(locations.code, "SHOP-01")))[0];
    expect(shop.takeoutShelf).toBe(true);
    const [soapLot] = await db.select().from(inventoryLots).where(eq(inventoryLots.id, bs[0].outputLotId!));
    expect(soapLot.qualityStatus).toBe("released");
    const bal = await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.lotId, soapLot.id), eq(inventoryBalances.locationId, fg.id)));
    expect(new Decimal(bal[0].qtyBase).toNumber()).toBe(72);
    const onShelf = await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.lotId, soapLot.id), eq(inventoryBalances.locationId, shop.id)));
    expect(new Decimal(onShelf[0].qtyBase).toNumber()).toBe(42);
    const boxes = await db.select().from(containers).where(eq(containers.organizationId, O));
    expect(boxes).toHaveLength(5);
    expect(boxes.filter((b) => b.currentLocationId === fg.id)).toHaveLength(3);
    expect(boxes.filter((b) => b.currentLocationId === shop.id).map((b) => b.status).sort()).toEqual(["open", "sealed"]);
    const tko = await db.select().from(stockTakeouts).where(eq(stockTakeouts.organizationId, O)).orderBy(asc(stockTakeouts.takeoutNumber));
    expect(tko.map((t) => [t.purpose, t.channel, Number(t.totalPieces), t.status])).toEqual([
      ["sold_online", "shopee", 2, "posted"],
      ["customer_sample", null, 1, "posted"],
      ["sold_online", "tiktok_shop", 1, "posted"],
    ]);
    // The lotion waits for QA in the QA waiting area.
    const [lotionLot] = await db.select().from(inventoryLots).where(eq(inventoryLots.id, bs[1].outputLotId!));
    expect(lotionLot.qualityStatus).toBe("quarantine");

    // Purchasing: one sent, one received; from the delivery a released lot waits to be put away and one lot waits for QA.
    const pos = await db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, O)).orderBy(asc(purchaseOrders.poNumber));
    expect(pos.map((p) => p.status)).toEqual(["sent", "received"]);
    const qua = (await db.select().from(locations).where(eq(locations.code, "QUA-01")))[0];
    const atQa = await db
      .select({ name: materials.name, status: inventoryLots.qualityStatus })
      .from(inventoryBalances)
      .innerJoin(inventoryLots, eq(inventoryLots.id, inventoryBalances.lotId))
      .innerJoin(materials, eq(materials.id, inventoryLots.materialId))
      .where(and(eq(inventoryBalances.locationId, qua.id), gt(inventoryBalances.qtyBase, "0")));
    expect(atQa.map((x) => `${x.name}:${x.status}`).sort()).toEqual(["Coconut Oil:released", "Glycerin:quarantine"]);

    // Use-first variety: the palm oil to use first expires within a month; the first coconut oil drum is opened.
    const lots = await db.select({ l: inventoryLots, name: materials.name }).from(inventoryLots).innerJoin(materials, eq(materials.id, inventoryLots.materialId)).where(eq(inventoryLots.organizationId, O));
    const palm = lots.filter((x) => x.name === "Palm Oil").map((x) => x.l.expiresOn!).sort();
    expect(new Date(palm[0]).getTime() - Date.now()).toBeLessThan(31 * 86_400_000);

    // Customer orders: soap ready to get from the shelf (two boxes set aside), lotion confirmed.
    const sos = await db.select().from(salesOrders).where(eq(salesOrders.organizationId, O)).orderBy(asc(salesOrders.orderNumber));
    expect(sos.map((o) => o.status)).toEqual(["allocated", "confirmed"]);
    const [n] = await db.select({ n: count() }).from(stockAllocations);
    expect(Number(n.n)).toBe(2);

    // Every batch belongs to a production order; nothing waits in the sending-out bay.
    expect(bs.every((b) => !!b.workOrderId)).toBe(true);
    const shp = (await db.select().from(locations).where(eq(locations.code, "SHP")))[0];
    expect(await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.locationId, shp.id), gt(inventoryBalances.qtyBase, "0")))).toHaveLength(0);
    // The equipment is ready for the next batch: clean after its last use, calibration due in the future.
    const eq_ = await db.select().from(equipment).where(eq(equipment.organizationId, O));
    expect(eq_.length).toBeGreaterThan(0);
    for (const e of eq_) {
      expect(e.status, e.code).toBe("in_service");
      expect(e.cleaningStatus, e.code).toBe("clean");
      if (e.calibrationDueDate) expect(new Date(e.calibrationDueDate).getTime(), e.code).toBeGreaterThan(Date.now());
    }

    // The completeness marker carries the profile and the version.
    expect((await marker()).after).toMatchObject({ profile: "lite", seedVersion: DEMO_SEED_VERSION });
  });
});

describe("live check 2026-11-06: the small demo tells the truth", () => {
  const ctxs = async () => {
    const { registerAppHooks } = await import("@/modules/wiring");
    registerAppHooks();
    const { buildContextForUser } = await import("@/lib/auth/context");
    const O = (await demoOrg()).id;
    const [site] = await db.select().from(sites).where(eq(sites.organizationId, O));
    const ctx = async (email: string) => (await buildContextForUser((await db.select().from(users).where(eq(users.email, email)))[0].id, site.id))!;
    return { O, owner: await ctx("owner@bryels-care.test"), planner: await ctx("planner.nfd@bryels-care.test"), sales: await ctx("sales@bryels-care.test"), operator: await ctx("operator.nfd@bryels-care.test") };
  };

  it("finding 1: the lotion orders are made for Isla Spa by the planner; the order is 'coming', never 'needs making'", { timeout: 60_000 }, async () => {
    const { O, owner, planner, sales } = await ctxs();
    const prod = await import("@/modules/production");
    const { getWorkFlowItems } = await import("@/modules/analytics");
    const [isla] = await db.select().from(salesOrders).where(and(eq(salesOrders.organizationId, O), eq(salesOrders.status, "confirmed")));
    const wos = await db.select({ wo: workOrders, product: products.name, by: users.displayName }).from(workOrders).innerJoin(products, eq(products.id, workOrders.productId)).innerJoin(users, eq(users.id, workOrders.createdBy)).where(eq(workOrders.organizationId, O)).orderBy(asc(workOrders.workOrderNumber));
    expect(wos.filter((x) => x.product.startsWith("Aloe")).map((x) => x.wo.salesOrderId)).toEqual([isla.id, isla.id]);
    expect(new Set(wos.map((x) => x.by))).toEqual(new Set(["Cora Villamor"]));
    const [line] = await prod.salesOrderShortfalls(sales, isla.id);
    expect(line.missing).toBe("0");
    expect(line.comingText).toBe("coming: 48 waiting for QA");
    expect((await prod.customerOrdersShort(planner, { limit: 20 })).some((l) => l.salesOrderId === isla.id)).toBe(false);
    expect((await getWorkFlowItems(owner, "so_short")).items.map((i) => i.id)).not.toContain(isla.id);
    expect((await getWorkFlowItems(owner, "short_no_wo")).items.map((i) => i.id)).not.toContain(isla.id);
    expect((await getWorkFlowItems(owner, "so_coming")).items.find((i) => i.id === isla.id)?.label).toBe("Isla Spa Supplies · coming: 48 waiting for QA");
  });

  it("finding 2: the weigh card of the order not started says to start it, not that the role cannot weigh", { timeout: 60_000 }, async () => {
    const { O, operator } = await ctxs();
    const prod = await import("@/modules/production");
    const [b] = await db.select().from(batches).where(and(eq(batches.organizationId, O), eq(batches.status, "planned")));
    const v = await prod.getWeighView(operator, b.id);
    expect(v.weighBlock?.code).toBe("not_picked");
    expect(v.weighBlock?.sentence).toBe("Start the batch first: get the materials, then do the clean-area check on step 1.");
  });

  it("finding 4: the released soap's box labels are printed (label service); the BMR explains 120 made vs 118 boxed", { timeout: 60_000 }, async () => {
    const { O, owner } = await ctxs();
    const prod = await import("@/modules/production");
    const [soap] = await db.select().from(batches).where(and(eq(batches.organizationId, O), eq(batches.status, "closed")));
    const d = (await prod.buildBmrDataset(db, owner, soap.id)).data;
    expect(d.labelsPrinted?.map((l) => l.status)).toEqual(["Printed", "Printed", "Printed", "Printed", "Printed"]);
    expect(d.labelsPrinted?.every((l) => l.by === "Rhea Mendoza")).toBe(true);
    expect(d.packaging.rows.find((r) => r.label === "Made and boxed")?.value).toBe("120 made = 118 in 5 boxes + 2 bars kept by QA as samples");
    // Findings 3 and 7: words and units, the planner, one role word.
    expect(d.batch.createdBy).toBe("Cora Villamor");
    expect(d.batch.statusLabel).toBe("Closed");
    expect(d.steps[0].conducted?.role).toBe("Machine operator");
    expect(d.outputYield.outputs.rows[0]).toMatchObject({ kind: "Finished product", qty: "120 pcs", location: "QA waiting area" });
    expect(d.outputYield.yieldRecord.rows.find((r) => r.label === "Difference")?.value).toMatch(/^−0\.35 g \(0\.00 %\)$/);
    expect(d.audit[0].event).toBe("Created → Waiting to start");
    expect(JSON.stringify(d)).not.toMatch(/\d\.\d{6}/);
  });

  it("finding 6: the soap in progress shows its locked packaging step with the planned boxes and the label preview", { timeout: 60_000 }, async () => {
    const { O, operator } = await ctxs();
    const prod = await import("@/modules/production");
    const [b] = await db.select().from(batches).where(and(eq(batches.organizationId, O), eq(batches.status, "in_process")));
    const box = await prod.batchBoxInfoFor(operator, b.id);
    expect(box.locked).toBe(true);
    expect(box.why).toBe("Finish step 4, 5 and 6 first; then you will pack 24 bars in a box and print one label per box.");
    expect(box.defaultPieces).toBe(118);
    expect(box.preview).not.toBeNull();
  });

  it("finding 7: the lotion is shown by volume (250 mL a bottle)", { timeout: 60_000 }, async () => {
    const { O, owner } = await ctxs();
    const md = await import("@/modules/masterdata");
    const { pieceSizeWords } = await import("@/lib/piece-size");
    const [lotion] = await db.select().from(products).where(and(eq(products.organizationId, O), eq(products.name, "Aloe Hand Lotion 250 mL")));
    expect(pieceSizeWords(await md.getProduct(owner, lotion.id))).toBe("250 mL a bottle");
    const list = await md.listProducts(owner);
    expect(list.filter((p) => !p.name.startsWith("Calm") && !p.name.startsWith("Isla")).map((p) => pieceSizeWords(p)).sort()).toEqual(["135 g a bar", "250 mL a bottle"]);
  });
});

describe("the demo can go on: order 4 gets its materials and is weighed", () => {
  it("Get materials, the start check and one weighing on the scale work at once (clean, calibrated)", { timeout: 120_000 }, async () => {
    const { registerAppHooks } = await import("@/modules/wiring");
    registerAppHooks();
    const { buildContextForUser } = await import("@/lib/auth/context");
    const prod = await import("@/modules/production");
    const O = (await demoOrg()).id;
    const [site] = await db.select().from(sites).where(eq(sites.organizationId, O));
    const ctx = async (email: string) => (await buildContextForUser((await db.select().from(users).where(eq(users.email, email)))[0].id, site.id))!;
    const operator = await ctx("operator.nfd@bryels-care.test");
    const checker = await ctx("checker.nfd@bryels-care.test");
    const [b] = await db.select().from(batches).where(and(eq(batches.organizationId, O), eq(batches.status, "planned")));
    await prod.confirmPicked(operator, { batchId: b.id, all: true, idempotencyKey: crypto.randomUUID() });
    const steps = [...(b.formulaSnapshot as { steps: { stepNo: number; stepKind: string; checklistItems?: { id: string }[] }[] }).steps].sort((x, y) => x.stepNo - y.stepNo);
    const clean = steps.find((x) => x.stepKind === "line_clearance")!;
    await prod.submitChecklist(operator, { batchId: b.id, stepNo: clean.stepNo, answers: (clean.checklistItems ?? []).map((i) => ({ itemId: i.id, answer: "yes" as const })) }, { checker });
    const v = await prod.getWeighView(operator, b.id);
    const card = v.cards[0];
    const lot = card.lots[0];
    await prod.recordDispense(operator, { batchId: b.id, batchMaterialId: card.batchMaterialId, lotRef: lot.lotId, locationRef: lot.locationId, lotPreselected: true, lotConfirm: lot.last4, qty: card.target, equipmentRef: "SC-01" }, { checker });
    expect((await prod.getWeighView(operator, b.id)).cards.find((c) => c.batchMaterialId === card.batchMaterialId)!.done).toBe(true);
  });
});

describe("ADR-139: both demo customers can sign in to the customer portal", () => {
  const ISLA = ["portal.islaspa@bryels-care.test", "portal.islaspa.viewer@bryels-care.test"];
  const LUNTIAN = ["portal.luntian@bryels-care.test", "portal.luntian.viewer@bryels-care.test"];

  it("each customer has an active portal at the plant, a buyer and a viewer; Isla Spa has one invitation waiting", async () => {
    const O = (await demoOrg()).id;
    const rows = await db
      .select({ customer: customers.name, mode: customerPortalTenants.catalogMode, tenant: customerPortalTenants.status, email: portalUsers.email, role: portalUsers.portalRole, status: portalUsers.status })
      .from(portalUsers)
      .innerJoin(customerPortalTenants, eq(customerPortalTenants.id, portalUsers.tenantId))
      .innerJoin(customers, eq(customers.id, customerPortalTenants.customerId))
      .where(eq(portalUsers.organizationId, O))
      .orderBy(asc(portalUsers.email));
    expect(rows.map((r) => [r.customer, r.email, r.role, r.status, r.tenant])).toEqual([
      ["Isla Spa Supplies", "portal.islaspa.new@bryels-care.test", "portal_buyer", "invited", "active"],
      ["Isla Spa Supplies", "portal.islaspa.viewer@bryels-care.test", "portal_viewer", "active", "active"],
      ["Isla Spa Supplies", "portal.islaspa@bryels-care.test", "portal_buyer", "active", "active"],
      ["Luntian Wellness Stores", "portal.luntian.viewer@bryels-care.test", "portal_viewer", "active", "active"],
      ["Luntian Wellness Stores", "portal.luntian@bryels-care.test", "portal_buyer", "active", "active"],
    ]);
    // Portal people never share an address with staff (A-W4E-02).
    const staff = (await db.select({ e: users.email }).from(users)).map((u) => u.e);
    expect(rows.some((r) => staff.includes(r.email))).toBe(false);
  });

  it("the sign-in pages list the four demo customer accounts (demo mode) and one click signs in", { timeout: 60_000 }, async () => {
    const prev = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "true";
    try {
      const { listPortalDemoAccounts, signInPortalAsDemo } = await import("@/modules/portal");
      const list = await listPortalDemoAccounts();
      expect(list?.map((a) => a.email).sort()).toEqual([...ISLA, ...LUNTIAN].sort());
      expect(list?.find((a) => a.email === ISLA[0])).toMatchObject({ displayName: "Marco Tan", customerName: "Isla Spa Supplies", roleName: "Buyer" });
      const r = await signInPortalAsDemo({ email: ISLA[0], ip: "10.139.0.1" });
      expect(r.kind).toBe("ok");
    } finally {
      process.env.DEMO_MODE = prev;
    }
  });

  it("the buyer sees the approved prices, the minimum, the own order only; the viewer cannot order", { timeout: 60_000 }, async () => {
    const { registerAppHooks } = await import("@/modules/wiring");
    registerAppHooks();
    const { signInPortal, buildPortalContext, portalCatalogue, listPortalOrders, placePortalOrder, portalDeliveryChoices } = await import("@/modules/portal");
    const ctxOf = async (email: string) => {
      const r = await signInPortal({ email, password: "demo1234", ip: "10.139.0.2" });
      if (r.kind !== "ok") throw new Error(`${email}: ${r.kind}`);
      return (await buildPortalContext(r.token))!;
    };
    const marco = await ctxOf(ISLA[0]);
    const cat = await portalCatalogue(marco);
    const lotion = cat.find((i) => i.name === "Aloe Hand Lotion 250 mL")!;
    expect(lotion.priceBreaks).toEqual([
      { minQty: "0", unitAmount: "185.00" },
      { minQty: "96", unitAmount: "175.00" },
    ]);
    expect(lotion.moq).toBe("24");
    expect(cat.find((i) => i.name === "Acapulco Soap 135 g")?.priceBreaks[0].unitAmount).toBe("72.00");
    const isla = await listPortalOrders(marco);
    expect(isla.map((o) => [o.status, o.totalAmount])).toEqual([["confirmed", "8880.00"]]);
    expect((await portalDeliveryChoices(marco)).fallbackText).toBe("88 Osmeña Blvd., Cebu City");
    const bea = await ctxOf(LUNTIAN[0]);
    expect((await listPortalOrders(bea)).map((o) => o.status)).toEqual(["allocated"]);
    // ADR-144: Luntian (every priced product) gets the Calm lotion from the general list, never the Isla Spa-only oil.
    const beaCat = await portalCatalogue(bea);
    expect(beaCat.map((i) => [i.name, i.priceBreaks[0].unitAmount]).sort()).toEqual([
      ["Acapulco Soap 135 g", "70.00"],
      ["Aloe Hand Lotion 250 mL", "190.00"],
      ["Calm Hand Lotion 250 mL (your scent)", "199.00"],
    ]);
    const calm = beaCat.find((i) => i.name.startsWith("Calm"))!;
    expect(calm.choiceGroups.map((g) => [g.name, g.required, g.values.map((v) => `${v.label}${v.extraAmount !== "0.00" ? ` +${v.extraAmount}` : ""}`)])).toEqual([
      ["Scent", true, ["Lavender", "Unscented", "Calamansi +5.00"]],
      ["Text on the label", false, []],
    ]);
    expect(cat.map((i) => i.name)).toContain("Isla Spa Massage Oil 100 mL");
    const tess = await ctxOf(LUNTIAN[1]);
    expect((await listPortalOrders(tess)).length).toBe(1);
    const soap = (await portalCatalogue(tess))[0].productId;
    await expect(placePortalOrder(tess, { lines: [{ productId: soap, qty: "24" }], requestedDeliveryOn: "2099-01-01" })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("ADR-145: two new product requests at different steps", () => {
  it("Isla Spa's lavender bar waits for a sample (Cora's Needs me), Luntian's hand cream is new (Mara's); the customers see their own", { timeout: 60_000 }, async () => {
    const { registerAppHooks } = await import("@/modules/wiring");
    registerAppHooks();
    const { productRequests } = await import("@/db/schema");
    const { refreshActionItems, listMyApprovals } = await import("@/modules/action-centre");
    const { buildContextForUser } = await import("@/lib/auth/context");
    const { signInPortal, buildPortalContext, listPortalProductRequests, getPortalProductRequest } = await import("@/modules/portal");
    const O = (await demoOrg()).id;
    const rows = await db.select({ n: productRequests.requestNumber, status: productRequests.status, title: productRequests.title, customer: customers.name }).from(productRequests).innerJoin(customers, eq(customers.id, productRequests.customerId)).where(eq(productRequests.organizationId, O)).orderBy(asc(productRequests.requestNumber));
    expect(rows.map((r) => [r.customer, r.title, r.status])).toEqual([
      ["Isla Spa Supplies", "Lavender bath bar", "sample_being_made"],
      ["Luntian Wellness Stores", "Calamansi hand cream", "new"],
    ]);
    await refreshActionItems(O);
    const userId = async (email: string) => (await db.select().from(users).where(and(eq(users.organizationId, O), eq(users.email, email))))[0].id;
    const mara = (await buildContextForUser(await userId("sales@bryels-care.test")))!;
    const cora = (await buildContextForUser(await userId("planner.nfd@bryels-care.test")))!;
    expect((await listMyApprovals(mara)).filter((a) => a.kind === "approval.product_request").map((a) => a.displayTitle)).toEqual(["Luntian Wellness Stores asks for a new product: Calamansi hand cream"]);
    expect((await listMyApprovals(cora)).filter((a) => a.kind === "approval.product_sample").length).toBe(1);
    const r = await signInPortal({ email: "portal.islaspa@bryels-care.test", password: "demo1234", ip: "10.145.0.1" });
    const marco = (await buildPortalContext(r.kind === "ok" ? r.token : null))!;
    const mine = await listPortalProductRequests(marco);
    expect(mine.map((x) => x.title)).toEqual(["Lavender bath bar"]);
    const v = await getPortalProductRequest(marco, mine[0].id);
    expect(v.statusLabel).toBe("We are making a sample");
    expect(v.offer?.unitPrice).toBe("41.5000");
    expect(v.messages.map((m) => m.from)).toEqual(["Bryel's Care", "You", "You"]);
  });
});

describe("start-up: version change wipes and reloads once", () => {
  it("auto does nothing when the version is current", { timeout: 120_000 }, async () => {
    const before = (await demoOrg()).id;
    const r = runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true" });
    expect(r.code).toBe(0);
    expect(r.out).toContain("already loaded");
    expect((await demoOrg()).id).toBe(before);
  });

  it("an older stored version is wiped and reloaded, and the next start does nothing", { timeout: 300_000 }, async () => {
    const before = (await demoOrg()).id;
    await db.update(auditEvents).set({ after: { fictional: true, profile: "lite", seedVersion: "2026-01-01.1" } }).where(eq(auditEvents.action, "platform.demo.seeded"));
    const r = runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true" });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("New demo data version (2026-01-01.1");
    const mid = (await demoOrg()).id;
    expect(mid).not.toBe(before);
    expect(await db.select().from(products).where(eq(products.organizationId, mid))).toHaveLength(4);
    const again = runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true" });
    expect(again.out).toContain("already loaded");
    expect((await demoOrg()).id).toBe(mid);
  });

  it("the old full demo (a marker without a version) is replaced by the lite demo", { timeout: 300_000 }, async () => {
    await db.update(auditEvents).set({ after: { fictional: true } }).where(eq(auditEvents.action, "platform.demo.seeded"));
    const r = runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true" });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("holds the full demo data");
    expect((await marker()).after).toMatchObject({ profile: "lite", seedVersion: DEMO_SEED_VERSION });
  });
});

describe("guards: nothing is wiped", () => {
  it("demo mode off or APP_ENV=production: auto does nothing, reset and the seed refuse", { timeout: 120_000 }, async () => {
    const before = (await demoOrg()).id;
    await db.update(auditEvents).set({ after: { fictional: true, profile: "lite", seedVersion: "old" } }).where(eq(auditEvents.action, "platform.demo.seeded"));
    expect(runScript("src/db/demo.ts", ["auto"], {})).toEqual({ code: 0, out: "" });
    expect(runScript("src/db/demo.ts", ["auto"], { DEMO_MODE: "true", APP_ENV: "production" })).toEqual({ code: 0, out: "" });
    expect(runScript("src/db/demo.ts", ["reset"], { DEMO_MODE: "true", APP_ENV: "production" }).code).toBe(2);
    expect(runScript("src/db/seed-demo.ts", [], { DEMO_MODE: "true", APP_ENV: "production" }).code).toBe(1);
    expect((await demoOrg()).id).toBe(before);
  });

  describe("a real account exists", () => {
    const REAL = "maria.santos@bryelscare.ph";
    beforeAll(async () => {
      await db.insert(users).values({ organizationId: (await demoOrg()).id, email: REAL, displayName: "Maria Santos", passwordHash: "!", status: "invited" });
    });
    afterAll(async () => {
      await db.delete(users).where(eq(users.email, REAL));
    });
    it("auto (even with an old version) and reset refuse with exit 2; the data is unchanged", { timeout: 120_000 }, async () => {
      const before = (await demoOrg()).id;
      for (const mode of ["auto", "reset"]) {
        const r = runScript("src/db/demo.ts", [mode], { DEMO_MODE: "true" });
        expect(r.code, mode).toBe(2);
        expect(r.out).toContain("not a demo address");
      }
      expect(runScript("src/db/seed-demo.ts", [], { DEMO_MODE: "true" }).code).toBe(2);
      expect((await demoOrg()).id).toBe(before);
      expect((await db.select().from(users).where(eq(users.email, REAL))).length).toBe(1);
    });
  });
});
