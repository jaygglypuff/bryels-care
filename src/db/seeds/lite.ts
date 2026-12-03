/**
 * The lite demo profile (src/db/seed-demo.ts; docs/demo-script.md). Fictional data only.
 *
 * Part A — setup the company needs before anyone works (written directly, like the other seeds): the
 * organization, ONE site (North Fields Plant, NFD) with its warehouse and shelves, the role templates,
 * the demo accounts (password demo1234), units and reason codes, the approved print layouts (labels incl.
 * product and carton kinds with "Made", BMR, sheets, pick list, delivery receipt, PO), a label printer,
 * the approval rules, the scale / mixer / filler, three suppliers with their approved-supplier list, two
 * customers and a finished-product check plan per product (placeholder values for QA to confirm).
 *
 * Part B — everything else goes through the real services, the same commands the screens run (same
 * rules, numbers, stock postings and audit): the materials and the two products with their recipe and
 * steps (the recipe wizard, by pieces, packaging per piece, approved by QA and the site manager), the
 * opening stock (received, released by QA, put on shelves), two purchase orders, four production
 * orders at different steps and two customer orders. The storyline:
 *
 *   | What                               | Where it stops                                         |
 *   |------------------------------------|--------------------------------------------------------|
 *   | Purchase order to Manila Print     | sent to the supplier                                   |
 *   | Purchase order to Laguna Oleo      | delivered; coconut oil released → waiting to put away; |
 *   |                                    | glycerin waiting for the QA check                      |
 *   | Acapulco Soap order 1              | made, QA passed, 5 boxes on the finished goods bay     |
 *   | Aloe Hand Lotion order 1           | made, waiting for the QA check in the hold area        |
 *   | Acapulco Soap order 2              | batch in progress: weighed, heated and mixed           |
 *   |                                    | (next step: Pour into moulds)                          |
 *   | Aloe Hand Lotion order 2           | approved, ready for "Get materials"                    |
 *   | Customer order Luntian (soap)      | stock set aside: ready to get from the shelf           |
 *   | Customer order Isla Spa (lotion)   | confirmed; both lotion orders are made for it, so it   |
 *   |                                    | is covered by stock coming (not "short")               |
 *
 * The only shortcut: soap must cure (2 days, a demo value). For the finished soap batch the cure step's
 * start and "ready at" times are moved two days back after it was started through the service, as if the
 * batch had been made two days ago; nothing else is written around the services.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { hash } from "@node-rs/argon2";
import Decimal from "decimal.js";
import { db } from "../client";
import * as s from "../schema";
import { DEMO_PASSWORD, DEMO_SEED_VERSION } from "../../lib/demo";
import { ROLE_BUNDLES } from "../../lib/permissions";
import { buildContextForUser, type AuthContext } from "../../lib/auth/context";
import { definitionChecksum } from "../../modules/documents/checksum";
import { dispensingSheetRendererV1 } from "../../modules/documents/renderers/dispensing-sheet-v1";
import { travelerRendererV1 } from "../../modules/documents/renderers/traveler-v1";
import { purchaseOrderRendererV1 } from "../../modules/documents/renderers/purchase-order-v1";
import { checkDefinition, renderersForKind } from "../../modules/documents/renderers/registry";
import { DEFAULT_APPROVAL_RULES } from "../../modules/governance/default-rules";
import { installReferenceData } from "../../modules/masterdata/org-reference";
import { seedW1e } from "./w1e";
import { seedW2d } from "./w2d";
import { seedW3e } from "./w3e";

type Db = Parameters<typeof seedW1e>[0];

export const LITE_ORG_NAME = "Bryel's Care Corporation (demo)";
export const LITE_SOAP = "Acapulco Soap 135 g";
export const LITE_LOTION = "Aloe Hand Lotion 250 mL";

const DAY = 86_400_000;
const manilaDay = (offset = 0) => new Date(Date.now() + offset * DAY).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const key = () => randomUUID();

/** [email, name, role, organization-wide] — the same addresses as the full demo, so sign-in habits keep working. */
/** ADR-147: fictional company block and QA form codes printed on the demo's documents. */
export const LITE_PRINT_SETTINGS: [string, unknown][] = [
  ["documents.company.name", "Bryel's Care Corporation (demo)"],
  ["documents.company.address", "Lot 7 Sampaguita Road, North Fields Industrial Park, Calamba, Laguna 4027 (fictional)"],
  ["documents.company.tin", "000-000-000-00000 (demo)"],
  ["documents.company.contact", "+63 49 555 0100 · orders@bryels-care.test"],
  [
    "documents.print.form_controls",
    {
      bmr: { code: "BC-PRD-F-001", version: "02", effective: "2026-11-06" },
      bmr_paper_page: { code: "BC-PRD-F-002", version: "01", effective: "2026-11-13" },
      dispensing_sheet: { code: "BC-PRD-F-003", version: "01", effective: "2026-11-01" },
      traveler: { code: "BC-PRD-F-004", version: "01", effective: "2026-11-01" },
      boxing_note: { code: "BC-WH-F-001", version: "01", effective: "2026-11-01" },
      count_sheet: { code: "BC-WH-F-002", version: "01", effective: "2026-11-01" },
    },
  ],
];

export const LITE_PEOPLE: [string, string, keyof typeof ROLE_BUNDLES, boolean][] = [
  ["owner@bryels-care.test", "Ana Villanueva", "owner_director", true],
  ["admin@bryels-care.test", "Paolo Reyes", "system_admin", true],
  ["manager.nfd@bryels-care.test", "Dino Reyes", "site_manager", false],
  ["planner.nfd@bryels-care.test", "Cora Villamor", "production_planner", false],
  ["operator.nfd@bryels-care.test", "Rhea Mendoza", "production_operator", false],
  ["checker.nfd@bryels-care.test", "Jun Dela Cruz", "production_operator", false],
  ["warehouse.nfd@bryels-care.test", "Lito Pascual", "warehouse_operator", false],
  ["qa.nfd@bryels-care.test", "Nina Quiambao", "qa_qc", false],
  ["qa.lead@bryels-care.test", "Teresa Ocampo", "qa_qc", false],
  ["procurement@bryels-care.test", "Joy Navarro", "procurement", false],
  ["sales@bryels-care.test", "Mara Santos", "sales_cs", false],
  ["finance@bryels-care.test", "Rosa Lim", "finance", false],
  ["floor.nfd@bryels-care.test", "Floor TV North Fields", "floor_display", false],
];

/** Shelves and areas of the one warehouse: [code, plain name, kind, section, special role]. */
const PLACES: [string, string, string, string | null, string | null][] = [
  ["RCV", "Receiving dock", "receiving", null, "receiving"],
  ["QUA-01", "QA waiting area", "quarantine", "qa_hold", "quarantine"],
  ["HLD-01", "Stopped-by-QA cage", "hold", "qa_hold", "hold"],
  ["REJ", "Rejected goods cage", "rejected", "qa_hold", "rejected"],
  ["RM-01", "Oils rack", "storage", "raw_materials", null],
  ["RM-02", "Extracts and liquids shelf", "storage", "raw_materials", null],
  ["PKG-01", "Packaging shelf", "storage", "packaging", null],
  ["PRD-01", "Making room", "production", "production", null],
  ["FG-01", "Finished goods bay", "storage", "finished_goods", null],
  // ADR-138: boxes kept for online shop orders and samples; "Take a few out" takes from here first.
  ["SHOP-01", "Online shop shelf", "storage", "finished_goods", null],
  ["SHP", "Sending-out bay", "shipping", null, null],
];

type Ctxs = Record<"owner" | "manager" | "planner" | "operator" | "checker" | "warehouse" | "qa" | "qaLead" | "procurement" | "sales", AuthContext>;

export async function seedLiteDemo(): Promise<string[]> {
  const notes: string[] = [];
  const { registerAppHooks } = await import("../../modules/wiring");
  registerAppHooks();
  const A = await setup(db as unknown as Db);
  notes.push(`setup: 1 site, ${LITE_PEOPLE.length} accounts, ${PLACES.length} places`);
  const c = A.ctx;

  /* ---------------------------------------------------------------- materials, products, recipes */
  const md = await import("../../modules/masterdata");
  // The same createMaterial command as the wizard's "Add a new ingredient / packaging item", with one demo
  // difference: no certificate (CoA) file is attached in the demo, so "needs a certificate" is off (assumption
  // A-DEMO-LITE-02; QA turns it on per material under More details).
  const mat = async (name: string, inciName: string | null, kind: "raw_material" | "packaging") =>
    (await md.createMaterialMaster(c.planner, { code: null, name, inciName, materialKind: kind, baseUom: kind === "packaging" ? "pcs" : "g", status: "active", requiresCoa: false })).id;
  const ing = (name: string, inciName: string) => mat(name, inciName, "raw_material");
  const pkg = (name: string) => mat(name, null, "packaging");
  const M = {
    coconut: await ing("Coconut Oil", "Cocos Nucifera (Coconut) Oil"),
    palm: await ing("Palm Oil", "Elaeis Guineensis (Palm) Oil"),
    lye: await ing("Lye Solution 33%", "Sodium Hydroxide (aqueous)"),
    extract: await ing("Acapulco Leaf Extract", "Cassia Alata Leaf Extract"),
    green: await ing("Green Soap Colour", "Chromium Oxide Greens"),
    water: await ing("Purified Water", "Aqua"),
    aloe: await ing("Aloe Vera Juice", "Aloe Barbadensis Leaf Juice"),
    glycerin: await ing("Glycerin", "Glycerin"),
    cetearyl: await ing("Cetearyl Alcohol", "Cetearyl Alcohol"),
    // ADR-137: a scent bought in sachets (counted) and a pH adjuster added until the pH is right (as needed).
    fragrance: await ing("Aloe Fragrance (25 g sachet)", "Parfum"),
    citric: await ing("Citric Acid Solution 10%", "Citric Acid (aqueous)"),
    wrapper: await pkg("Soap Wrapper 135 g"),
    bottle: await pkg("Lotion Bottle 250 mL"),
    cap: await pkg("Pump Cap"),
    box: await pkg("Shipping Box (holds 24)"),
  };
  const soap = await md.createRecipeProduct(c.planner, { name: LITE_SOAP, sizeG: "135", family: "Soap", unitsPerBox: "24", shelfLifeMonths: "24" });
  const lotion = await md.createRecipeProduct(c.planner, { name: LITE_LOTION, sizeG: "255", family: "Lotion", unitsPerBox: "24", shelfLifeMonths: "18" });
  // ADR-104 §2: the soap gets one label per box (default), the lotion one label on each bottle.
  await md.updateProduct(c.owner, lotion.id, { code: null, name: LITE_LOTION, family: "Lotion", unitNetMassG: "255", unitsPerBox: 24, shelfLifeDays: null, shelfLifeMonths: 18, storageConditions: "Store below 30 °C, away from sunlight", labelling: "per_piece" });
  await md.updateProduct(c.owner, soap.id, { code: null, name: LITE_SOAP, family: "Soap", unitNetMassG: "135", unitsPerBox: 24, shelfLifeDays: null, shelfLifeMonths: 24, storageConditions: "Store in a cool, dry place", labelling: "per_box" });
  await addCheckPlans(A, soap.id, lotion.id);
  // A liquid is sold by volume: the lotion's sellable item says 250 mL (the 255 g stays the product's net mass,
  // used to turn the batch mass into bottles). Through the same SKU command as Master data › Products.
  {
    const [sku] = await db.select().from(s.skus).where(eq(s.skus.productId, lotion.id));
    const [ml] = await db.select().from(s.uoms).where(and(eq(s.uoms.organizationId, A.orgId), eq(s.uoms.code, "mL")));
    await md.updateSku(c.planner, sku.id, {
      productId: sku.productId, code: sku.code, name: sku.name, variantLabel: sku.variantLabel, packFormat: "Bottle", netContentQty: "250", netContentUomId: ml.id,
      uomBaseId: sku.uomBaseId, unitsPerBox: sku.unitsPerBox, boxesPerPallet: sku.boxesPerPallet, gtin: sku.gtin, shelfLifeDays: sku.shelfLifeDays, retestDays: sku.retestDays,
      storageConditions: sku.storageConditions, allocationRule: sku.allocationRule as "fefo" | "fifo",
    });
  }

  const line = (materialId: string, pct: string) => ({ materialId, amount: pct, src: "pct" as const, diffKind: "pct" as const, diff: "1", needsCheck: true, phaseCode: null, scaling: "proportional" as const, isCritical: true });
  const perPiece = (materialId: string) => ({ materialId, perPiece: "1", from: null, keep: md.packagingKeep() });
  const boxes = (materialId: string, qty: string, pieces: string) => ({ materialId, perPiece: "", from: { qty, pieces }, keep: md.packagingKeep() });
  const step = (block: Parameters<typeof md.newStep>[0], over: Record<string, unknown> = {}) => ({ ...md.newStep(block), ...over });
  const clean = () =>
    step("clean", {
      name: "Check the area is clean",
      checklist: [
        { text: "Nothing from the last batch is left (materials, labels, papers)", requiresPhoto: false, isBlocking: true },
        { text: "Tables, pots and tools are clean", requiresPhoto: false, isBlocking: true },
      ],
    });
  const temp = (name: string, min: string, max: string) => [{ name, kind: "number" as const, unit: "°C", min, max, target: "", code: "", required: true }];
  const soapSteps = [
    clean(),
    step("weigh", { name: "Weigh the ingredients", instruction: "Weigh each ingredient. One person weighs, a second person checks." }),
    step("heat", { name: "Heat and mix", instruction: "Warm the oils, then mix in the lye solution slowly until it thickens. Add the extract and the colour.", readings: temp("Oil temperature", "40", "60") }),
    step("pour", { name: "Pour into moulds", instruction: "Pour the mix into the moulds." }),
    step("wait", { name: "Cure", instruction: "Leave the moulds alone until the soap is hard (demo value: 2 days; QA sets the real time).", waitAmount: "2", waitUnit: "days" }),
    step("cut", { name: "Cut", instruction: "Cut the block into 135 g bars." }),
    step("wrap", { name: "Wrap and pack", instruction: "Wrap each bar and pack 24 bars in a box. Stick one label on each box." }),
    step("move", { name: "Move to the hold area", instruction: "Put the boxes in the QA waiting area until QA says OK." }),
  ];
  const lotionSteps = [
    clean(),
    step("weigh", { name: "Weigh", instruction: "Weigh each ingredient. One person weighs, a second person checks." }),
    step("heat", { name: "Heat and mix", instruction: "Heat the water and the oil part, then mix them until smooth.", readings: temp("Mix temperature", "65", "75") }),
    step("cool", { name: "Cool", instruction: "Let it cool, then stir in the aloe.", readings: temp("Temperature after cooling", "25", "40") }),
    // ADR-137: a custom step built field by field (choose from a list, yes/no), signed by QA.
    step("custom", {
      name: "Check colour and smell",
      instruction: "Take a spoonful. Compare the colour with the colour card and smell it.",
      needsCheck: true,
      qaSigns: true,
      readings: [
        { name: "Colour", kind: "choice", options: ["White", "Off-white", "Yellowish"], unit: "", min: "", max: "", target: "", code: "", required: true },
        { name: "Smells right?", kind: "yesno", unit: "", min: "", max: "", target: "", code: "", required: true },
      ],
    }),
    // A plain making step, not the "Fill bottles" block: the bottles, caps and boxes are recorded once, on
    // "Label and pack" (a routing with both a filling and a packaging step blocks the second one when every
    // taken item was recorded on the first; reported in the hand-off as a product gap).
    step("other", { name: "Fill bottles", instruction: "Fill each bottle and close it with a pump cap." }),
    step("wrap", { name: "Label and pack", instruction: "Stick a label on each bottle and pack 24 bottles in a box." }),
    step("move", { name: "Move to the hold area", instruction: "Put the boxes in the QA waiting area until QA says OK." }),
  ];
  const recipe = async (productId: string, pieces: string, expectedPct: string, lines: unknown[], packaging: unknown[], steps: unknown[], view: "pct" | "g" = "pct") => {
    const r = await md.saveRecipe(c.planner, {
      productId,
      formulaId: null,
      routingId: null,
      batchBy: "pcs",
      pieces,
      pieceG: "",
      packaging,
      batchKg: "",
      expectedPct,
      view,
      lines,
      steps,
      changeSummary: "",
      useFrom: "",
      formulaNotes: "Demo recipe with fictional amounts. Verify with authorized personnel before production use.",
      routingNotes: "",
      submit: true,
      activateProduct: false,
    });
    // Two approvals: QA, then the site manager (the default approval rules).
    for (const who of [c.qa, c.manager]) {
      await md.decideFormulaRevision(who, { id: r.formula.revisionId, decision: "approved" });
      await md.decideRoutingRevision(who, { id: r.routing!.revisionId, decision: "approved" });
    }
    return r;
  };
  await recipe(soap.id, "120", "95", [line(M.coconut, "21.2"), line(M.palm, "49.4"), line(M.lye, "28.2"), line(M.extract, "1.0"), line(M.green, "0.2")], [perPiece(M.wrapper), boxes(M.box, "5", "120")], soapSteps);
  // ADR-137: the lotion shows the other ways of adding (typed in grams, so the counted and measured lines need not be a
  // round percent). Pack size and density are fictional demo values for QA to replace (A-ADDM-02).
  const sachet = await md.addMaterialUnit(c.planner, { materialId: M.fragrance, kind: "pack", name: "sachet", qtyPerUnit: "25", note: "Demo value: one sachet holds 25 g (supplier label)" });
  const glyMl = await md.addMaterialUnit(c.planner, { materialId: M.glycerin, kind: "volume", qtyPerUnit: "1.26", note: "Demo value: grams in 1 mL (supplier data sheet; QA to confirm)" });
  const g = (materialId: string, grams: string, extra: Record<string, unknown> = {}) => ({ materialId, amount: grams, src: "g" as const, diffKind: "pct" as const, diff: "1", needsCheck: true, phaseCode: null, scaling: "proportional" as const, isCritical: true, ...extra });
  await recipe(
    lotion.id,
    "96",
    "97",
    [
      g(M.water, "17821.26"),
      g(M.aloe, "3785.7"),
      // 1,200 mL of glycerin at 1.26 g/mL = 1,512 g, measured in a jug.
      g(M.glycerin, "", { method: "volume", methodQty: "1200", unitId: glyMl.unitId, diffKind: "units", diff: "10" }),
      g(M.cetearyl, "2019.04"),
      // 4 sachets of scent, counted; a bigger batch rounds up to whole sachets.
      g(M.fragrance, "", { method: "count", methodQty: "4", unitId: sachet.unitId, diffKind: "units", diff: "0", scaling: "proportional_round", rounding: "up", note: "Cut the sachet open fully and squeeze it empty." }),
      // pH adjuster: about 20 g, at most 40 g, until the pH is 5.0–5.5 (demo range; QA sets the real one).
      g(M.citric, "20", { method: "as_needed", recordBy: "weigh", readingName: "pH", readingUnit: "", readingMin: "5.0", readingMax: "5.5", maxAmount: "40", diffKind: "pct", diff: "" }),
    ],
    [perPiece(M.bottle), perPiece(M.cap), boxes(M.box, "4", "96")],
    lotionSteps,
    "g",
  );
  notes.push("2 products, 2 recipes, 2 routings approved through the recipe wizard (the lotion counts sachets, measures mL, adds acid until the pH is right and has a QA-signed custom step)");

  /* ---------------------------------------------------------------- suppliers' approved list */
  await approvedSupplierList(A, M);

  /* ---------------------------------------------------------------- opening stock */
  const inv = await import("../../modules/inventory");
  const receiving = await import("../../modules/inventory/receiving");
  const quality = await import("../../modules/quality");
  const lotOfLine = async (receiptId: string, supplierLot: string) => {
    const [l] = await db.select({ lot: s.inventoryLots }).from(s.goodsReceiptLines).innerJoin(s.inventoryLots, eq(s.inventoryLots.id, s.goodsReceiptLines.lotId)).where(and(eq(s.goodsReceiptLines.goodsReceiptId, receiptId), eq(s.inventoryLots.supplierLotNumber, supplierLot)));
    return l.lot;
  };
  type Opening = { m: string; qty: string; uom: string; sLot: string; exp: number; shelf: string };
  const opening = async (supplier: string, doc: string, lines: Opening[]) => {
    const r = await receiving.receiveAndPost(c.warehouse, {
      idempotencyKey: key(),
      supplierId: A.suppliers[supplier],
      supplierDocumentNumber: doc,
      unplannedReasonCode: "opening_balance",
      notes: "Opening stock of the demo (fictional).",
      lines: lines.map((l) => ({ materialId: l.m, qty: l.qty, uom: l.uom, supplierLotNumber: l.sLot, expiresOn: manilaDay(l.exp), locationId: A.places["QUA-01"], storageConditionsConfirmed: true })),
    });
    for (const l of lines) {
      const lot = await lotOfLine(r.receiptId, l.sLot);
      await quality.decideLot(c.qa, { lotId: lot.id, decision: "release", reason: "Certificate checked; looks and smells right (demo)." });
      await inv.putAwayLot(c.warehouse, { lotRef: lot.lotNumber, locationRef: l.shelf, idempotencyKey: key() });
    }
  };
  await opening("Laguna Oleo Supply", "LOS-DR-1001", [
    { m: M.coconut, qty: "25", uom: "kg", sLot: "LOS-24871", exp: 600, shelf: "RM-01" },
    // Near expiry: the palm oil to use first.
    { m: M.palm, qty: "20", uom: "kg", sLot: "LOS-24872", exp: 20, shelf: "RM-01" },
    { m: M.palm, qty: "50", uom: "kg", sLot: "LOS-25110", exp: 480, shelf: "RM-01" },
    { m: M.lye, qty: "30", uom: "kg", sLot: "LOS-LYE-311", exp: 120, shelf: "RM-02" },
    { m: M.glycerin, qty: "10", uom: "kg", sLot: "LOS-GLY-077", exp: 700, shelf: "RM-02" },
    { m: M.cetearyl, qty: "10", uom: "kg", sLot: "LOS-CA-090", exp: 700, shelf: "RM-02" },
  ]);
  await opening("Laguna Botanicals", "LB-DR-2001", [
    { m: M.extract, qty: "2", uom: "kg", sLot: "LB-7712", exp: 300, shelf: "RM-02" },
    { m: M.green, qty: "0.5", uom: "kg", sLot: "LB-GRN-311", exp: 360, shelf: "RM-02" },
    { m: M.aloe, qty: "20", uom: "kg", sLot: "LB-ALO-2210", exp: 200, shelf: "RM-02" },
    { m: M.water, qty: "100", uom: "kg", sLot: "LB-PW-1015", exp: 90, shelf: "RM-02" },
    { m: M.fragrance, qty: "2", uom: "kg", sLot: "LB-FR-0412", exp: 365, shelf: "RM-02" },
    { m: M.citric, qty: "1", uom: "kg", sLot: "LB-CIT-0077", exp: 365, shelf: "RM-02" },
  ]);
  await opening("Manila Print & Pack", "MPP-DR-3001", [
    { m: M.wrapper, qty: "1000", uom: "pcs", sLot: "MPP-889", exp: 1800, shelf: "PKG-01" },
    { m: M.bottle, qty: "400", uom: "pcs", sLot: "MPP-B250-12", exp: 1800, shelf: "PKG-01" },
    { m: M.cap, qty: "400", uom: "pcs", sLot: "MPP-CAP-12", exp: 1800, shelf: "PKG-01" },
    { m: M.box, qty: "60", uom: "pcs", sLot: "MPP-BOX-24", exp: 1800, shelf: "PKG-01" },
  ]);
  // The "ready — put it on a shelf" messages of the opening stock are done (it is on the shelves): each person
  // marks them read, as they would after doing the job, so Home and Messages show only today's storyline.
  const { listMyNotifications, markNotificationRead } = await import("../../modules/platform/notifications");
  for (const who of Object.values(c)) {
    for (const n of await listMyNotifications(who)) if (n.kind === "inventory.lot.ready_to_put_away") await markNotificationRead(who, n.id);
  }
  notes.push("opening stock received, released and put on the shelves");

  /* ---------------------------------------------------------------- customer orders */
  // Taken before production so the planner makes the lotion orders FOR the Isla Spa order (work_orders.sales_order_id,
  // live check 2026-11-06 finding 1); the soap is set aside after QA released it (end of the storyline).
  const sales = await import("../../modules/sales");
  const order = async (customer: string, productId: string, qty: string, price: string, inDays: number, po: string) => {
    const o = await sales.createOrder(c.sales, { customerId: A.customers[customer], customerPoNumber: po, requestedDeliveryOn: manilaDay(inDays), lines: [{ productId, qtyUnits: qty, unitPrice: price }], idempotencyKey: key() });
    await sales.submitOrder(c.sales, o.id, { idempotencyKey: key() });
    return o.id;
  };
  const soapOrder = await order("Luntian Wellness Stores", soap.id, "48", "70.00", 3, "LWS-PO-4502");
  const lotionOrder = await order("Isla Spa Supplies", lotion.id, "48", "185.00", 7, "ISS-2240");

  /* ---------------------------------------------------------------- production */
  const prod = await import("../../modules/production");
  // Cora (the planner) makes every production order, Dino (the site manager) approves it (the demo story).
  const newOrder = async (productId: string, salesOrderId: string | null = null) => {
    const r = await prod.createProductionOrder(c.planner, { productId, plannedStart: manilaDay(0), salesOrderId, idempotencyKey: key() });
    const a = await prod.approveProductionOrder(c.manager, r.workOrderId, { idempotencyKey: key() });
    return { workOrderId: r.workOrderId, batchId: a.batches[0].batchId };
  };
  const snapshot = async (batchId: string) => {
    const [b] = await db.select().from(s.batches).where(eq(s.batches.id, batchId));
    return [...(b.formulaSnapshot as { steps: { stepNo: number; stepKind: string; name: string; qaSigns?: boolean; checklistItems?: { id: string }[]; parameters?: { id: string; isRequired: boolean; valueKind?: string; options?: string[]; minValue?: string | null; maxValue?: string | null }[] }[] }).steps].sort((x, y) => x.stepNo - y.stepNo);
  };
  const readingsFor = (st: Awaited<ReturnType<typeof snapshot>>[number]) =>
    (st.parameters ?? [])
      .filter((p) => p.isRequired)
      .map((p) => ({ parameterId: p.id, value: p.valueKind === "boolean" ? "yes" : p.valueKind === "choice" ? (p.options?.[0] ?? "") : p.valueKind === "text" ? "OK" : p.minValue && p.maxValue ? new Decimal(p.minValue).plus(p.maxValue).div(2).toString() : (p.minValue ?? "1") }));

  /** The cleaning record of each piece of equipment since its last use (the W13 rule), as the operator does on the Equipment screen. */
  const cleanAll = async () => {
    for (const e of await db.select().from(s.equipment).where(eq(s.equipment.organizationId, A.orgId))) {
      if (e.cleaningStatus !== "clean") await md.recordServiceRecord(c.operator, { equipmentId: e.id, serviceKind: "cleaning", result: "completed" });
    }
  };
  /** Runs the batch from "Get materials" up to (not including) the first step whose name is `stopBefore`. */
  const work = async (batchId: string, opts: { stopBefore?: string; boxPieces?: number } = {}) => {
    await prod.confirmPicked(c.operator, { batchId, all: true, idempotencyKey: key() });
    await cleanAll();
    for (const st of await snapshot(batchId)) {
      if (opts.stopBefore && st.name === opts.stopBefore) return;
      if (st.stepKind === "line_clearance") {
        await prod.submitChecklist(c.operator, { batchId, stepNo: st.stepNo, answers: (st.checklistItems ?? []).map((i) => ({ itemId: i.id, answer: "yes" as const })) }, { checker: c.checker });
      } else if (st.stepKind === "dispensing") {
        const v = await prod.getWeighView(c.operator, batchId);
        for (const card of v.cards) {
          if (card.done) continue;
          const lot = card.lots[0];
          // ADR-137: count / measure in units, a whole container, or as needed with the reading reached.
          const how = card.method;
          const amount = how.addMethod === "whole_container" ? { wholeContainer: true } : how.entersUnits && how.targetUnits ? { units: how.targetUnits } : { qty: card.target };
          await prod.recordDispense(
            c.operator,
            { batchId, batchMaterialId: card.batchMaterialId, lotRef: lot.lotId, locationRef: lot.locationId, lotPreselected: true, lotConfirm: lot.last4, ...amount, ...(how.addMethod === "as_needed" ? { reading: "5.2" } : {}), equipmentRef: how.needsScale ? "SC-01" : null },
            { checker: c.checker },
          );
        }
        await prod.completeStep(c.operator, { batchId, stepNo: st.stepNo }, { checker: c.checker });
      } else if (st.stepKind === "transfer") {
        return;
      } else {
        if (st.stepKind === "curing") {
          // The demo shortcut (see the header): the cure was started by the service when the pour was done;
          // move its start and "ready at" two days back so the batch can go on today.
          const back = new Date(Date.now() - 2 * DAY - 60_000);
          await db
            .update(s.processStepRecords)
            .set({ startedAt: back, earliestCompletionAt: new Date(Date.now() - 60_000) })
            .where(and(eq(s.processStepRecords.batchId, batchId), eq(s.processStepRecords.stepNo, st.stepNo)));
        }
        if (st.stepKind === "packaging" && opts.boxPieces) {
          await prod.planBatchBoxes(c.operator, { batchId, pieces: opts.boxPieces, idempotencyKey: key() });
          // The operator prints the box labels at the packing table (the same "Mark printed" as the screen).
          const jobs = await db.select({ id: s.labelJobs.id }).from(s.labelJobs).where(and(eq(s.labelJobs.entityType, "batch_box"), eq(s.labelJobs.status, "ready"), sql`${s.labelJobs.entityId} in (select id from batch_boxes where batch_id = ${batchId})`));
          const { markLabelJobPrinted } = await import("../../modules/documents");
          for (const j of jobs) await markLabelJobPrinted(c.operator, j.id);
        }
        // ADR-137: a step QA must sign is checked by QA (Teresa: Nina decides the batch later and never checks what she decides).
        const r = await prod.stepDone(c.operator, { batchId, stepNo: st.stepNo, readings: readingsFor(st), idempotencyKey: key() }, { checker: st.qaSigns ? c.qaLead : c.checker });
        if (r.blocked) throw new Error(`${st.name}: ${r.blockers.map((b) => b.message).join(" ")}`);
      }
    }
  };
  /** Finish: every expected piece good, two kept as samples (the default), packaging balanced. */
  const finish = async (batchId: string, perBox: number) => {
    const v = await prod.getFinishView(c.operator, batchId);
    const good = new Decimal(v.expectedUnits ?? "0");
    const packaging = v.packaging.map((p) => {
      const taken = new Decimal(p.taken);
      const used = p.materialId === M.box ? Decimal.min(taken, good.div(perBox).ceil()) : Decimal.min(taken, good);
      return { materialId: p.materialId, used: used.toString(), damaged: "0", leftOver: taken.minus(used).toString() };
    });
    return prod.finishBatch(c.operator, { batchId, goodUnits: good.toString(), packaging, idempotencyKey: key() }, { checker: c.checker });
  };
  const passQa = async (batchId: string) => {
    const [ins] = await db.select().from(s.inspections).where(eq(s.inspections.batchId, batchId));
    if (ins) {
      const v = await quality.getInspection(c.qa, ins.id);
      for (const t of v.tests) {
        if (t.valueKind === "numeric") {
          const lo = t.specMin !== null ? new Decimal(t.specMin) : null;
          const hi = t.specMax !== null ? new Decimal(t.specMax) : null;
          await quality.recordInspectionResult(c.qa, { inspectionId: ins.id, planTestId: t.id, value: (lo && hi ? lo.plus(hi).div(2) : (lo ?? hi ?? new Decimal(1))).toString(), uom: t.uom });
        } else await quality.recordInspectionResult(c.qa, { inspectionId: ins.id, planTestId: t.id, value: "Conforms", conforms: true });
      }
    }
    return quality.decideQualityCheck(c.qa, { batchId, decision: "pass", recordReviewed: true, idempotencyKey: key() });
  };

  // 1. Acapulco Soap order 1: made and passed by QA (the release moves the boxes to the finished goods bay).
  const soap1 = await newOrder(soap.id);
  await work(soap1.batchId, { boxPieces: 118 });
  const soapDone = await finish(soap1.batchId, 24);
  await passQa(soap1.batchId);
  notes.push(`soap ${soapDone.lotNumber}: released by QA; its ${soapDone.boxes.length} boxes moved to the finished goods bay with the release`);
  // 2. Aloe Hand Lotion order 1: made, waiting for the QA check.
  const lotion1 = await newOrder(lotion.id, lotionOrder);
  await work(lotion1.batchId);
  const lotionDone = await finish(lotion1.batchId, 24);
  notes.push(`lotion ${lotionDone.lotNumber}: waiting for the QA check`);
  // 3. Acapulco Soap order 2: in progress, weighing and "Heat and mix" done.
  const soap2 = await newOrder(soap.id);
  await work(soap2.batchId, { stopBefore: "Pour into moulds" });
  // 4. Aloe Hand Lotion order 2: approved, ready for Get materials.
  await newOrder(lotion.id, lotionOrder);
  // Equipment ready for the next batch: a cleaning record after the last use (the scale was used by order 3),
  // calibration due in 60 days (setup), so "Get materials" → weighing of order 4 works at once.
  await cleanAll();
  notes.push("production orders at four steps");

  /* ---------------------------------------------------------------- purchasing */
  const proc = await import("../../modules/procurement");
  const sentPo = async (supplier: string, lines: { materialId: string; qty: string; uom: string; unitAmount: string }[]) => {
    const po = await proc.createPurchaseOrder(c.procurement, { supplierId: A.suppliers[supplier], lines, idempotencyKey: key() });
    await proc.submitPurchaseOrder(c.procurement, { purchaseOrderId: po.purchaseOrderId });
    for (const who of [c.manager, c.owner]) {
      const d = await proc.decidePurchaseOrder(who, { purchaseOrderId: po.purchaseOrderId, decision: "approve" });
      if (d.final) break;
    }
    await proc.sendPurchaseOrder(c.procurement, { purchaseOrderId: po.purchaseOrderId, email: false, idempotencyKey: key() });
    return po.purchaseOrderId;
  };
  await sentPo("Manila Print & Pack", [
    { materialId: M.wrapper, qty: "2000", uom: "pcs", unitAmount: "2.50" },
    { materialId: M.bottle, qty: "500", uom: "pcs", unitAmount: "9.00" },
  ]);
  const poOil = await sentPo("Laguna Oleo Supply", [
    { materialId: M.coconut, qty: "25", uom: "kg", unitAmount: "185.00" },
    { materialId: M.glycerin, qty: "10", uom: "kg", unitAmount: "95.00" },
  ]);
  const poLines = await db.select().from(s.purchaseOrderLines).where(eq(s.purchaseOrderLines.purchaseOrderId, poOil));
  const pl = (m: string) => poLines.find((x) => x.materialId === m)!;
  const delivery = await proc.receiveAgainstPurchaseOrder(c.warehouse, {
    purchaseOrderId: poOil,
    supplierDocumentNumber: "LOS-DR-1044",
    idempotencyKey: key(),
    intent: "post",
    lines: [
      { purchaseOrderLineId: pl(M.coconut).id, materialId: M.coconut, qty: "25", uom: "kg", supplierLotNumber: "LOS-25013", expiresOn: manilaDay(700), locationId: A.places["QUA-01"], storageConditionsConfirmed: true },
      { purchaseOrderLineId: pl(M.glycerin).id, materialId: M.glycerin, qty: "10", uom: "kg", supplierLotNumber: "LOS-GLY-102", expiresOn: manilaDay(720), locationId: A.places["QUA-01"], storageConditionsConfirmed: true },
    ],
  });
  const newCoconut = await lotOfLine(delivery.receiptId, "LOS-25013");
  await quality.decideLot(c.qa, { lotId: newCoconut.id, decision: "release", reason: "Certificate checked; looks and smells right (demo)." });
  notes.push("2 purchase orders: one sent, one delivered (coconut oil waiting to be put away, glycerin waiting for QA)");

  /* ---------------------------------------------------------------- set aside the soap */
  await sales.allocateOrder(c.warehouse, soapOrder);
  notes.push("2 customer orders: soap ready to get from the shelf, lotion covered by the lotion batches (waiting for QA, approved)");

  /* ---------------------------------------------------------------- take a few out (ADR-138) */
  // Lito moves the part box and one full box of soap that are not set aside to the online shop shelf, once. Mara takes
  // 2 bars out for a Shopee order (the sealed part box opens) and 1 for a TikTok Shop order; Lito gives Isla Spa a free
  // sample. Another box was opened on the finished goods bay four days ago and nobody counted it since: Home and the
  // messages remind the warehouse to count it (demo shortcut: its "last change" is set four days back, as the curing
  // shortcut above; no stock row is touched).
  const freeBoxes = await db
    .select({ id: s.containers.id, number: s.containers.containerNumber })
    .from(s.containers)
    .where(and(eq(s.containers.organizationId, A.orgId), sql`not exists (select 1 from stock_allocations a where a.container_id = ${s.containers.id} and a.status = 'open')`))
    .orderBy(desc(s.containers.containerNumber));
  const [partBox, fullBox, quietBox] = freeBoxes;
  for (const b of [partBox, fullBox]) await inv.scanMove(c.warehouse, { idempotencyKey: key(), source: { kind: "box", containerId: b.id }, toLocationId: A.places["SHOP-01"] });
  await inv.createTakeout(c.sales, { purpose: "sold_online", channel: "shopee", platformOrderRef: "2611DEMO0042", lines: [{ containerId: partBox.id, pieces: "2" }], idempotencyKey: key() });
  await inv.createTakeout(c.warehouse, { purpose: "customer_sample", customerId: A.customers["Isla Spa Supplies"], note: "For their new spa branch (demo)", lines: [{ productId: soap.id, pieces: "1" }], idempotencyKey: key() });
  await inv.createTakeout(c.sales, { purpose: "sold_online", channel: "tiktok_shop", lines: [{ productId: soap.id, pieces: "1" }], idempotencyKey: key() });
  await inv.setBoxStatus(c.warehouse, quietBox.id, "open", "Opened to show a buyer (demo)");
  await db.update(s.containers).set({ updatedAt: new Date(Date.now() - 4 * DAY) }).where(eq(s.containers.id, quietBox.id));
  const { runTakeoutReminders } = await import("../../modules/inventory/takeout-reminders");
  await runTakeoutReminders({ organizationId: A.orgId });
  notes.push(`take a few out: boxes ${partBox.number} and ${fullBox.number} on the online shop shelf, 3 take-outs (Shopee, TikTok Shop, a sample for Isla Spa); box ${quietBox.number} open and not counted for 4 days`);

  /* ---------------------------------------------------------------- the customer portal (ADR-139) */
  notes.push(await seedLitePortal(A, { soap: soap.id, lotion: lotion.id }));

  /* ---------------------------------------------------------------- ask for a new product (ADR-145) */
  notes.push(await seedLiteProductRequests(A));

  // Completeness marker read by `pnpm db:demo auto` (src/db/demo.ts): written last, with the profile and version.
  await db.insert(s.auditEvents).values({ organizationId: A.orgId, actorLabel: "system:demo.seed", action: "platform.demo.seeded", entityType: "organization", entityId: A.orgId, entityNumber: LITE_ORG_NAME, after: { fictional: true, profile: "lite", seedVersion: DEMO_SEED_VERSION } });
  return notes;
}

/* ==================================================================== Part A: setup */

async function setup(dbx: Db) {
  const [org] = await db.insert(s.organizations).values({ name: LITE_ORG_NAME }).returning();
  const O = org.id;
  const [nfd] = await db.insert(s.sites).values({ organizationId: O, code: "NFD", name: "North Fields Plant", city: "Calamba (fictional)", province: "Laguna", country: "PH" }).returning();
  const [wh] = await db.insert(s.warehouses).values({ siteId: nfd.id, code: "WH1", name: "Main warehouse", warehouseKind: "general" }).returning();
  const places: Record<string, string> = {};
  for (const [code, name, kind, section, role] of PLACES) {
    const [l] = await db.insert(s.locations).values({ siteId: nfd.id, warehouseId: wh.id, code, name, kind, section, takeoutShelf: code === "SHOP-01" }).returning();
    places[code] = l.id;
    if (role) await db.insert(s.warehouseSpecialLocations).values({ organizationId: O, siteId: nfd.id, warehouseId: wh.id, role, locationId: l.id });
  }

  const roleIds: Record<string, string> = {};
  for (const [code, b] of Object.entries(ROLE_BUNDLES)) {
    const [r] = await db.insert(s.roles).values({ organizationId: O, code, name: b.name, allowsOrganizationWide: b.orgWide, isSystem: true }).returning();
    roleIds[code] = r.id;
    await db.insert(s.rolePermissions).values([...new Set(b.permissions)].map((p) => ({ roleId: r.id, permissionCode: p })));
  }
  const pw = await hash(DEMO_PASSWORD, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await db.insert(s.users).values({ organizationId: O, email: "system@bryels-care.invalid", displayName: "System (scheduled jobs)", passwordHash: "!", status: "system" });
  const U: Record<string, string> = {};
  for (const [email, displayName, role, orgWide] of LITE_PEOPLE) {
    const [u] = await db.insert(s.users).values({ organizationId: O, email, displayName, passwordHash: pw }).returning();
    U[email] = u.id;
    await db.insert(s.userSiteAssignments).values(orgWide ? { userId: u.id, roleId: roleIds[role], isOrganizationWide: true } : { userId: u.id, roleId: roleIds[role], siteId: nfd.id });
  }

  await installReferenceData(dbx, O);
  await db.insert(s.approvalRules).values(DEFAULT_APPROVAL_RULES.map((r) => ({ ...r, organizationId: O, effectiveFrom: "2026-01-01" })));
  await db.insert(s.allocationRules).values({ organizationId: O, scope: "default", strategy: "fefo", note: "Use first what expires first (A-PRD-16); QA and production to confirm." });

  // Approved print layouts: labels (material, WIP, finished goods, product, location, carton with "Made"), BMR, sheets, pick list, DR, PO.
  await seedW1e(dbx);
  await seedW2d(dbx);
  await seedW3e(dbx);
  // ADR-147: what the print frame shows (fictional; the owner, the accountant and QA set the real values, A-PRINT-01..05).
  for (const [key, value] of LITE_PRINT_SETTINGS) {
    await db.insert(s.settings).values({ organizationId: O, scope: "organization", siteId: null, key, value: value as object, updatedBy: U["admin@bryels-care.test"] });
  }
  const approvedAt = new Date(Date.now() - 10 * DAY);
  for (const [code, name, kind, renderer] of [
    ["DISP-SHEET", "Dispensing sheet (A4 landscape)", "dispensing_sheet", dispensingSheetRendererV1],
    ["TRAVELER", "Batch traveler (A4)", "traveler", travelerRendererV1],
    ["PO-STD", "Purchase order (A4, supplier copy)", "purchase_order", purchaseOrderRendererV1],
  ] as const) {
    const definition = renderer.defaultDefinition(kind);
    const [t] = await db.insert(s.documentTemplates).values({ organizationId: O, code, name, templateKind: kind, pageSize: definition.page.size, orientation: definition.page.orientation, createdBy: U["admin@bryels-care.test"], createdAt: approvedAt }).returning();
    await db.insert(s.documentTemplateVersions).values({ documentTemplateId: t.id, versionNo: 1, status: "approved", definition, definitionChecksum: definitionChecksum(definition), changeNote: "First version (demo)", createdBy: U["admin@bryels-care.test"], createdAt: approvedAt, submittedBy: U["manager.nfd@bryels-care.test"], submittedAt: approvedAt, approvedBy: U["qa.nfd@bryels-care.test"], approvedAt, effectiveFrom: approvedAt });
  }

  await approveFrameLayouts(dbx, O, U["admin@bryels-care.test"], U["manager.nfd@bryels-care.test"], U["qa.nfd@bryels-care.test"]);

  // Equipment: a calibrated scale, the soap mixer and the lotion filler, all clean.
  for (const [code, name, kind, cal] of [
    ["SC-01", "Platform scale 30 kg", "scale", true],
    ["MIX-01", "Soap and lotion mixer 50 L", "mixer", true],
    ["FIL-01", "Bottle filler", "filler", false],
  ] as const) {
    const [e] = await db
      .insert(s.equipment)
      .values({
        organizationId: O,
        siteId: nfd.id,
        code,
        name,
        equipmentKind: kind,
        lineLabel: kind === "scale" ? "Weighing room" : "Making room",
        status: "in_service",
        calibrationIntervalDays: cal ? 90 : null,
        calibrationDueDate: cal ? manilaDay(60) : null,
        lastCalibratedDate: cal ? manilaDay(-30) : null,
        cleaningStatus: "clean",
        lastCleanedAt: new Date(Date.now() - DAY),
        responsibleUserId: U["manager.nfd@bryels-care.test"],
        statusChangedBy: U["manager.nfd@bryels-care.test"],
        statusChangedAt: new Date(Date.now() - 30 * DAY),
        createdBy: U["manager.nfd@bryels-care.test"],
      })
      .returning();
    await db.insert(s.equipmentStateTransitions).values({ organizationId: O, siteId: nfd.id, equipmentId: e.id, fromState: null, toState: "in_service", actorId: U["manager.nfd@bryels-care.test"], reason: "Registered" });
  }

  // Suppliers (fictional) and customers (fictional).
  const suppliers: Record<string, string> = {};
  for (const [code, name, contactName, phone, city, lead] of [
    ["SUP-0001", "Laguna Oleo Supply", "Ramon Dizon", "+63 917 555 0201", "Calamba, Laguna", 7],
    ["SUP-0002", "Laguna Botanicals", "Liza Ocampo", "+63 917 555 0277", "Los Baños, Laguna", 10],
    ["SUP-0003", "Manila Print & Pack", "Joel Santos", "+63 918 555 0288", "Valenzuela, Metro Manila", 5],
  ] as const) {
    const [sp] = await db
      .insert(s.suppliers)
      .values({ organizationId: O, code, name, contactName, phone, email: `orders@${code.toLowerCase()}.test`, city, country: "Philippines", paymentTermsDays: 30, defaultLeadTimeDays: lead, qualityStatus: "approved", createdBy: U["admin@bryels-care.test"], updatedBy: U["admin@bryels-care.test"] })
      .returning();
    suppliers[name] = sp.id;
  }
  const customers: Record<string, string> = {};
  for (const [code, name, contactName, phone, email, address, minShelf] of [
    ["CUS-001", "Luntian Wellness Stores", "Bea Ramos", "+63 917 555 0101", "orders@luntian.test", "12 Mabini St., Quezon City, Metro Manila", 365],
    ["CUS-002", "Isla Spa Supplies", "Marco Tan", "+63 918 555 0144", "buying@islaspa.test", "88 Osmeña Blvd., Cebu City", 180],
  ] as const) {
    const [cu] = await db.insert(s.customers).values({ organizationId: O, code, name, contactName, phone, email, shipToAddress: address, minShelfLifeDays: minShelf }).returning();
    customers[name] = cu.id;
  }

  const ctx = async (email: string) => (await buildContextForUser(U[email], nfd.id))!;
  const c: Ctxs = {
    owner: await ctx("owner@bryels-care.test"),
    manager: await ctx("manager.nfd@bryels-care.test"),
    planner: await ctx("planner.nfd@bryels-care.test"),
    operator: await ctx("operator.nfd@bryels-care.test"),
    checker: await ctx("checker.nfd@bryels-care.test"),
    warehouse: await ctx("warehouse.nfd@bryels-care.test"),
    qa: await ctx("qa.nfd@bryels-care.test"),
    qaLead: await ctx("qa.lead@bryels-care.test"),
    procurement: await ctx("procurement@bryels-care.test"),
    sales: await ctx("sales@bryels-care.test"),
  };
  return { orgId: O, siteId: nfd.id, places, users: U, suppliers, customers, ctx: c };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Finished-product check plans: placeholder specifications for QA to confirm (A-PRD-18), approved by the second QA person. */
/**
 * ADR-147 (demo data only): QA approved the print-frame layout of every document template (labels v3, BMR v3, sheets,
 * pick list, DR v3, PO v2 …) as the next version, which retired the earlier one, the same way ADR-133 moved the DR to
 * v2. In a real company this happens only through the template approval ("Use newest layout", then QA approves).
 */
async function approveFrameLayouts(db: Db, O: string, admin: string, manager: string, qa: string) {
  const at = new Date(Date.now() - 3 * DAY);
  const rows = await db
    .select({ v: s.documentTemplateVersions, kind: s.documentTemplates.templateKind })
    .from(s.documentTemplateVersions)
    .innerJoin(s.documentTemplates, eq(s.documentTemplates.id, s.documentTemplateVersions.documentTemplateId))
    .where(and(eq(s.documentTemplates.organizationId, O), eq(s.documentTemplateVersions.status, "approved")));
  for (const { v, kind } of rows) {
    const cur = v.definition as { renderer: { id: string; version: number }; dataset?: string };
    const newest = renderersForKind(kind).find((r) => r.id === cur.renderer.id && (!cur.dataset || r.datasets.includes(cur.dataset)));
    if (!newest || newest.version <= cur.renderer.version) continue;
    const check = checkDefinition({ ...cur, renderer: { id: newest.id, version: newest.version } }, kind);
    if (!check.ok) throw new Error(`Demo seed: the print-frame layout of ${kind} does not validate: ${check.errors.join("; ")}`);
    const definition = check.definition;
    await db.update(s.documentTemplateVersions).set({ status: "retired", effectiveTo: at, retiredBy: qa, retiredAt: at, retireReason: "Superseded by the print-frame layout (ADR-147)" }).where(eq(s.documentTemplateVersions.id, v.id));
    await db.insert(s.documentTemplateVersions).values({
      documentTemplateId: v.documentTemplateId,
      versionNo: v.versionNo + 1,
      status: "approved",
      definition,
      definitionChecksum: definitionChecksum(definition),
      changeNote: "Print-frame layout: company block, page x of y, signatures (demo, ADR-147)",
      createdBy: admin,
      createdAt: at,
      submittedBy: manager,
      submittedAt: at,
      approvedBy: qa,
      approvedAt: at,
      effectiveFrom: at,
    });
  }
}

async function addCheckPlans(A: Setup, soapId: string, lotionId: string) {
  const U = A.users;
  const plans: [string, string, string, { testCode: string; name: string; method: string; valueKind: string; uom?: string; specMin?: string; specMax?: string; specText?: string }[]][] = [
    ["IP-SOAP-FP", "Acapulco Soap finished product check", soapId, [
      { testCode: "PH", name: "pH (10% solution)", method: "Placeholder method; QA to define", valueKind: "numeric", uom: "pH", specMin: "9.0", specMax: "10.5" },
      { testCode: "APPEAR", name: "Looks right", method: "Visual", valueKind: "text", specText: "Example only: smooth green bar, no cracks (QA to confirm)" },
    ]],
    ["IP-LOTION-FP", "Aloe Hand Lotion finished product check", lotionId, [
      { testCode: "PH", name: "pH", method: "Placeholder method; QA to define", valueKind: "numeric", uom: "pH", specMin: "5.0", specMax: "6.5" },
      { testCode: "APPEAR", name: "Looks right", method: "Visual", valueKind: "text", specText: "Example only: smooth white lotion, no lumps (QA to confirm)" },
    ]],
  ];
  for (const [code, name, productId, tests] of plans) {
    const [plan] = await db
      .insert(s.inspectionPlans)
      .values({ organizationId: A.orgId, code, name, planKind: "finished_product", productId, samplingInstructions: "Example sampling plan for the demo only. QA must set the sample size and frequency before production use.", isPlaceholder: true, revisionNo: 1, status: "draft", changeSummary: "First revision (fictional demo specification)", createdBy: U["qa.nfd@bryels-care.test"] })
      .returning();
    await db.insert(s.inspectionPlanTests).values(tests.map((t, i) => ({ inspectionPlanId: plan.id, sequence: i + 1, testCode: t.testCode, name: t.name, method: t.method, valueKind: t.valueKind, uom: t.uom ?? null, specMin: t.specMin ?? null, specMax: t.specMax ?? null, specText: t.specText ?? null })));
    await db.update(s.inspectionPlans).set({ status: "approved", effectiveFrom: manilaDay(-30), submittedBy: U["qa.nfd@bryels-care.test"], submittedAt: new Date(), approvedBy: U["qa.lead@bryels-care.test"], approvedAt: new Date() }).where(eq(s.inspectionPlans.id, plan.id));
    await db.insert(s.approvalDecisions).values({ organizationId: A.orgId, recordType: "inspection_plan", recordId: plan.id, step: 1, decision: "approved", decidedBy: U["qa.lead@bryels-care.test"], note: "Demo approval of a placeholder specification" });
  }
}

/**
 * The customer portal of the lite demo (ADR-139; owner 2026-11-28 "I do not see log in for clients"). Both demo
 * customers can sign in at /portal/sign-in with one click on the sign-in pages (demo addresses, password demo1234):
 *
 *   | Customer                 | Person        | Email                                   | May                     |
 *   |--------------------------|---------------|-----------------------------------------|-------------------------|
 *   | Isla Spa Supplies        | Marco Tan     | portal.islaspa@bryels-care.test         | order and view (Buyer)  |
 *   | Isla Spa Supplies        | Lorna Cruz    | portal.islaspa.viewer@bryels-care.test  | view only (Viewer)      |
 *   | Isla Spa Supplies        | Ivy Garcia    | portal.islaspa.new@bryels-care.test     | invited, not set up yet |
 *   | Luntian Wellness Stores  | Bea Ramos     | portal.luntian@bryels-care.test         | order and view (Buyer)  |
 *   | Luntian Wellness Stores  | Tess Aquino   | portal.luntian.viewer@bryels-care.test  | view only (Viewer)      |
 *
 * Through the services: each customer gets its own approved prices (Mara writes them, Ana approves; Isla Spa's lotion
 * has a lower price from 96 pieces), Isla Spa's lotion a minimum order of 24 pieces (one box; Mara writes it, Ana
 * approves), and the portal is turned on by Dino (site manager, `sales.portal_user.admin`). The people are written
 * directly, like the W4E seed: the invitation service would email @bryels-care.test addresses through a real email
 * provider on a live demo. No order is placed, so the storyline above is unchanged; the customers see their own order
 * (Isla Spa: the lotion order, Luntian: the soap order) and, once the demo carries the lotion order to the invoice,
 * the delivery receipt, the invoice and the statement.
 */
async function seedLitePortal(A: Setup, P: { soap: string; lotion: string }): Promise<string> {
  const c = A.ctx;
  const sales = await import("../../modules/sales");
  const portal = await import("../../modules/portal/admin");
  const from = manilaDay(-30);
  const prices = async (customer: string | null, lines: { productId: string; minQtyUnits?: string; unitAmount: string }[]) => {
    const pl = await sales.createPriceList(c.sales, customer ? { partyKind: "customer", customerId: A.customers[customer], effectiveFrom: from, changeSummary: "Agreed prices for the customer portal (demo)", lines } : { partyKind: "general", effectiveFrom: from, changeSummary: "Prices for every customer (demo)", lines });
    await sales.submitPriceList(c.sales, pl.id);
    await sales.approvePriceList(c.owner, pl.id, customer ? "Prices agreed with the customer (demo)" : "General prices (demo)");
  };
  // ADR-144 (owner 2026-11-30): a product only for Isla Spa and a lotion customers make their own (scent, label text).
  const extra = await seedLiteCustomerProducts(A);
  await prices("Isla Spa Supplies", [
    { productId: P.lotion, unitAmount: "185.00" },
    { productId: P.lotion, minQtyUnits: "96", unitAmount: "175.00" },
    { productId: P.soap, unitAmount: "72.00" },
    { productId: extra.massageOil, unitAmount: "220.00" },
    { productId: extra.calmLotion, unitAmount: "195.00" },
  ]);
  await prices("Luntian Wellness Stores", [
    { productId: P.soap, unitAmount: "70.00" },
    { productId: P.soap, minQtyUnits: "240", unitAmount: "66.00" },
    { productId: P.lotion, unitAmount: "190.00" },
  ]);
  // The general list prices both new products; Luntian (every priced product) still never sees the Isla Spa oil.
  await prices(null, [
    { productId: extra.massageOil, unitAmount: "230.00" },
    { productId: extra.calmLotion, unitAmount: "199.00" },
  ]);
  const moq = await sales.draftRequirement(c.sales, { customerId: A.customers["Isla Spa Supplies"], productId: P.lotion, requirementKind: "moq", valueNumeric: "24", effectiveFrom: from, changeSummary: "One box at least (demo)" });
  await sales.submitRequirement(c.sales, moq.id);
  await sales.approveRequirement(c.owner, moq.id, "Agreed with the customer (demo)");

  // Dino turns the portal on: a restricted change, so his session has just confirmed the password (step-up).
  const dino = (await buildContextForUser(A.users["manager.nfd@bryels-care.test"], A.siteId, { session: { id: randomUUID(), reauthenticatedAt: new Date(), mfaVerifiedAt: null, privileged: true } }))!;
  const isla = await portal.enablePortal(dino, A.customers["Isla Spa Supplies"], { siteId: A.siteId, catalogMode: "customer_price_list" });
  const luntian = await portal.enablePortal(dino, A.customers["Luntian Wellness Stores"], { siteId: A.siteId, catalogMode: "all_priced" });

  const pw = await hash(DEMO_PASSWORD, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const dinoId = A.users["manager.nfd@bryels-care.test"];
  const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
  const person = async (tenantId: string, email: string, displayName: string, portalRole: "portal_buyer" | "portal_viewer", invited = false) => {
    const [u] = await db
      .insert(s.portalUsers)
      .values({ organizationId: A.orgId, tenantId, email, displayName, portalRole, passwordHash: invited ? "!" : pw, status: invited ? "invited" : "active", passwordChangedAt: invited ? null : daysAgo(6), createdBy: dinoId, createdAt: daysAgo(7), updatedAt: daysAgo(6) })
      .returning();
    // The invitation (accepted, or still open for 2 more days). Its token is random and never stored: "Send a new link" makes a usable one.
    const tokenHash = createHash("sha256").update(randomBytes(32).toString("base64url")).digest("hex");
    await db.insert(s.portalInvitations).values({ organizationId: A.orgId, tenantId, portalUserId: u.id, email, tokenHash, expiresAt: invited ? new Date(Date.now() + 2 * DAY) : daysAgo(4), acceptedAt: invited ? null : daysAgo(6), createdBy: dinoId, createdAt: invited ? daysAgo(1) : daysAgo(7) });
    await db.insert(s.auditEvents).values({ organizationId: A.orgId, siteId: A.siteId, actorId: dinoId, action: "sales.portal_user.invited", entityType: "portal_user", entityId: u.id, entityNumber: email, after: { tenantId, portalRole, demo: true }, occurredAt: invited ? daysAgo(1) : daysAgo(7) });
    if (!invited) await db.insert(s.auditEvents).values({ organizationId: A.orgId, actorLabel: `portal_user:${u.id}`, action: "sales.portal_user.invitation_accepted", entityType: "portal_user", entityId: u.id, entityNumber: email, after: { status: "active" }, occurredAt: daysAgo(6) });
  };
  await person(isla.tenantId, "portal.islaspa@bryels-care.test", "Marco Tan", "portal_buyer");
  await person(isla.tenantId, "portal.islaspa.viewer@bryels-care.test", "Lorna Cruz", "portal_viewer");
  await person(isla.tenantId, "portal.islaspa.new@bryels-care.test", "Ivy Garcia", "portal_buyer", true);
  await person(luntian.tenantId, "portal.luntian@bryels-care.test", "Bea Ramos", "portal_buyer");
  await person(luntian.tenantId, "portal.luntian.viewer@bryels-care.test", "Tess Aquino", "portal_viewer");

  // The approval hand-offs of the prices and the minimum are done: their messages are read, as after the real job.
  const { listMyNotifications, markNotificationRead } = await import("../../modules/platform/notifications");
  for (const who of Object.values(c)) {
    for (const n of await listMyNotifications(who)) if (n.entityType === "price_list" || n.entityType === "customer_requirement") await markNotificationRead(who, n.id);
  }
  return `customer portal: Isla Spa (Marco Tan buyer, Lorna Cruz viewer, Ivy Garcia invited) and Luntian (Bea Ramos buyer, Tess Aquino viewer); own approved prices; Isla Spa lotion minimum 24 pcs; ${extra.note}`;
}

/** Names of the ADR-144 demo products (fictional). */
export const LITE_ISLA_OIL = "Isla Spa Massage Oil 100 mL";
export const LITE_CALM_LOTION = "Calm Hand Lotion 250 mL (your scent)";

/**
 * ADR-144 demo (fictional): "Isla Spa Massage Oil 100 mL" is only for Isla Spa Supplies (Mara, sales); "Calm Hand Lotion
 * 250 mL (your scent)" asks the customer for a Scent (Lavender, Unscented, Calamansi +₱5.00 a piece; Pia the planner adds
 * the choice and options, Mara the extra price) and an optional "Text on the label" (up to 30 letters). Both are ready
 * to sell (no recipe yet: the planner makes one before the first production order). Prices: seedLitePortal.
 */
async function seedLiteCustomerProducts(A: Setup) {
  const c = A.ctx;
  const md = await import("../../modules/masterdata");
  const sales = await import("../../modules/sales");
  const product = async (name: string, sizeG: string) => {
    const p = await md.createProduct(c.planner, { name, family: "Lotion", unitNetMassG: sizeG, unitsPerBox: 24, shelfLifeMonths: 18 });
    await md.changeProductStatus(c.planner, { id: p.id, status: "active" });
    return p.id;
  };
  const massageOil = await product(LITE_ISLA_OIL, "100");
  await sales.addProductCustomer(c.sales, massageOil, A.customers["Isla Spa Supplies"]);
  const calmLotion = await product(LITE_CALM_LOTION, "255");
  const scent = await sales.addChoiceGroup(c.planner, calmLotion, { name: "Scent", kind: "pick_one", required: true });
  for (const label of ["Lavender", "Unscented", "Calamansi"]) await sales.addChoiceValue(c.planner, scent.id, { label });
  const [calamansi] = await db.select({ id: s.productChoiceValues.id }).from(s.productChoiceValues).where(and(eq(s.productChoiceValues.groupId, scent.id), eq(s.productChoiceValues.label, "Calamansi")));
  await sales.setChoiceValuePrice(c.sales, calamansi.id, "5.00", "Calamansi oil costs more (demo)");
  await sales.addChoiceGroup(c.planner, calmLotion, { name: "Text on the label", kind: "text", required: false, maxLength: 30 });
  return { massageOil, calmLotion, note: `${LITE_ISLA_OIL} only for Isla Spa; ${LITE_CALM_LOTION} with Scent (Calamansi +₱5) and label text` };
}

/**
 * ADR-145 "Ask for a new product", through the services (fictional): Marco Tan (Isla Spa) asked for a lavender bath bar
 * in the portal; Mara took it and sent a price offer; Marco said yes, so Cora (planner) has a sample to make (Needs me).
 * Bea Ramos (Luntian) asked for a calamansi hand cream this morning: new, in Mara's Needs me. No email is sent (the
 * demo addresses are fictional); the checklist is the example list for QA to confirm.
 */
async function seedLiteProductRequests(A: Setup): Promise<string> {
  const c = A.ctx;
  const sales = await import("../../modules/sales");
  const portalUser = async (email: string) => (await db.select().from(s.portalUsers).where(and(eq(s.portalUsers.organizationId, A.orgId), eq(s.portalUsers.email, email))).limit(1))[0];
  const actor = async (email: string, customer: string) => {
    const u = await portalUser(email);
    return { kind: "portal" as const, organizationId: A.orgId, portalUserId: u.id, tenantId: u.tenantId, customerId: A.customers[customer], fulfilmentSiteId: A.siteId, displayName: u.displayName, correlationId: null };
  };
  const marco = await actor("portal.islaspa@bryels-care.test", "Isla Spa Supplies");
  const bea = await actor("portal.luntian@bryels-care.test", "Luntian Wellness Stores");
  const isla = await sales.customerAskForProduct(marco, {
    productKind: "soap",
    title: "Lavender bath bar",
    description: "A gentle soap bar for the rooms of our new spa branch. Guests use it once, so it should be small and smell calm.",
    sizePackaging: "60 g bar in a paper wrap with our logo",
    wishes: "Lavender scent (light), light purple colour, no glitter",
    qtyPieces: "2000",
    wantedBy: manilaDay(75),
    targetUnitPrice: "38.00",
  });
  await sales.changeProductRequest(c.sales, { requestId: isla.id, to: "being_looked_at" }, { tellCustomer: false });
  await sales.addProductRequestMessage(c.sales, { requestId: isla.id, body: "Hello Marco, thank you. Is a paper wrap with one colour of print OK for the logo?", toCustomer: true }, { tellCustomer: false });
  await sales.customerAnswer(marco, isla.id, { action: "message", body: "Yes, one colour is fine. Dark purple please." });
  await sales.changeProductRequest(c.sales, { requestId: isla.id, to: "price_offer_sent", offer: { unitPrice: "41.50", moq: "1000", leadTimeDays: "35", note: "Includes the one-colour paper wrap. Example price for the demo." } }, { tellCustomer: false });
  await sales.customerAnswer(marco, isla.id, { action: "yes_make_sample", body: "OK for us. Please send 5 sample bars." });
  await sales.addProductRequestMessage(c.planner, { requestId: isla.id, body: "We can start from the Acapulco soap base with a lavender scent. QA to look at the colour (demo note).", toCustomer: false });
  const luntian = await sales.customerAskForProduct(bea, {
    productKind: "cream",
    title: "Calamansi hand cream",
    description: "A light hand cream for our stores, with a fresh calamansi smell. For people who wash their hands often.",
    sizePackaging: "50 mL tube",
    wishes: "Calamansi scent, white cream, not greasy",
    qtyPieces: "1500",
    wantedBy: manilaDay(90),
    targetUnitPrice: null,
  });
  return `new product requests: Isla Spa ${isla.requestNumber} (lavender bath bar, sample to make for Cora), Luntian ${luntian.requestNumber} (calamansi hand cream, new for Mara)`;
}

/** The approved-supplier list through the services: procurement proposes, QA approves. */
async function approvedSupplierList(A: Setup, M: Record<string, string>) {
  const proc = await import("../../modules/procurement");
  const pairs: [string, string[]][] = [
    ["Laguna Oleo Supply", [M.coconut, M.palm, M.lye, M.glycerin, M.cetearyl]],
    ["Laguna Botanicals", [M.extract, M.green, M.aloe, M.water, M.fragrance, M.citric]],
    ["Manila Print & Pack", [M.wrapper, M.bottle, M.cap, M.box]],
  ];
  for (const [supplier, mats] of pairs) {
    for (const materialId of mats) {
      const p = await proc.proposeSupplierMaterial(A.ctx.procurement, { supplierId: A.suppliers[supplier], materialId, note: "Supplier questionnaire and certificate on file (fictional demo record)." });
      await proc.decideAslChange(A.ctx.qa, { changeId: p.changeId, decision: "approved", note: "Approved on the evidence on file (demo)." });
    }
  }
}
