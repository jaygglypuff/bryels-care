/**
 * ADR-139 (owner 2026-11-28 "I do not see log in for clients"): the way in for customers and the portal QA round.
 *
 *   - the wrong door: a customer who signs in on the staff page, or staff on the customer page, gets a plain
 *     message that names the right page; only when the password is right for the other kind of account (no
 *     account enumeration), without counting a failed sign-in, without a session of either kind;
 *   - invoices and the statement of account in the portal: posted invoices of the customer only (never drafts,
 *     never another customer's), an allow-listed customer copy, 404 for foreign ids;
 *   - a viewer sees documents but cannot order; staff and portal sessions never cross;
 *   - the owner sees who has portal access (sales.portal_user.view) but cannot invite (sales.portal_user.admin).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { customers, invoices, portalSessions, portalUsers, sessions, users } from "@/db/schema";
import { validateSessionToken } from "@/lib/auth/session-store";
import { signInWithPassword } from "@/modules/identity";
import {
  buildPortalContext,
  changePortalUser,
  getPortalAccess,
  sendPortalPasswordLink,
  getPortalDocument,
  getPortalOrder,
  invitePortalUser,
  listPortalDocuments,
  listPortalOrders,
  placePortalOrder,
  portalDeliveryChoices,
  signInPortal,
  type PortalAuthContext,
} from "@/modules/portal";
import { resetTestDatabase } from "../../support/db";
import { expectCode } from "../../support/kit";
import { inDays, productId } from "../../support/w3d";
import { PW, loadW4b, shipNfdOrder, stockUp } from "../../support/w4b";
import { approveInvoice, createInvoiceFromShipment, issueInvoice, submitInvoice } from "@/modules/finance";
import { loadW4e, nextIp, portalSignIn, portalUserByEmail, type W4e } from "../../support/w4e";

let w: W4e;
let joy: PortalAuthContext; // Mabuhay buyer
let ramil: PortalAuthContext; // Mabuhay viewer
let carla: PortalAuthContext; // Salon Amihan buyer
let invoiceId: string; // Mabuhay's posted invoice
let invoiceNumber: string;
let draftInvoiceId: string; // Mabuhay's draft (never shown)

beforeAll(async () => {
  await resetTestDatabase();
  w = await loadW4e();
  // Two deliveries to Mabuhay through the real services: one invoiced and saved to the books, one invoice still a draft.
  const f = await loadW4b();
  await stockUp(f);
  const a = await shipNfdOrder(f, "CUS-003", [{ sku: "ACS-135", qty: "24", price: "72.50" }]);
  const made = await createInvoiceFromShipment(f.sales, { shipmentId: a.shipment.id });
  invoiceId = made.invoiceId;
  await submitInvoice(f.sales, invoiceId);
  await approveInvoice(f.finance2, invoiceId);
  invoiceNumber = (await issueInvoice(f.finance2, invoiceId, { password: PW })).invoiceNumber!;
  const b = await shipNfdOrder(f, "CUS-003", [{ sku: "GBS-135", qty: "12", price: "70" }]);
  draftInvoiceId = (await createInvoiceFromShipment(f.sales, { shipmentId: b.shipment.id })).invoiceId;
  joy = (await portalSignIn("portal.mabuhay@bryels-care.test")).ctx;
  ramil = (await portalSignIn("portal.mabuhay.viewer@bryels-care.test")).ctx;
  carla = (await portalSignIn("portal.salon@bryels-care.test")).ctx;
}, 300_000);

const staffSessionCount = async (userId: string) => (await db.select().from(sessions).where(eq(sessions.userId, userId))).length;
const portalSessionCount = async (portalUserId: string) => (await db.select().from(portalSessions).where(eq(portalSessions.portalUserId, portalUserId))).length;

describe("the wrong door: plain words, no session, no lockout count", () => {
  it("a customer's email and password on the staff sign-in page say: use the customer sign-in", async () => {
    const before = await portalUserByEmail("portal.salon@bryels-care.test");
    const sessionsBefore = await portalSessionCount(before.id);
    const r = await signInWithPassword({ email: "portal.salon@bryels-care.test", password: "demo1234" });
    expect(r.kind).toBe("failed");
    expect(r.kind === "failed" && r.wrongDoor).toBe("portal");
    expect(r.kind === "failed" && r.message).toMatch(/customer account/i);
    expect(r.kind === "failed" && r.message).toMatch(/customer sign-in/i);
    const after = await portalUserByEmail("portal.salon@bryels-care.test");
    expect(after.failedLoginCount).toBe(before.failedLoginCount);
    expect(await portalSessionCount(before.id)).toBe(sessionsBefore);
  });

  it("the same customer email with a wrong password gets the usual answer (nothing is given away)", async () => {
    const r = await signInWithPassword({ email: "portal.salon@bryels-care.test", password: "not-the-password-1" });
    expect(r).toEqual({ kind: "failed", message: "Email or password is incorrect." });
    const r2 = await signInWithPassword({ email: "nobody.at.all@bryels-care.test", password: "demo1234" });
    expect(r2).toEqual({ kind: "failed", message: "Email or password is incorrect." });
  });

  it("a staff email and password on the customer page say: use the staff sign-in; the staff account is untouched", async () => {
    const [staff] = await db.select().from(users).where(eq(users.email, "sales@bryels-care.test"));
    const staffSessions = await staffSessionCount(staff.id);
    const r = await signInPortal({ email: "sales@bryels-care.test", password: "demo1234", ip: nextIp() });
    expect(r.kind).toBe("failed");
    expect(r.kind === "failed" && r.wrongDoor).toBe("staff");
    expect(r.kind === "failed" && r.message).toMatch(/staff account/i);
    expect(r.kind === "failed" && r.message).toMatch(/staff sign-in/i);
    const [again] = await db.select().from(users).where(eq(users.id, staff.id));
    expect(again.failedLoginCount).toBe(staff.failedLoginCount);
    expect(again.status).toBe(staff.status);
    expect(await staffSessionCount(staff.id)).toBe(staffSessions);
    const wrong = await signInPortal({ email: "sales@bryels-care.test", password: "not-the-password-1", ip: nextIp() });
    expect(wrong).toEqual({ kind: "failed", message: "Email or password is incorrect." });
  });

  it("a portal sign-in token never opens a staff session and a staff token never opens the portal", async () => {
    const { token } = await portalSignIn("portal.mabuhay@bryels-care.test");
    expect(await validateSessionToken(token)).toBeNull();
    const ok = await signInWithPassword({ email: "sales@bryels-care.test", password: "demo1234" });
    expect(ok.kind).toBe("ok");
    expect(await buildPortalContext(ok.kind === "ok" ? ok.token : null)).toBeNull();
  });
});

describe("invoices and the statement of account in the portal", () => {
  it("the customer sees its own posted invoice and today's statement, never a draft", async () => {
    const docs = await listPortalDocuments(joy);
    const inv = docs.filter((d) => d.kind === "invoice");
    expect(inv.map((d) => d.id)).toEqual([invoiceId]);
    expect(inv[0].title).toBe(`Invoice ${invoiceNumber}`);
    expect(docs.some((d) => d.kind === "statement")).toBe(true);
    expect(docs.some((d) => d.id === draftInvoiceId)).toBe(false);
    // The viewer of the same company sees the same papers.
    expect((await listPortalDocuments(ramil)).filter((d) => d.kind === "invoice").map((d) => d.id)).toEqual([invoiceId]);
    // Another customer sees none of it.
    const other = await listPortalDocuments(carla);
    expect(other.some((d) => d.id === invoiceId || d.id === w.mabuhayId)).toBe(false);
  });

  it("the invoice copy shows the money and what is still to pay, and no internal fields", async () => {
    const v = await getPortalDocument(joy, "invoice", invoiceId);
    expect(v.kindLabel).toBe("Invoice");
    const facts = Object.fromEntries(v.facts);
    expect(facts["Pay by"]).toBeTruthy();
    expect(v.totals.map(([k]) => k)).toEqual(expect.arrayContaining(["Total", "Paid", "Still to pay"]));
    expect(v.totals.find(([k]) => k === "Still to pay")?.[1]).toBe(v.totals.find(([k]) => k === "Total")?.[1]);
    expect(v.rows.length).toBe(1);
    const text = JSON.stringify(v);
    for (const internal of ["approvalNote", "postedBy", "voidReason", "idempotency", "taxConfigurationRef"]) expect(text).not.toContain(internal);
    expect(v.notes.join(" ")).toMatch(/copy for your records/i);
  });

  it("the statement lists the open invoices of the customer with the amount still to pay", async () => {
    const st = (await listPortalDocuments(joy)).find((d) => d.kind === "statement")!;
    expect(st.id).toBe(w.mabuhayId);
    const v = await getPortalDocument(joy, "statement", st.id);
    expect(v.rows.some((r) => r.includes(invoiceNumber))).toBe(true);
    expect(v.rows).toHaveLength(1); // the draft is not on it
    expect(v.totals.at(-1)?.[0]).toBe("Still to pay");
  });

  it("authz.portal.tenant_isolation: another customer's invoice, statement or a draft is not found", async () => {
    await expectCode(getPortalDocument(carla, "invoice", invoiceId), "not_found");
    await expectCode(getPortalDocument(carla, "statement", w.mabuhayId), "not_found");
    await expectCode(getPortalDocument(joy, "statement", w.salonId), "not_found");
    await expectCode(getPortalDocument(joy, "invoice", draftInvoiceId), "not_found");
    await expectCode(getPortalDocument(joy, "statement", "not-a-uuid"), "not_found");
  });

  it("the order page links the invoice of its delivery", async () => {
    const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    const o = await getPortalOrder(joy, inv.salesOrderId);
    expect(o.invoices.map((i) => i.number)).toEqual([invoiceNumber]);
    expect(o.invoices[0].href).toBe(`/portal/documents/invoice/${invoiceId}`);
    await expectCode(getPortalOrder(carla, inv.salesOrderId), "not_found");
  });
});

describe("viewer, delivery address and the owner", () => {
  it("a viewer sees orders and documents but cannot order", async () => {
    expect((await listPortalOrders(ramil)).length).toBeGreaterThan(0);
    await listPortalDocuments(ramil);
    const acs = await productId("ACS-135");
    await expectCode(placePortalOrder(ramil, { lines: [{ productId: acs, qty: "24" }], requestedDeliveryOn: inDays(10) }), "forbidden");
  });

  it("the order form always says where the goods go: the saved addresses, else the customer's delivery address", async () => {
    const d = await portalDeliveryChoices(joy);
    expect(d.addresses.length + (d.fallbackText ? 1 : 0)).toBeGreaterThan(0);
    // A customer without saved addresses still sees its delivery address in words.
    const [salon] = await db.select().from(customers).where(eq(customers.id, w.salonId));
    const c = await portalDeliveryChoices(carla);
    if (c.addresses.length === 0) expect(c.fallbackText).toBe(salon.shipToAddress);
  });

  it("the owner sees the people with portal access but cannot invite or change them", async () => {
    const v = await getPortalAccess(w.owner, w.mabuhayId);
    expect(v.users?.map((u) => u.email)).toContain("portal.mabuhay@bryels-care.test");
    expect("canAdminUsers" in v && v.canAdminUsers).toBe(false);
    await expectCode(invitePortalUser(w.owner, w.mabuhayTenantId, { email: "portal.owner.try@bryels-care.test", displayName: "Owner Try", portalRole: "portal_buyer" }), "forbidden");
  });

  it("a forgotten password: the portal admin sends a password link; the old password stops, the link sets a new one", async () => {
    const email = "portal.salon@bryels-care.test";
    const u = await portalUserByEmail(email);
    const { token: oldToken } = await portalSignIn(email);
    // Only sales.portal_user.admin at the tenant's site, with a fresh step-up.
    await expectCode(sendPortalPasswordLink(w.salesNoReauth, u.id), "forbidden");
    await expectCode(sendPortalPasswordLink(w.owner, u.id), "forbidden");
    await expectCode(sendPortalPasswordLink(w.portalAdminRvs, u.id), "not_found");
    await expectCode(sendPortalPasswordLink(w.portalAdminNoReauth, u.id), "reauth_required");
    const prev = process.env.EMAIL_PROVIDER;
    process.env.EMAIL_PROVIDER = "outbox";
    try {
      const d = await sendPortalPasswordLink(w.portalAdmin, u.id);
      expect(d.status).toBe("captured");
      expect(d.manualLink).toMatch(/\/portal\/invite#token=/);
    } finally {
      process.env.EMAIL_PROVIDER = prev;
    }
    const after = await portalUserByEmail(email);
    expect(after.status).toBe("invited");
    expect(await buildPortalContext(oldToken)).toBeNull(); // signed out everywhere
    expect((await signInPortal({ email, password: "demo1234", ip: nextIp() })).kind).toBe("failed");
    const { acceptAndSignIn } = await import("../../support/w4e");
    const { ctx } = await acceptAndSignIn(email, "a brand new sentence 2026");
    expect(ctx.customerId).toBe(w.salonId);
    // A suspended person gets no link (reactivate first).
    await changePortalUser(w.portalAdmin, u.id, "suspend", "Left the company (test)");
    await expectCode(sendPortalPasswordLink(w.portalAdmin, u.id), "state");
  });

  it("a suspended portal user's session ends at once (the context is null)", async () => {
    const { token, ctx } = await portalSignIn("portal.mabuhay.viewer@bryels-care.test");
    await db.update(portalUsers).set({ status: "suspended" }).where(eq(portalUsers.id, ctx.portalUserId));
    expect(await buildPortalContext(token)).toBeNull();
    await db.update(portalUsers).set({ status: "active" }).where(eq(portalUsers.id, ctx.portalUserId));
  });
});
