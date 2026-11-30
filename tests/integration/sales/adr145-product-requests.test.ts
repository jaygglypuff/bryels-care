/**
 * ADR-145 "Ask for a new product" (owner 2026-11-30: "They may request for a new product, so a customer is not only
 * limited to what products are only in recipe").
 *
 *   - a portal Buyer asks (validation, idempotent, numbered, checklist copied from the QA setting, audited); a Viewer
 *     sees but cannot ask; another customer never sees it (404 for the request, its messages and its files);
 *   - the whole path through the explicit state machine with the right person at every step: sales takes and offers,
 *     the customer says yes, production marks the sample, a "not OK" goes back with comments, the customer says OK,
 *     the product is made as a draft through the product service, required checks block "made ready", QA signs them,
 *     "done" waits for the product to be active; every move in the history and the audit trail;
 *   - negatives: wrong person, wrong site, skipped steps, a decline without a reason, withdrawing after the sample is
 *     OK, staff-only moves from the portal, internal notes and internal files hidden from the customer;
 *   - staff enter a request for a customer by phone; "Needs me" items for sales (new) and production (sample to make);
 *   - the customer hears about the offer by the existing email path (outbox in tests).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, emailOutbox, productRequestChecks, productRequestTransitions, productRequests, products } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { changeProductStatus } from "@/modules/masterdata";
import { refreshActionItems, listMyApprovals } from "@/modules/action-centre";
import { registerAppHooks } from "@/modules/wiring";
import {
  addProductRequestCheck,
  addProductRequestMessage,
  attachProductRequestFile,
  changeProductRequest,
  createProductRequest,
  decideProductRequestCheck,
  getProductRequest,
  linkProductToRequest,
  linkRecipeToRequest,
  listProductRequests,
  makeProductForRequest,
  productRequestFile,
} from "@/modules/sales";
import {
  answerPortalProductRequest,
  askForNewProduct,
  attachPortalProductRequestFile,
  getPortalProductRequest,
  listPortalProductRequests,
  portalProductRequestFile,
  type PortalAuthContext,
} from "@/modules/portal";
import { resetTestDatabase } from "../../support/db";
import { asUser, expectCode } from "../../support/kit";
import { inDays } from "../../support/w3d";
import { loadW4e, portalSignIn, type W4e } from "../../support/w4e";

let w: W4e;
let joy: PortalAuthContext; // Mabuhay buyer
let ramil: PortalAuthContext; // Mabuhay viewer
let carla: PortalAuthContext; // Salon Amihan buyer
let planner: AuthContext;
let qa: AuthContext;
let reqId: string;
let reqNumber: string;

// A 1×1 PNG (valid magic bytes; the upload path checks them).
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const saved = { FILE_STORAGE: process.env.FILE_STORAGE, FILE_STORAGE_DIR: process.env.FILE_STORAGE_DIR, EMAIL_PROVIDER: process.env.EMAIL_PROVIDER };

const ASK = {
  productKind: "soap",
  title: "Lavender bath bar",
  description: "A soap bar for our spa rooms, gentle for the skin.",
  sizePackaging: "100 g bar in a paper box",
  wishes: "Lavender scent, light purple colour",
  qtyPieces: "1200",
  wantedBy: inDays(60),
  targetUnitPrice: "55.00",
};

beforeAll(async () => {
  await resetTestDatabase();
  process.env.FILE_STORAGE = "local";
  process.env.FILE_STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "npr-files-"));
  process.env.EMAIL_PROVIDER = "outbox";
  registerAppHooks();
  w = await loadW4e();
  planner = await asUser(w, "operator.nfd@bryels-care.test", "production_planner", [w.nfd]);
  qa = await asUser(w, "qa.nfd@bryels-care.test", "qa_qc", [w.nfd]);
  joy = (await portalSignIn("portal.mabuhay@bryels-care.test")).ctx;
  ramil = (await portalSignIn("portal.mabuhay.viewer@bryels-care.test")).ctx;
  carla = (await portalSignIn("portal.salon@bryels-care.test")).ctx;
}, 300_000);

afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const statusOf = async (id: string) => (await db.select({ s: productRequests.status }).from(productRequests).where(eq(productRequests.id, id)))[0].s;

describe("the customer asks in the portal", () => {
  it("refuses a request without what is needed, field by field", async () => {
    const e = await askForNewProduct(joy, { ...ASK, title: "", description: "x", qtyPieces: "0", productKind: "shampoo" }).catch((x) => x);
    expect(e.code).toBe("validation");
    expect(Object.keys(e.details.fieldErrors)).toEqual(expect.arrayContaining(["title", "description", "qtyPieces", "productKind"]));
    await expectCode(askForNewProduct(joy, { ...ASK, wantedBy: "2020-01-01" }), "validation");
    await expectCode(askForNewProduct(joy, { ...ASK, productKind: "other" }), "validation"); // "other" needs to say what
    await expectCode(askForNewProduct(joy, { ...ASK, targetUnitPrice: "-5" }), "validation");
  });

  it("a buyer asks: numbered, new, at the tenant's site, the checklist copied, audited; a retry returns the same", async () => {
    const r = await askForNewProduct(joy, ASK, { idempotencyKey: "npr-key-1" });
    expect(r.requestNumber).toMatch(/^NPR-\d{2}-\d{4}$/);
    expect(r.statusLabel).toBe("We got it");
    const again = await askForNewProduct(joy, ASK, { idempotencyKey: "npr-key-1" });
    expect(again.id).toBe(r.id);
    expect(again.replayed).toBe(true);
    reqId = r.id;
    reqNumber = r.requestNumber;
    const [row] = await db.select().from(productRequests).where(eq(productRequests.id, r.id));
    expect(row.status).toBe("new");
    expect(row.siteId).toBe(w.nfd.id);
    expect(row.customerId).toBe(w.mabuhayId);
    expect(row.origin).toBe("portal");
    const checks = await db.select().from(productRequestChecks).where(eq(productRequestChecks.requestId, r.id));
    expect(checks.map((c) => c.code)).toEqual(["safety_assessment", "stability_test", "label_review", "fda_notification", "artwork_ok"]);
    expect(checks.every((c) => c.label.includes("to confirm"))).toBe(true);
    const [ev] = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, r.id), eq(auditEvents.action, "sales.product_request.created")));
    expect(ev.actorLabel).toBe(`portal_user:${joy.portalUserId}`);
    expect(ev.actorId).toBeNull();
    expect(ev.siteId).toBe(w.nfd.id);
  });

  it("the customer sees it with plain words and what happens next; no internal fields", async () => {
    const list = await listPortalProductRequests(joy);
    expect(list.map((x) => x.id)).toContain(reqId);
    const v = await getPortalProductRequest(joy, reqId);
    expect(v.statusLabel).toBe("We got it");
    expect(v.next).toMatch(/sales team/);
    expect(v.canWithdraw).toBe(true);
    expect(v.canAnswer).toBe(true);
    const text = JSON.stringify(v);
    for (const k of ["siteId", "assignedTo", "createdBy", "visibleToCustomer", "checks", "formulaId", "idempotency"]) expect(text).not.toContain(k);
  });

  it("a viewer of the same company sees it but cannot ask, write or withdraw", async () => {
    expect((await listPortalProductRequests(ramil)).map((x) => x.id)).toContain(reqId);
    const v = await getPortalProductRequest(ramil, reqId);
    expect(v.canAnswer).toBe(false);
    await expectCode(askForNewProduct(ramil, ASK), "forbidden");
    await expectCode(answerPortalProductRequest(ramil, reqId, { action: "message", body: "Hello" }), "forbidden");
    await expectCode(answerPortalProductRequest(ramil, reqId, { action: "withdraw" }), "forbidden");
  });

  it("another customer never sees it: list, page, message, withdraw and files are 'not found'", async () => {
    expect((await listPortalProductRequests(carla)).map((x) => x.id)).not.toContain(reqId);
    await expectCode(getPortalProductRequest(carla, reqId), "not_found");
    await expectCode(answerPortalProductRequest(carla, reqId, { action: "message", body: "Hello" }), "not_found");
    await expectCode(answerPortalProductRequest(carla, reqId, { action: "withdraw" }), "not_found");
    await expectCode(attachPortalProductRequestFile(carla, { requestId: reqId, fileKind: "reference_photo", fileName: "a.png", declaredType: "image/png", bytes: PNG, idempotencyKey: "carla-file-0001" }), "not_found");
  });

  it("files: the buyer adds a reference photo; another customer cannot download it even with both ids", async () => {
    const f = await attachPortalProductRequestFile(joy, { requestId: reqId, fileKind: "reference_photo", fileName: "lavender.png", declaredType: "image/png", bytes: PNG, idempotencyKey: "joy-file-00001" });
    const again = await attachPortalProductRequestFile(joy, { requestId: reqId, fileKind: "reference_photo", fileName: "lavender.png", declaredType: "image/png", bytes: PNG, idempotencyKey: "joy-file-00001" });
    expect(again.fileId).toBe(f.fileId);
    const got = await portalProductRequestFile(joy, reqId, f.fileId);
    expect(got.contentType).toBe("image/png");
    expect(got.bytes.length).toBeGreaterThan(0);
    await expectCode(portalProductRequestFile(carla, reqId, f.fileId), "not_found");
    await expectCode(attachPortalProductRequestFile(joy, { requestId: reqId, fileKind: "reference_photo", fileName: "x.exe", declaredType: "application/octet-stream", bytes: Uint8Array.from([77, 90, 0, 0]), idempotencyKey: "joy-file-00002" }), "validation");
    // Staff see the customer's file.
    const staffFile = await productRequestFile(w.sales, reqId, f.fileId);
    expect(staffFile.fileName).toBe("lavender.png");
  });

  it("the customer cannot make staff moves from the portal", async () => {
    // @ts-expect-error not a portal action
    await expectCode(answerPortalProductRequest(joy, reqId, { action: "take" }), "validation");
    await expectCode(answerPortalProductRequest(joy, reqId, { action: "sample_ok" }), "state"); // no sample yet
    await expectCode(answerPortalProductRequest(joy, reqId, { action: "yes_make_sample" }), "state"); // no offer yet
  });
});

describe("staff follow it through the state machine", () => {
  it("sales sees it at the site; sales at another site does not", async () => {
    expect((await listProductRequests(w.sales, { status: "open" })).map((r) => r.id)).toContain(reqId);
    expect((await listProductRequests(w.salesRvs, { status: "all" })).map((r) => r.id)).not.toContain(reqId);
    await expectCode(getProductRequest(w.salesRvs, reqId), "not_found");
    await expectCode(changeProductRequest(w.salesRvs, { requestId: reqId, to: "being_looked_at" }), "not_found");
    await expectCode(getProductRequest(w.warehouse, reqId), "forbidden");
  });

  it("new requests are in sales' Needs me, not in production's", async () => {
    await refreshActionItems(w.orgId);
    const mine = await listMyApprovals(w.sales);
    expect(mine.some((a) => a.kind === "approval.product_request" && a.entityId === reqId && a.canDecide)).toBe(true);
    expect((await listMyApprovals(planner)).some((a) => a.entityId === reqId)).toBe(false);
  });

  it("no skipping: an offer before taking it is refused, so is the wrong person", async () => {
    await expectCode(changeProductRequest(w.sales, { requestId: reqId, to: "price_offer_sent", offer: { unitPrice: "60", moq: "500", leadTimeDays: "30" } }), "state");
    await expectCode(changeProductRequest(planner, { requestId: reqId, to: "being_looked_at" }), "forbidden");
    await expectCode(changeProductRequest(qa, { requestId: reqId, to: "being_looked_at" }), "forbidden");
  });

  it("sales takes it; the customer sees 'We are looking at it'", async () => {
    await changeProductRequest(w.sales, { requestId: reqId, to: "being_looked_at" });
    expect((await getPortalProductRequest(joy, reqId)).statusLabel).toBe("We are looking at it");
    const v = await getProductRequest(w.sales, reqId);
    expect(v.request.assignedToName).toBe("Mara Santos");
  });

  it("an offer needs a price, a minimum and the days; the customer is emailed", async () => {
    const e = await changeProductRequest(w.sales, { requestId: reqId, to: "price_offer_sent", offer: { unitPrice: "", moq: "0", leadTimeDays: "" } }).catch((x) => x);
    expect(e.code).toBe("validation");
    expect(Object.keys(e.details.fieldErrors)).toEqual(expect.arrayContaining(["offer.unitPrice", "offer.moq", "offer.leadTimeDays"]));
    await changeProductRequest(w.sales, { requestId: reqId, to: "price_offer_sent", offer: { unitPrice: "58.50", moq: "1000", leadTimeDays: "45", note: "Includes the paper box." } });
    const v = await getPortalProductRequest(joy, reqId);
    expect(v.statusLabel).toBe("Price offer for you");
    expect(v.offer).toEqual(expect.objectContaining({ unitPrice: "58.5000", moq: 1000, leadTimeDays: 45, note: "Includes the paper box." }));
    const [mail] = await db.select().from(emailOutbox).where(and(eq(emailOutbox.toAddress, "portal.mabuhay@bryels-care.test"), eq(emailOutbox.template, "portal.product_request.update")));
    expect(mail.subject).toContain(reqNumber);
    expect(mail.bodyText).toContain("price offer");
  });

  it("the planner does not see the prices", async () => {
    const v = await getProductRequest(planner, reqId);
    expect(v.request.offerUnitPrice).toBeUndefined();
    expect(v.request.targetUnitPrice).toBeUndefined();
    expect(v.request._masked).toEqual(expect.arrayContaining(["offerUnitPrice", "targetUnitPrice"]));
    expect((await getProductRequest(w.sales, reqId)).request.offerUnitPrice).toBe("58.5000");
  });

  it("the customer says yes in the portal; production now has a sample to make", async () => {
    await answerPortalProductRequest(joy, reqId, { action: "yes_make_sample", body: "OK, please make a sample." });
    expect(await statusOf(reqId)).toBe("sample_being_made");
    await refreshActionItems(w.orgId);
    expect((await listMyApprovals(planner)).some((a) => a.kind === "approval.product_sample" && a.entityId === reqId && a.canDecide)).toBe(true);
    expect((await listMyApprovals(w.sales)).some((a) => a.entityId === reqId)).toBe(false);
  });

  it("only production marks the sample sent", async () => {
    await expectCode(changeProductRequest(w.sales, { requestId: reqId, to: "sample_sent" }), "forbidden");
    await changeProductRequest(planner, { requestId: reqId, to: "sample_sent", reason: "Sent 3 bars by courier." });
    expect((await getPortalProductRequest(joy, reqId)).statusLabel).toBe("Sample sent to you");
  });

  it("'not OK' needs the customer's comments and goes back to being made (round 2)", async () => {
    await expectCode(answerPortalProductRequest(joy, reqId, { action: "sample_not_ok" }), "validation");
    await answerPortalProductRequest(joy, reqId, { action: "sample_not_ok", body: "The scent is too strong. Please make it lighter." });
    const [row] = await db.select().from(productRequests).where(eq(productRequests.id, reqId));
    expect(row.status).toBe("sample_being_made");
    expect(row.sampleRound).toBe(2);
    await changeProductRequest(planner, { requestId: reqId, to: "sample_sent", reason: "Lighter scent." });
  });

  it("sales says the sample is OK for the customer (on their behalf), recorded so", async () => {
    await changeProductRequest(w.sales, { requestId: reqId, to: "sample_ok", reason: "Customer said OK by phone." });
    const [t] = await db.select().from(productRequestTransitions).where(and(eq(productRequestTransitions.requestId, reqId), eq(productRequestTransitions.toStatus, "sample_ok")));
    expect(t.onBehalfOfCustomer).toBe(true);
    expect(t.actorUserId).toBe(w.sales.userId);
  });

  it("after the sample is OK the customer can no longer withdraw", async () => {
    await expectCode(answerPortalProductRequest(joy, reqId, { action: "withdraw" }), "state");
  });

  it("'made ready' needs the product, then the required checks", async () => {
    await expectCode(changeProductRequest(w.sales, { requestId: reqId, to: "product_made_ready" }), "state");
    // Sales may not create products (masterdata.product.create); the planner makes it, as a draft, through the product service.
    await expectCode(makeProductForRequest(w.sales, { requestId: reqId, name: "Lavender Bath Bar 100 g", family: "Soap", sizeG: "100", unitsPerBox: "48", shelfLifeMonths: "24" }), "forbidden");
    const p = await makeProductForRequest(planner, { requestId: reqId, name: "Lavender Bath Bar 100 g", family: "Soap", sizeG: "100", unitsPerBox: "48", shelfLifeMonths: "24" });
    const [prod] = await db.select().from(products).where(eq(products.id, p.productId));
    expect(prod.status).toBe("draft");
    expect((await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, p.productId), eq(auditEvents.action, "masterdata.product.created")))).length).toBe(1);
    // ADR-144 hook: a product made for a customer's request is "Only for" that customer from the start.
    const { productRequests, productCustomers } = await import("@/db/schema");
    const [req] = await db.select().from(productRequests).where(eq(productRequests.id, reqId));
    expect(prod.onlyForListedCustomers).toBe(true);
    expect((await db.select().from(productCustomers).where(eq(productCustomers.productId, p.productId))).map((x) => x.customerId)).toEqual([req.customerId]);
    expect(p.onlyForCustomerId).toBe(req.customerId);
    const [added] = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, p.productId), eq(auditEvents.action, "sales.product_customer.added")));
    expect(added.after).toMatchObject({ customerId: req.customerId, via: "product_request", requestId: reqId });
    const { productsNotForCustomer } = await import("@/modules/sales");
    const other = req.customerId === w.salonId ? w.mabuhayId : w.salonId;
    expect((await productsNotForCustomer(db, w.orgId, other)).has(p.productId)).toBe(true);
    expect((await productsNotForCustomer(db, w.orgId, req.customerId)).has(p.productId)).toBe(false);
    const e = await changeProductRequest(planner, { requestId: reqId, to: "product_made_ready" }).catch((x) => x);
    expect(e.code).toBe("state");
    expect(e.message).toMatch(/Stability test/);
  });

  it("only QA signs the checklist; 'not needed' needs a reason; QA can add an item", async () => {
    const v = await getProductRequest(qa, reqId);
    const byCode = Object.fromEntries(v.checks.map((c) => [c.code, c]));
    await expectCode(decideProductRequestCheck(w.sales, { requestId: reqId, checkId: byCode.stability_test.id, status: "done" }), "forbidden");
    await expectCode(decideProductRequestCheck(qa, { requestId: reqId, checkId: byCode.fda_notification.id, status: "not_needed" }), "validation");
    await addProductRequestCheck(qa, { requestId: reqId, label: "Patch test on 10 people (QA to confirm)", required: false });
    for (const code of ["safety_assessment", "stability_test", "label_review"]) await decideProductRequestCheck(qa, { requestId: reqId, checkId: byCode[code].id, status: "done", note: "Example result (demo)." });
    await decideProductRequestCheck(qa, { requestId: reqId, checkId: byCode.fda_notification.id, status: "not_needed", note: "Customer's own brand files it (example)." });
    const after = await getProductRequest(qa, reqId);
    expect(after.checks.filter((c) => c.required && c.status === "open")).toEqual([]);
    expect(after.checks).toHaveLength(6);
  });

  it("the recipe link must be a recipe of the linked product", async () => {
    const [other] = await db.select({ id: products.id }).from(products).where(eq(products.skuCode, "ACS-135"));
    const { formulas } = await import("@/db/schema");
    const [f] = await db.select().from(formulas).where(eq(formulas.productId, other.id)).limit(1);
    if (f) await expectCode(linkRecipeToRequest(planner, { requestId: reqId, formulaId: f.id }), "validation");
  });

  it("made ready, then done only when the product is active", async () => {
    await changeProductRequest(planner, { requestId: reqId, to: "product_made_ready" });
    await expectCode(changeProductRequest(w.sales, { requestId: reqId, to: "done" }), "state");
    const v = await getProductRequest(w.sales, reqId);
    await changeProductStatus(planner, { id: v.request.productId!, status: "active", reason: "Approved after the sample (test)" });
    await changeProductRequest(w.sales, { requestId: reqId, to: "done" });
    const p = await getPortalProductRequest(joy, reqId);
    expect(p.statusLabel).toBe("Ready to order");
    expect(p.productName).toBe("Lavender Bath Bar 100 g");
  });

  it("every move is in the history and the audit trail with who and why", async () => {
    const v = await getProductRequest(w.sales, reqId);
    expect(v.history.map((h) => h.to)).toEqual(["new", "being_looked_at", "price_offer_sent", "sample_being_made", "sample_sent", "sample_being_made", "sample_sent", "sample_ok", "product_made_ready", "done"]);
    const evs = await db.select().from(auditEvents).where(and(eq(auditEvents.entityId, reqId), eq(auditEvents.action, "sales.product_request.status_changed")));
    expect(evs).toHaveLength(9);
    expect(evs.find((e) => (e.after as { to: string }).to === "sample_being_made" && e.actorLabel?.startsWith("portal_user:"))).toBeTruthy();
    expect(evs.every((e) => e.siteId === w.nfd.id)).toBe(true);
    await expectCode(changeProductRequest(w.sales, { requestId: reqId, to: "declined", reason: "Too late" }), "state");
  });
});

describe("messages, declines, withdrawals and requests entered by staff", () => {
  let phoneId: string;
  it("sales enters a request for a customer who phoned (needs the channel)", async () => {
    await expectCode(createProductRequest(w.sales, { customerId: w.mabuhayId, ...ASK, title: "Cocoa body cream", productKind: "cream", channel: "" }), "validation");
    const r = await createProductRequest(w.sales, { customerId: w.mabuhayId, ...ASK, title: "Cocoa body cream", productKind: "cream", channel: "phone", contactName: "Joy (buyer)" });
    phoneId = r.id;
    const [row] = await db.select().from(productRequests).where(eq(productRequests.id, r.id));
    expect(row.origin).toBe("staff");
    expect(row.siteId).toBe(w.sales.currentSiteId);
    // The customer's company sees it, marked as written by Bryel's Care.
    const v = await getPortalProductRequest(joy, r.id);
    expect(v.askedBy).toMatch(/Bryel's Care/);
    await expectCode(createProductRequest(w.warehouse, { customerId: w.mabuhayId, ...ASK, channel: "phone" }), "forbidden");
  });

  it("an internal note stays inside; a message to the customer and the customer's answer are seen by both", async () => {
    await addProductRequestMessage(w.sales, { requestId: phoneId, body: "Check cocoa butter supply first (internal).", toCustomer: false });
    await addProductRequestMessage(w.sales, { requestId: phoneId, body: "Which size do you want?", toCustomer: true });
    await answerPortalProductRequest(joy, phoneId, { action: "message", body: "200 mL jar please." });
    const cust = await getPortalProductRequest(joy, phoneId);
    expect(cust.messages.map((m) => m.body)).toEqual(["Which size do you want?", "200 mL jar please."]);
    expect(cust.messages[0].from).toBe("Bryel's Care");
    const staff = await getProductRequest(w.sales, phoneId);
    expect(staff.messages.map((m) => m.body)).toEqual(["Check cocoa butter supply first (internal).", "Which size do you want?", "200 mL jar please."]);
    expect(staff.messages[0].internal).toBe(true);
    // Production may leave an internal note, never a message to the customer.
    await addProductRequestMessage(planner, { requestId: phoneId, body: "We can do 200 mL jars.", toCustomer: false });
    await expectCode(addProductRequestMessage(planner, { requestId: phoneId, body: "Hi!", toCustomer: true }), "forbidden");
  });

  it("an internal file is not shown to the customer", async () => {
    const f = await attachProductRequestFile(w.sales, { requestId: phoneId, fileKind: "other", fileName: "costing.pdf", declaredType: "application/pdf", bytes: Uint8Array.from(Buffer.from("%PDF-1.4\n%internal\n")), idempotencyKey: "staff-file-0001", visibleToCustomer: false });
    expect((await getPortalProductRequest(joy, phoneId)).files.map((x) => x.id)).not.toContain(f.fileId);
    await expectCode(portalProductRequestFile(joy, phoneId, f.fileId), "not_found");
  });

  it("declining needs a reason (void permission); the customer reads it", async () => {
    await expectCode(changeProductRequest(w.sales, { requestId: phoneId, to: "declined" }), "validation");
    await expectCode(changeProductRequest(planner, { requestId: phoneId, to: "declined", reason: "We cannot get cocoa butter" }), "forbidden");
    await changeProductRequest(w.sales, { requestId: phoneId, to: "declined", reason: "We cannot buy cocoa butter of the right quality now." });
    const v = await getPortalProductRequest(joy, phoneId);
    expect(v.statusLabel).toBe("We cannot make it");
    expect(v.closedReason).toMatch(/cocoa butter/);
    await expectCode(answerPortalProductRequest(joy, phoneId, { action: "message", body: "Hi" }), "state");
  });

  it("the customer withdraws a new request", async () => {
    const r = await askForNewProduct(joy, { ...ASK, title: "Mint foot cream", productKind: "cream" });
    await answerPortalProductRequest(joy, r.id, { action: "withdraw", body: "We found another supplier." });
    expect(await statusOf(r.id)).toBe("withdrawn");
    expect((await getPortalProductRequest(joy, r.id)).statusLabel).toBe("You took it back");
  });

  it("the open list leaves done, declined and withdrawn requests out", async () => {
    const open = await listProductRequests(w.sales, { status: "open" });
    expect(open.map((r) => r.id)).not.toContain(phoneId);
    expect(open.map((r) => r.id)).not.toContain(reqId);
    const all = await listProductRequests(w.sales, { status: "all" });
    expect(all.map((r) => r.id)).toEqual(expect.arrayContaining([reqId, phoneId]));
    void linkProductToRequest;
  });
});
