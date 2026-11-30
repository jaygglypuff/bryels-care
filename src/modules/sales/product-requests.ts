import "server-only";
import { restrictNewProductToCustomerInTx } from "./product-customers";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { db, type Tx } from "@/db/client";
import {
  auditEvents,
  customerPortalTenants,
  customers,
  fileAttachments,
  formulas,
  portalUsers,
  productRequestChecks,
  productRequestFiles,
  productRequestMessages,
  productRequestTransitions,
  productRequests,
  products,
  quotes,
  sites,
  users,
} from "@/db/schema";
import { PRODUCT_REQUEST_CHANNELS, PRODUCT_REQUEST_FILE_KINDS, PRODUCT_REQUEST_KINDS, PRODUCT_REQUEST_STATUSES } from "@/db/schema/product-requests";
import { audit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { systemActorId } from "@/lib/auth/system";
import { appUrl } from "@/lib/auth/tokens";
import { sendEmail } from "@/lib/email";
import { DomainError } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import type { Permission } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { objectKey, requireStorage, storageFor, validateUpload } from "@/lib/storage";
import { createProduct } from "@/modules/masterdata";
import { canSeePrices } from "./crm-support";
import {
  PRODUCT_REQUEST_CUSTOMER_LABEL,
  PRODUCT_REQUEST_CUSTOMER_NEXT,
  PRODUCT_REQUEST_STAFF_NEXT,
  PRODUCT_REQUEST_STATUS_LABEL,
  PRODUCTION_ATTENTION,
  SALES_ATTENTION,
  isFinalRequest,
  moveOf,
  openRequiredChecks,
  type ProductRequestActor,
  type ProductRequestStatus,
} from "./product-request-rules";

/**
 * ADR-145 "Ask for a new product": the service behind the staff pages (Sell › New product requests) and the customer
 * portal (src/modules/portal/product-requests.ts calls the `customer…` functions below with a `PortalRequestActor`
 * built from its PortalAuthContext; this module never sees the portal context type).
 *
 * Rules:
 *   - every staff function takes the AuthContext first, checks the permission and the request's site (a request at
 *     another site is "not found"); the portal side is scoped by the customer id of the session, never by an id the
 *     browser sends;
 *   - every status change goes through the transition table (`product-request-rules.ts`), locks the request row, writes
 *     a `product_request_transitions` row and the audit event `sales.product_request.status_changed` with the actor,
 *     the site, the reason and before/after, in one transaction;
 *   - prices (the customer's target price and the offer) are masked without `sales.price_list.view`;
 *   - the regulatory/QA checklist is copied from the setting `sales.product_request.checklist` (an example list for QA
 *     to confirm, A-NPR-05); nothing about which checks a cosmetic needs is decided in code;
 *   - the product is made through the product master service (`createProduct`, a draft) and becomes active through its
 *     own approval (`changeProductStatus`); "done" waits for it;
 *   - the customer is told by the existing email path (`sendEmail`, template `portal.product_request.update`) after
 *     the transaction commits; a failed email never undoes the change.
 */

export type ProductRequestRow = typeof productRequests.$inferSelect;

/** The customer side of a request, built by the portal module from its session (no internal user, no sites). */
export type PortalRequestActor = {
  kind: "portal";
  organizationId: string;
  portalUserId: string;
  tenantId: string;
  customerId: string;
  fulfilmentSiteId: string;
  displayName: string;
  correlationId: string | null;
};

const EDIT: Permission = "sales.product_request.edit";
const VIEW: Permission = "sales.product_request.view";
const VOID: Permission = "sales.product_request.void";
const APPROVE: Permission = "sales.product_request.approve";
const SAMPLE: Permission = "masterdata.formula.edit";
const MAX_FILES = 10;
const NOT_FOUND = "This new product request does not exist or is not at one of your sites.";

/* ------------------------------------------------------------------ input */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
const manilaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const optText = (max: number, msg: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ?? "").trim())
    .refine((v) => v.length <= max, msg)
    .transform((v) => v || null);

const AskShape = {
  productKind: z.string().refine((v) => (PRODUCT_REQUEST_KINDS as readonly string[]).includes(v), "Choose what it is: soap, lotion, cream or other."),
  kindOther: optText(60, "Say what it is in at most 60 letters."),
  title: z
    .string({ message: "Give it a short name, like \"Lavender bath bar\"." })
    .trim()
    .min(2, "Give it a short name, like \"Lavender bath bar\".")
    .max(120, "Keep the name under 120 letters."),
  description: z
    .string({ message: "Tell us what it is and what it is for." })
    .trim()
    .min(5, "Tell us what it is and what it is for (a few words at least).")
    .max(2000, "Keep the description under 2,000 letters."),
  sizePackaging: optText(200, "Keep the size and packaging under 200 letters."),
  wishes: optText(500, "Keep the wishes under 500 letters."),
  qtyPieces: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim().replace(/,/g, ""))
    .refine((v) => /^\d{1,8}$/.test(v) && Number(v) >= 1, "Type how many pieces, a whole number like 1000.")
    .transform((v) => Number(v)),
  wantedBy: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ?? "").trim() || null)
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose the day you need it."),
  targetUnitPrice: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v) => (v === null || v === undefined ? "" : String(v).trim().replace(/[₱,\s]/g, "")))
    .refine((v) => v === "" || (/^\d{1,10}(\.\d{1,2})?$/.test(v) && new Decimal(v).gt(0)), "Type the price per piece in pesos, like 55.00, or leave it empty.")
    .transform((v) => (v ? new Decimal(v).toFixed(2) : null)),
};
const AskInput = z.object(AskShape).strict();
export type ProductRequestAskInput = {
  productKind: string;
  kindOther?: string | null;
  title: string;
  description: string;
  sizePackaging?: string | null;
  wishes?: string | null;
  qtyPieces: string | number;
  wantedBy?: string | null;
  targetUnitPrice?: string | number | null;
};

const StaffCreateInput = z
  .object({
    ...AskShape,
    customerId: z.string().regex(UUID_RE, "Choose the customer."),
    channel: z.string().refine((v) => (PRODUCT_REQUEST_CHANNELS as readonly string[]).includes(v), "Say how the customer asked (phone, email, visit, message)."),
    contactName: optText(120, "Keep the name under 120 letters."),
  })
  .strict();
export type ProductRequestCreateInput = ProductRequestAskInput & { customerId: string; channel: string; contactName?: string | null };

function parse<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.output<T> {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fieldErrors: Record<string, string> = {};
  for (const i of r.error.issues) fieldErrors[i.path.join(".") || "form"] ??= i.message;
  throw new DomainError("validation", Object.values(fieldErrors)[0] ?? "Check the highlighted fields.", { fieldErrors });
}

function checkAsk(v: z.output<typeof AskInput>, now?: Date) {
  const fe: Record<string, string> = {};
  if (v.productKind === "other" && !v.kindOther) fe.kindOther = "Say what it is (for example: shampoo bar, lip balm).";
  if (v.wantedBy && v.wantedBy < manilaToday(now)) fe.wantedBy = "Choose today or a later day.";
  if (Object.keys(fe).length) throw new DomainError("validation", Object.values(fe)[0], { fieldErrors: fe });
  return { ...v, kindOther: v.productKind === "other" ? v.kindOther : null };
}

/* ------------------------------------------------------------------ audit and history */

type Actor = { kind: "staff"; ctx: AuthContext } | PortalRequestActor;
const orgOf = (a: Actor) => (a.kind === "staff" ? a.ctx.organizationId : a.organizationId);

async function writeAudit(
  tx: Tx,
  a: Actor,
  e: { action: `${string}.${string}.${string}`; entityId: string; entityNumber: string; siteId: string; reason?: string | null; before?: unknown; after?: unknown },
) {
  if (a.kind === "staff") {
    await audit(tx, a.ctx, { ...e, entityType: "product_request" });
    return;
  }
  // Portal users are not internal users: actor_id stays null and the label names the portal user (as portal orders).
  await tx.insert(auditEvents).values({
    organizationId: a.organizationId,
    siteId: e.siteId,
    actorId: null,
    actorLabel: `portal_user:${a.portalUserId}`,
    action: e.action,
    entityType: "product_request",
    entityId: e.entityId,
    entityNumber: e.entityNumber,
    reason: e.reason ?? null,
    before: (e.before as object) ?? null,
    after: (e.after as object) ?? null,
    correlationId: a.correlationId && isUuid(a.correlationId) ? a.correlationId : null,
  });
}

async function logMove(tx: Tx, a: Actor, r: ProductRequestRow, from: string | null, to: ProductRequestStatus, reason: string | null, onBehalf = false) {
  await tx.insert(productRequestTransitions).values({
    organizationId: r.organizationId,
    requestId: r.id,
    fromStatus: from,
    toStatus: to,
    reason,
    actorUserId: a.kind === "staff" ? a.ctx.userId : null,
    actorPortalUserId: a.kind === "portal" ? a.portalUserId : null,
    onBehalfOfCustomer: onBehalf,
  });
}

/* ------------------------------------------------------------------ create */

async function insertRequest(
  tx: Tx,
  a: Actor,
  v: ReturnType<typeof checkAsk>,
  head: { siteId: string; customerId: string; tenantId: string | null; origin: "portal" | "staff"; channel: string | null; contactName: string | null; key: string | null },
) {
  const organizationId = orgOf(a);
  const requestNumber = await nextNumber(tx, organizationId, "NPR");
  const [r] = await tx
    .insert(productRequests)
    .values({
      organizationId,
      siteId: head.siteId,
      requestNumber,
      customerId: head.customerId,
      portalTenantId: head.tenantId,
      status: "new",
      productKind: v.productKind,
      kindOther: v.kindOther,
      title: v.title,
      description: v.description,
      sizePackaging: v.sizePackaging,
      wishes: v.wishes,
      qtyPieces: v.qtyPieces,
      wantedBy: v.wantedBy,
      targetUnitPrice: v.targetUnitPrice,
      origin: head.origin,
      requestedByPortalUserId: a.kind === "portal" ? a.portalUserId : null,
      createdBy: a.kind === "staff" ? a.ctx.userId : null,
      channel: head.channel,
      contactName: head.contactName,
      idempotencyKey: head.key,
    })
    .returning();
  // The QA/regulatory checklist: an editable example list (setting), copied so later changes do not rewrite old requests.
  const list = await getSetting(tx, organizationId, "sales.product_request.checklist");
  if (list.length) await tx.insert(productRequestChecks).values(list.map((c, i) => ({ organizationId, requestId: r.id, lineNo: i + 1, code: c.code, label: c.label, required: c.required })));
  await logMove(tx, a, r, null, "new", null);
  await writeAudit(tx, a, {
    action: "sales.product_request.created",
    entityId: r.id,
    entityNumber: requestNumber,
    siteId: r.siteId,
    after: { origin: head.origin, customerId: head.customerId, productKind: v.productKind, title: v.title, qtyPieces: v.qtyPieces, wantedBy: v.wantedBy, targetUnitPrice: v.targetUnitPrice, channel: head.channel, checklist: list.map((c) => c.code) },
  });
  return r;
}

async function replayed(tx: Tx, organizationId: string, key: string | null) {
  if (!key) return null;
  const [r] = await tx.select().from(productRequests).where(and(eq(productRequests.organizationId, organizationId), eq(productRequests.idempotencyKey, key))).limit(1);
  return r ?? null;
}

const uniqueViolation = (e: unknown) => (e as { code?: string; cause?: { code?: string } })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";

/** Sales enters a request for a customer who asked by phone, email, a visit or a message. */
export async function createProductRequest(ctx: AuthContext, raw: ProductRequestCreateInput, opts: { idempotencyKey?: string | null; now?: Date } = {}) {
  ctx.require("sales.product_request.create");
  ctx.requireAt("sales.product_request.create", ctx.currentSiteId);
  const p = parse(StaffCreateInput, raw);
  const { customerId, channel, contactName, ...ask } = p;
  const v = checkAsk(ask, opts.now);
  const key = opts.idempotencyKey ? `staff:${ctx.userId}:${String(opts.idempotencyKey).slice(0, 100)}` : null;
  const run = () =>
    db.transaction(async (tx) => {
      const again = await replayed(tx, ctx.organizationId, key);
      if (again) return { id: again.id, requestNumber: again.requestNumber, replayed: true };
      const [c] = await tx.select({ id: customers.id, status: customers.status }).from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, ctx.organizationId))).limit(1);
      if (!c) throw new DomainError("validation", "Choose the customer.", { fieldErrors: { customerId: "Choose the customer." } });
      if (c.status === "inactive") throw new DomainError("validation", "This customer is marked as not buying any more.", { fieldErrors: { customerId: "This customer is marked as not buying any more." } });
      const [tenant] = await tx.select({ id: customerPortalTenants.id }).from(customerPortalTenants).where(eq(customerPortalTenants.customerId, customerId)).limit(1);
      const r = await insertRequest(tx, { kind: "staff", ctx }, v, { siteId: ctx.currentSiteId, customerId, tenantId: tenant?.id ?? null, origin: "staff", channel, contactName, key });
      return { id: r.id, requestNumber: r.requestNumber, replayed: false };
    });
  return run().catch(async (e) => {
    if (key && uniqueViolation(e)) {
      const again = await replayed(db as unknown as Tx, ctx.organizationId, key);
      if (again) return { id: again.id, requestNumber: again.requestNumber, replayed: true };
    }
    throw e;
  });
}

/** The customer asks in the portal (the portal module checks the capability, the tenant and the limits first). */
export async function customerAskForProduct(a: PortalRequestActor, raw: ProductRequestAskInput, opts: { idempotencyKey?: string | null; now?: Date } = {}) {
  const v = checkAsk(parse(AskInput, raw), opts.now);
  const key = opts.idempotencyKey ? `portal:${a.portalUserId}:${String(opts.idempotencyKey).slice(0, 100)}` : null;
  const run = () =>
    db.transaction(async (tx) => {
      const again = await replayed(tx, a.organizationId, key);
      if (again) return { id: again.id, requestNumber: again.requestNumber, status: again.status, replayed: true };
      const [tenant] = await tx.select().from(customerPortalTenants).where(eq(customerPortalTenants.id, a.tenantId)).for("share").limit(1);
      if (!tenant || tenant.status !== "active" || tenant.customerId !== a.customerId) throw new DomainError("unauthenticated", "Portal access for your company is paused. Sign in again or contact Bryel's Care.");
      const r = await insertRequest(tx, a, v, { siteId: tenant.siteId, customerId: a.customerId, tenantId: tenant.id, origin: "portal", channel: null, contactName: null, key });
      return { id: r.id, requestNumber: r.requestNumber, status: r.status, replayed: false };
    });
  const out = await run().catch(async (e) => {
    if (key && uniqueViolation(e)) {
      const again = await replayed(db as unknown as Tx, a.organizationId, key);
      if (again) return { id: again.id, requestNumber: again.requestNumber, status: again.status, replayed: true };
    }
    throw e;
  });
  return { ...out, statusLabel: PRODUCT_REQUEST_CUSTOMER_LABEL[out.status as ProductRequestStatus] };
}

/* ------------------------------------------------------------------ scope and locks */

async function lockForStaff(tx: Tx, ctx: AuthContext, requestId: string) {
  if (!isUuid(requestId)) throw new DomainError("not_found", NOT_FOUND);
  const sitesIn = ctx.allowedSiteIds.length ? ctx.allowedSiteIds : ["00000000-0000-0000-0000-000000000000"];
  const [r] = await tx
    .select()
    .from(productRequests)
    .where(and(eq(productRequests.id, requestId), eq(productRequests.organizationId, ctx.organizationId), inArray(productRequests.siteId, sitesIn)))
    .for("update")
    .limit(1);
  if (!r) throw new DomainError("not_found", NOT_FOUND);
  return r;
}

async function lockForCustomer(tx: Tx, a: PortalRequestActor, requestId: string) {
  if (!isUuid(requestId)) throw new DomainError("not_found", "This request was not found.");
  const [r] = await tx
    .select()
    .from(productRequests)
    .where(and(eq(productRequests.id, requestId), eq(productRequests.organizationId, a.organizationId), eq(productRequests.customerId, a.customerId)))
    .for("update")
    .limit(1);
  if (!r) throw new DomainError("not_found", "This request was not found.");
  return r;
}

const word = (s: string) => PRODUCT_REQUEST_STATUS_LABEL[s as ProductRequestStatus] ?? s;
function stateError(r: ProductRequestRow, to: string): never {
  throw new DomainError("state", `This request is "${word(r.status)}"; it cannot go to "${word(to)}" now.`, { status: r.status, to });
}

/** Which role a staff member acts in for a move, or the refusal (403 with the permission they lack). */
function staffRoleFor(ctx: AuthContext, r: ProductRequestRow, to: ProductRequestStatus): { as: ProductRequestActor; permission: Permission; onBehalf: boolean } {
  const move = moveOf(r.status, to);
  if (!move) stateError(r, to);
  const options: { as: ProductRequestActor; permission: Permission; onBehalf: boolean }[] = [];
  for (const by of move.by) {
    if (by === "decline") options.push({ as: by, permission: VOID, onBehalf: false });
    if (by === "production") options.push({ as: by, permission: SAMPLE, onBehalf: false });
    if (by === "sales") options.push({ as: by, permission: EDIT, onBehalf: false });
    if (by === "customer") options.push({ as: by, permission: EDIT, onBehalf: true });
  }
  const ok = options.find((o) => ctx.canAt(o.permission, r.siteId));
  if (!ok) {
    const need = options[0].permission;
    throw new DomainError("forbidden", `You do not have permission for this step (${need}).`, { permission: need, siteId: r.siteId });
  }
  ctx.requireAt(ok.permission, r.siteId);
  return ok;
}

/* ------------------------------------------------------------------ status changes */

const OfferInput = z
  .object({
    unitPrice: z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim().replace(/[₱,\s]/g, ""))
      .refine((v) => /^\d{1,10}(\.\d{1,4})?$/.test(v) && new Decimal(v).gt(0), "Type the price per piece, like 58.50."),
    moq: z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim().replace(/,/g, ""))
      .refine((v) => /^\d{1,8}$/.test(v) && Number(v) >= 1, "Type the smallest number of pieces per order, like 500.")
      .transform(Number),
    leadTimeDays: z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim())
      .refine((v) => /^\d{1,3}$/.test(v) && Number(v) <= 365, "Type how many days it takes to make, like 30.")
      .transform(Number),
    note: optText(500, "Keep the note under 500 letters."),
    quoteId: z.union([z.string().regex(UUID_RE), z.literal(""), z.null(), z.undefined()]).transform((v) => v || null),
  })
  .strict();

/** The offer's field errors are named `offer.<field>` (the form's field names). */
function parseOffer(raw: unknown): z.output<typeof OfferInput> {
  try {
    return parse(OfferInput, raw ?? {});
  } catch (e) {
    if (e instanceof DomainError && e.details?.fieldErrors) {
      const fe = Object.fromEntries(Object.entries(e.details.fieldErrors as Record<string, string>).map(([k, v]) => [`offer.${k}`, v]));
      throw new DomainError("validation", e.message, { fieldErrors: fe });
    }
    throw e;
  }
}

export type ProductRequestChangeInput = {
  requestId: string;
  to: ProductRequestStatus;
  reason?: string | null;
  offer?: { unitPrice: string | number; moq: string | number; leadTimeDays: string | number; note?: string | null; quoteId?: string | null };
};

/** The customer is told about these moves (and about staff messages marked for the customer). */
const TELL_CUSTOMER: readonly ProductRequestStatus[] = ["price_offer_sent", "sample_sent", "product_made_ready", "done", "declined"];

async function applyMove(
  tx: Tx,
  a: Actor,
  r: ProductRequestRow,
  to: ProductRequestStatus,
  opts: { reason: string | null; onBehalf: boolean; offer?: z.output<typeof OfferInput>; now: Date },
) {
  const set: Partial<typeof productRequests.$inferInsert> = { status: to, statusChangedAt: opts.now, updatedAt: opts.now };
  if (to === "being_looked_at" && a.kind === "staff" && !r.assignedTo) set.assignedTo = a.ctx.userId;
  if (to === "price_offer_sent" && opts.offer && a.kind === "staff") {
    Object.assign(set, {
      offerUnitPrice: opts.offer.unitPrice,
      offerMoq: opts.offer.moq,
      offerLeadTimeDays: opts.offer.leadTimeDays,
      offerNote: opts.offer.note,
      offerQuoteId: opts.offer.quoteId,
      offeredBy: a.ctx.userId,
      offeredAt: opts.now,
    });
  }
  if (to === "sample_being_made") set.sampleRound = r.sampleRound + 1;
  if (to === "declined" || to === "withdrawn") set.closedReason = opts.reason ?? (to === "withdrawn" ? "Taken back by the customer." : null);
  await tx.update(productRequests).set(set).where(eq(productRequests.id, r.id));
  await logMove(tx, a, r, r.status, to, opts.reason, opts.onBehalf);
  await writeAudit(tx, a, {
    action: "sales.product_request.status_changed",
    entityId: r.id,
    entityNumber: r.requestNumber,
    siteId: r.siteId,
    reason: opts.reason,
    before: { status: r.status, sampleRound: r.sampleRound },
    after: {
      from: r.status,
      to,
      onBehalfOfCustomer: opts.onBehalf,
      ...(set.sampleRound !== undefined ? { sampleRound: set.sampleRound } : {}),
      ...(to === "price_offer_sent" && opts.offer ? { offer: opts.offer } : {}),
    },
  });
}

/** One staff command for every move of the state machine (the page offers only the moves this person may make). */
/** `opts.tellCustomer: false` only for the demo seed (no email to the fictional demo addresses through a real provider). */
export async function changeProductRequest(ctx: AuthContext, input: ProductRequestChangeInput, opts: { now?: Date; tellCustomer?: boolean } = {}) {
  ctx.require(VIEW);
  const to = input.to;
  if (!(PRODUCT_REQUEST_STATUSES as readonly string[]).includes(to)) throw new DomainError("validation", "Choose the next step.");
  const now = opts.now ?? new Date();
  const reason = (input.reason ?? "").trim() || null;
  const result = await db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    const role = staffRoleFor(ctx, r, to);
    let offer: z.output<typeof OfferInput> | undefined;
    if (to === "price_offer_sent") {
      offer = parseOffer(input.offer);
      if (offer.quoteId) {
        const [q] = await tx.select({ id: quotes.id }).from(quotes).where(and(eq(quotes.id, offer.quoteId), eq(quotes.customerId, r.customerId), inArray(quotes.siteId, ctx.allowedSiteIds))).limit(1);
        if (!q) throw new DomainError("validation", "Choose a price offer of this customer.", { fieldErrors: { "offer.quoteId": "Choose a price offer of this customer." } });
      }
    }
    const needReason = (msg: string, min = 3) => {
      if (!reason || reason.length < min) throw new DomainError("validation", msg, { fieldErrors: { reason: msg } });
    };
    if (to === "declined") needReason("Write why Bryel's Care cannot make it (the customer reads this).", 5);
    if (to === "withdrawn") needReason("Write why the customer takes it back.");
    if (to === "being_looked_at" && r.status === "price_offer_sent") needReason("Write what changes in the offer.");
    if (to === "sample_being_made" && r.status === "sample_sent") needReason("Write what the customer wants changed in the sample.");
    if (to === "product_made_ready") await assertReady(tx, r);
    if (to === "done") {
      const [p] = r.productId ? await tx.select({ status: products.status, code: products.skuCode }).from(products).where(eq(products.id, r.productId)).limit(1) : [];
      if (!p || p.status !== "active") throw new DomainError("state", `The product ${p ? p.code + " " : ""}is not active yet. Someone who can edit products makes it active first (Set-up › Products).`, { code: "PRODUCT_NOT_ACTIVE" });
    }
    await applyMove(tx, { kind: "staff", ctx }, r, to, { reason, onBehalf: role.onBehalf, offer, now });
    return { id: r.id, requestNumber: r.requestNumber, status: to };
  });
  if (TELL_CUSTOMER.includes(to) && opts.tellCustomer !== false) await tellCustomer(ctx.organizationId, result.id, { kind: "status", status: to });
  return result;
}

async function assertReady(tx: Tx, r: ProductRequestRow) {
  if (!r.productId) throw new DomainError("state", "Make or link the product first (a draft in the product list).", { code: "NO_PRODUCT" });
  if (await getSetting(tx, r.organizationId, "sales.product_request.block_ready_on_open_checks")) {
    const checks = await tx.select({ label: productRequestChecks.label, required: productRequestChecks.required, status: productRequestChecks.status }).from(productRequestChecks).where(eq(productRequestChecks.requestId, r.id));
    const open = openRequiredChecks(checks);
    if (open.length) throw new DomainError("state", `These required checks are still open: ${open.join("; ")}. QA marks them first.`, { code: "CHECKS_OPEN", open });
  }
}

/* ------------------------------------------------------------------ the customer's answers (portal) */

export type CustomerAction = "message" | "withdraw" | "yes_make_sample" | "sample_ok" | "sample_not_ok";
export const CUSTOMER_ACTIONS: readonly CustomerAction[] = ["message", "withdraw", "yes_make_sample", "sample_ok", "sample_not_ok"];

/** What the customer may do in the portal: write, say yes to the offer, say the sample is OK or not, take it back. */
export async function customerAnswer(a: PortalRequestActor, requestId: string, input: { action: CustomerAction; body?: string | null }, opts: { now?: Date } = {}) {
  if (!CUSTOMER_ACTIONS.includes(input.action)) throw new DomainError("validation", "Choose what you want to do.");
  const body = (input.body ?? "").trim();
  if (body.length > 2000) throw new DomainError("validation", "Keep the message under 2,000 letters.", { fieldErrors: { body: "Keep the message under 2,000 letters." } });
  if ((input.action === "message" || input.action === "sample_not_ok") && body.length < 2) {
    const msg = input.action === "message" ? "Type your message." : "Tell us what to change in the sample.";
    throw new DomainError("validation", msg, { fieldErrors: { body: msg } });
  }
  const now = opts.now ?? new Date();
  const to: ProductRequestStatus | null =
    input.action === "withdraw" ? "withdrawn" : input.action === "yes_make_sample" ? "sample_being_made" : input.action === "sample_ok" ? "sample_ok" : input.action === "sample_not_ok" ? "sample_being_made" : null;
  const out = await db.transaction(async (tx) => {
    const r = await lockForCustomer(tx, a, requestId);
    if (to) {
      const move = moveOf(r.status, to);
      const fits = move?.by.includes("customer") && (input.action !== "yes_make_sample" || r.status === "price_offer_sent") && (input.action !== "sample_not_ok" || r.status === "sample_sent");
      if (!fits) {
        const why: Record<CustomerAction, string> = {
          withdraw: "This request can no longer be taken back here. Please write to your Bryel's Care sales contact.",
          yes_make_sample: "There is no price offer to say yes to right now.",
          sample_ok: "There is no sample to answer right now.",
          sample_not_ok: "There is no sample to answer right now.",
          message: "",
        };
        throw new DomainError("state", why[input.action], { status: r.status });
      }
      await applyMove(tx, a, r, to, { reason: body || null, onBehalf: false, now });
    } else if (isFinalRequest(r.status)) {
      throw new DomainError("state", "This request is finished. For something new, ask for a new product.", { status: r.status });
    }
    if (body) {
      await tx.insert(productRequestMessages).values({ organizationId: r.organizationId, requestId: r.id, authorPortalUserId: a.portalUserId, body, visibleToCustomer: true, createdAt: now });
      if (!to) await writeAudit(tx, a, { action: "sales.product_request.message_added", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, after: { fromCustomer: true, length: body.length } });
    }
    await tx.update(productRequests).set({ updatedAt: now }).where(eq(productRequests.id, r.id));
    return { id: r.id, status: to ?? r.status };
  });
  return { ...out, statusLabel: PRODUCT_REQUEST_CUSTOMER_LABEL[out.status as ProductRequestStatus] };
}

/* ------------------------------------------------------------------ messages, checks, product, recipe */

/** Staff write on a request: a message to the customer (sales) or an internal note (anyone working on it). */
export async function addProductRequestMessage(ctx: AuthContext, input: { requestId: string; body: string; toCustomer: boolean }, opts: { tellCustomer?: boolean } = {}) {
  ctx.require(VIEW);
  const body = (input.body ?? "").trim();
  if (body.length < 1 || body.length > 2000) throw new DomainError("validation", "Type the message (at most 2,000 letters).", { fieldErrors: { body: "Type the message (at most 2,000 letters)." } });
  const out = await db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    if (input.toCustomer) {
      ctx.requireAt(EDIT, r.siteId);
      if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished; the customer no longer follows it here.");
    } else if (!([EDIT, APPROVE, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId))) {
      throw new DomainError("forbidden", `You do not have permission to write on this request (${EDIT}).`, { permission: EDIT, siteId: r.siteId });
    }
    await tx.insert(productRequestMessages).values({ organizationId: r.organizationId, requestId: r.id, authorUserId: ctx.userId, body, visibleToCustomer: input.toCustomer });
    await tx.update(productRequests).set({ updatedAt: new Date() }).where(eq(productRequests.id, r.id));
    await audit(tx, ctx, { action: "sales.product_request.message_added", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, after: { toCustomer: input.toCustomer, length: body.length } });
    return { id: r.id };
  });
  if (input.toCustomer && opts.tellCustomer !== false) await tellCustomer(ctx.organizationId, out.id, { kind: "message" });
  return out;
}

/** QA/regulatory marks a checklist item done, not needed (with why) or open again. */
export async function decideProductRequestCheck(ctx: AuthContext, input: { requestId: string; checkId: string; status: "done" | "not_needed" | "open"; note?: string | null }) {
  ctx.require(APPROVE);
  if (!["done", "not_needed", "open"].includes(input.status)) throw new DomainError("validation", "Choose done, not needed or open.");
  const note = (input.note ?? "").trim() || null;
  if (input.status === "not_needed" && (!note || note.length < 5)) throw new DomainError("validation", "Write why this check is not needed.", { fieldErrors: { note: "Write why this check is not needed." } });
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    ctx.requireAt(APPROVE, r.siteId);
    if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished; its checks are kept as they are.");
    if (!isUuid(input.checkId)) throw new DomainError("not_found", "Check not found on this request.");
    const [c] = await tx.select().from(productRequestChecks).where(and(eq(productRequestChecks.id, input.checkId), eq(productRequestChecks.requestId, r.id))).for("update").limit(1);
    if (!c) throw new DomainError("not_found", "Check not found on this request.");
    const open = input.status === "open";
    await tx
      .update(productRequestChecks)
      .set({ status: input.status, note: open ? c.note : note, decidedBy: open ? null : ctx.userId, decidedAt: open ? null : new Date() })
      .where(eq(productRequestChecks.id, c.id));
    await audit(tx, ctx, { action: "sales.product_request.check_decided", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, reason: note, before: { check: c.code, status: c.status }, after: { check: c.code, label: c.label, status: input.status } });
    return { id: c.id, status: input.status };
  });
}

/** QA adds an item to one request's checklist (the default list itself is the setting). */
export async function addProductRequestCheck(ctx: AuthContext, input: { requestId: string; label: string; required: boolean }) {
  ctx.require(APPROVE);
  const label = (input.label ?? "").trim();
  if (label.length < 3 || label.length > 120) throw new DomainError("validation", "Name the check (3 to 120 letters).", { fieldErrors: { label: "Name the check (3 to 120 letters)." } });
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    ctx.requireAt(APPROVE, r.siteId);
    if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished; its checks are kept as they are.");
    const rows = await tx.select({ lineNo: productRequestChecks.lineNo, code: productRequestChecks.code }).from(productRequestChecks).where(eq(productRequestChecks.requestId, r.id));
    const lineNo = rows.reduce((m, x) => Math.max(m, x.lineNo), 0) + 1;
    const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "check";
    let code = /^[a-z]/.test(base) ? base : `c_${base}`;
    while (rows.some((x) => x.code === code)) code = `${code.slice(0, 26)}_${lineNo}`;
    const [c] = await tx.insert(productRequestChecks).values({ organizationId: r.organizationId, requestId: r.id, lineNo, code, label, required: !!input.required }).returning();
    await audit(tx, ctx, { action: "sales.product_request.check_added", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, after: { check: code, label, required: !!input.required } });
    return { id: c.id };
  });
}

const MakeProductInput = z
  .object({
    requestId: z.string(),
    name: z.string().trim().min(2, "Type the product name.").max(160, "Keep the name under 160 letters."),
    family: z.string().trim().min(1, "Choose the product family."),
    sizeG: z.string().trim().refine((v) => /^\d{1,7}(\.\d{1,3})?$/.test(v) && Number(v) > 0, "Type the size in grams, like 100."),
    unitsPerBox: z.string().trim().refine((v) => /^\d{1,6}$/.test(v) && Number(v) >= 1, "Type how many go in one box, like 48."),
    shelfLifeMonths: z.string().trim().refine((v) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 120, "Type the months it stays good, like 24 (QA confirms)."),
  })
  .strict();

/** "Make the product": a draft in the product list through the product service (its code, checks and audit). */
export async function makeProductForRequest(ctx: AuthContext, raw: z.input<typeof MakeProductInput>) {
  ctx.require("masterdata.product.create");
  const v = parse(MakeProductInput, raw);
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, v.requestId);
    ctx.requireAt(VIEW, r.siteId);
    if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished.");
    if (r.productId) throw new DomainError("state", "This request already has its product.", { code: "HAS_PRODUCT" });
    if (r.status === "new") throw new DomainError("state", "Sales takes the request first.");
    const p = await createProduct(ctx, { code: null, name: v.name, family: v.family, unitNetMassG: v.sizeG, unitsPerBox: Number(v.unitsPerBox), shelfLifeDays: null, shelfLifeMonths: Number(v.shelfLifeMonths), storageConditions: null }, { tx });
    // ADR-144: made for this customer's request, so only this customer sees and buys it until sales opens it up.
    await restrictNewProductToCustomerInTx(tx, ctx, p.id, r.customerId, { requestId: r.id, requestNumber: r.requestNumber });
    await tx.update(productRequests).set({ productId: p.id, updatedAt: new Date() }).where(eq(productRequests.id, r.id));
    await audit(tx, ctx, { action: "sales.product_request.product_linked", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, after: { productId: p.id, productCode: p.code, made: true, productStatus: p.status, onlyForCustomerId: r.customerId } });
    return { productId: p.id, productCode: p.code, status: p.status, onlyForCustomerId: r.customerId };
  });
}

/** Link a product that already exists (a draft someone made in the product list, for example). */
export async function linkProductToRequest(ctx: AuthContext, input: { requestId: string; productId: string }) {
  ctx.require("masterdata.product.view");
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    if (!([EDIT, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId))) throw new DomainError("forbidden", `You do not have permission for this step (${EDIT}).`, { permission: EDIT, siteId: r.siteId });
    if (isFinalRequest(r.status) || r.status === "product_made_ready") throw new DomainError("state", "The product of this request can no longer change.");
    if (!isUuid(input.productId)) throw new DomainError("validation", "Choose the product.", { fieldErrors: { productId: "Choose the product." } });
    const [p] = await tx.select().from(products).where(and(eq(products.id, input.productId), eq(products.organizationId, ctx.organizationId))).limit(1);
    if (!p) throw new DomainError("validation", "Choose the product.", { fieldErrors: { productId: "Choose the product." } });
    if (p.status === "discontinued") throw new DomainError("validation", "This product is no longer made.", { fieldErrors: { productId: "This product is no longer made." } });
    await tx.update(productRequests).set({ productId: p.id, formulaId: r.productId === p.id ? r.formulaId : null, updatedAt: new Date() }).where(eq(productRequests.id, r.id));
    await audit(tx, ctx, { action: "sales.product_request.product_linked", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, before: { productId: r.productId }, after: { productId: p.id, productCode: p.skuCode, made: false } });
    return { productId: p.id };
  });
}

/** Link the recipe (BOM) of the linked product once production made one with the recipe wizard (ADR-137). */
export async function linkRecipeToRequest(ctx: AuthContext, input: { requestId: string; formulaId: string }) {
  ctx.require("masterdata.formula.view");
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    if (!([EDIT, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId))) throw new DomainError("forbidden", `You do not have permission for this step (${SAMPLE}).`, { permission: SAMPLE, siteId: r.siteId });
    if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished.");
    if (!r.productId) throw new DomainError("state", "Make or link the product first; a recipe belongs to a product.");
    const [f] = isUuid(input.formulaId) ? await tx.select().from(formulas).where(and(eq(formulas.id, input.formulaId), eq(formulas.organizationId, ctx.organizationId))).limit(1) : [];
    if (!f || f.productId !== r.productId) throw new DomainError("validation", "Choose a recipe of this request's product.", { fieldErrors: { formulaId: "Choose a recipe of this request's product." } });
    await tx.update(productRequests).set({ formulaId: f.id, updatedAt: new Date() }).where(eq(productRequests.id, r.id));
    await audit(tx, ctx, { action: "sales.product_request.recipe_linked", entityType: "product_request", entityId: r.id, entityNumber: r.requestNumber, siteId: r.siteId, before: { formulaId: r.formulaId }, after: { formulaId: f.id, formulaCode: f.code } });
    return { formulaId: f.id };
  });
}

/* ------------------------------------------------------------------ files */

type FileInput = { requestId: string; fileKind: string; fileName: string; declaredType: string; bytes: Uint8Array; idempotencyKey: string };
const KIND_TO_ATTACHMENT = (kind: string, contentType: string) => (kind === "label_artwork" ? "artwork" : kind === "reference_photo" && contentType.startsWith("image/") ? "photo" : "other");

async function storeFile(tx: Tx, a: Actor, r: ProductRequestRow, input: FileInput, visibleToCustomer: boolean) {
  if (!(PRODUCT_REQUEST_FILE_KINDS as readonly string[]).includes(input.fileKind)) throw new DomainError("validation", "Choose what the file is: a reference photo, the label artwork or other.", { fieldErrors: { fileKind: "Choose what the file is." } });
  if (isFinalRequest(r.status)) throw new DomainError("state", "This request is finished; no more files can be added.");
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(productRequestFiles).where(eq(productRequestFiles.requestId, r.id));
  if (n >= MAX_FILES) throw new DomainError("validation", `A request holds at most ${MAX_FILES} files.`, { field: "file" });
  const file = validateUpload({ fileName: input.fileName, declaredType: input.declaredType, bytes: input.bytes });
  const storage = requireStorage();
  const organizationId = orgOf(a);
  const attachmentId = uuidv7();
  const bucketKey = objectKey(organizationId, attachmentId);
  const checksum = createHash("sha256").update(file.bytes).digest("hex");
  await storage.put(bucketKey, file.bytes, file.contentType);
  // file_attachments.created_by references staff users: a portal upload is attributed to the system user and the
  // portal user is recorded on product_request_files (ADR-145, A-NPR-04).
  const createdBy = a.kind === "staff" ? a.ctx.userId : await systemActorId(organizationId);
  await tx.insert(fileAttachments).values({
    id: attachmentId,
    organizationId,
    siteId: r.siteId,
    storageDriver: storage.driver,
    bucketKey,
    fileName: file.fileName,
    contentType: file.contentType,
    sizeBytes: file.bytes.length,
    checksumSha256: checksum,
    entityType: "product_request",
    entityId: r.id,
    attachmentKind: KIND_TO_ATTACHMENT(input.fileKind, file.contentType),
    idempotencyKey: `npr:${a.kind === "staff" ? a.ctx.userId : a.portalUserId}:${input.idempotencyKey}`,
    createdBy,
  });
  const [row] = await tx
    .insert(productRequestFiles)
    .values({ organizationId, requestId: r.id, fileAttachmentId: attachmentId, fileKind: input.fileKind, uploadedByUserId: a.kind === "staff" ? a.ctx.userId : null, uploadedByPortalUserId: a.kind === "portal" ? a.portalUserId : null, visibleToCustomer })
    .returning();
  await writeAudit(tx, a, {
    action: "documents.file_attachment.uploaded",
    entityId: r.id,
    entityNumber: r.requestNumber,
    siteId: r.siteId,
    after: { parent: "product_request", attachmentId, fileKind: input.fileKind, fileName: file.fileName, contentType: file.contentType, sizeBytes: file.bytes.length, sha256: checksum, visibleToCustomer },
  });
  return { fileId: row.id, replayed: false };
}

async function fileReplay(organizationId: string, who: string, key: string) {
  const [f] = await db
    .select({ id: productRequestFiles.id })
    .from(productRequestFiles)
    .innerJoin(fileAttachments, eq(fileAttachments.id, productRequestFiles.fileAttachmentId))
    .where(and(eq(fileAttachments.organizationId, organizationId), eq(fileAttachments.idempotencyKey, `npr:${who}:${key}`)))
    .limit(1);
  return f ? { fileId: f.id, replayed: true } : null;
}

const KEY_RE = /^[0-9A-Za-z-]{8,100}$/;

/** Staff add a file (reference, artwork, a test report); internal files stay hidden from the customer. */
export async function attachProductRequestFile(ctx: AuthContext, input: FileInput & { visibleToCustomer?: boolean }) {
  ctx.require(VIEW);
  if (!KEY_RE.test(input.idempotencyKey)) throw new DomainError("validation", "The file is missing its key. Reload the page and try again.");
  const again = await fileReplay(ctx.organizationId, ctx.userId, input.idempotencyKey);
  if (again) return again;
  return db.transaction(async (tx) => {
    const r = await lockForStaff(tx, ctx, input.requestId);
    const visible = input.visibleToCustomer !== false;
    if (visible) ctx.requireAt(EDIT, r.siteId);
    else if (!([EDIT, APPROVE, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId))) throw new DomainError("forbidden", `You do not have permission to add files here (${EDIT}).`, { permission: EDIT, siteId: r.siteId });
    return storeFile(tx, { kind: "staff", ctx }, r, input, visible);
  });
}

/** The customer adds a reference photo or label artwork (the portal module checks the capability first). */
export async function customerAttachFile(a: PortalRequestActor, input: FileInput) {
  if (!KEY_RE.test(input.idempotencyKey)) throw new DomainError("validation", "The file is missing its key. Reload the page and try again.");
  return db.transaction(async (tx) => {
    const r = await lockForCustomer(tx, a, input.requestId);
    const again = await fileReplay(a.organizationId, a.portalUserId, input.idempotencyKey);
    if (again) return again;
    return storeFile(tx, a, r, input, true);
  });
}

async function readFile(where: ReturnType<typeof and>) {
  const [f] = await db
    .select({ a: fileAttachments })
    .from(productRequestFiles)
    .innerJoin(fileAttachments, eq(fileAttachments.id, productRequestFiles.fileAttachmentId))
    .innerJoin(productRequests, eq(productRequests.id, productRequestFiles.requestId))
    .where(and(where, sql`${fileAttachments.deletedAt} is null`))
    .limit(1);
  if (!f) throw new DomainError("not_found", "File not found.");
  const bytes = await storageFor(f.a.storageDriver).get(f.a.bucketKey);
  return { fileName: f.a.fileName, contentType: f.a.contentType, bytes };
}

/** A file of a request at the person's sites (download route). */
export async function productRequestFile(ctx: AuthContext, requestId: string, fileId: string) {
  ctx.require(VIEW);
  if (!isUuid(requestId) || !isUuid(fileId)) throw new DomainError("not_found", "File not found.");
  return readFile(and(eq(productRequestFiles.id, fileId), eq(productRequestFiles.requestId, requestId), eq(productRequests.organizationId, ctx.organizationId), inArray(productRequests.siteId, ctx.allowedSiteIds)));
}

/** A file of the customer's own request that the customer may see. */
export async function customerFile(a: PortalRequestActor, requestId: string, fileId: string) {
  if (!isUuid(requestId) || !isUuid(fileId)) throw new DomainError("not_found", "File not found.");
  return readFile(and(eq(productRequestFiles.id, fileId), eq(productRequestFiles.requestId, requestId), eq(productRequestFiles.visibleToCustomer, true), eq(productRequests.organizationId, a.organizationId), eq(productRequests.customerId, a.customerId)));
}

/* ------------------------------------------------------------------ telling the customer */

/** Email to the person who asked (portal), else the company's active portal buyers; after the change committed. */
async function tellCustomer(organizationId: string, requestId: string, what: { kind: "status"; status: ProductRequestStatus } | { kind: "message" }) {
  try {
    const [r] = await db.select().from(productRequests).where(eq(productRequests.id, requestId)).limit(1);
    if (!r) return;
    const people = r.requestedByPortalUserId
      ? await db.select({ email: portalUsers.email, name: portalUsers.displayName, status: portalUsers.status }).from(portalUsers).where(eq(portalUsers.id, r.requestedByPortalUserId))
      : await db
          .select({ email: portalUsers.email, name: portalUsers.displayName, status: portalUsers.status })
          .from(portalUsers)
          .innerJoin(customerPortalTenants, eq(customerPortalTenants.id, portalUsers.tenantId))
          .where(and(eq(customerPortalTenants.customerId, r.customerId), eq(customerPortalTenants.status, "active"), eq(portalUsers.portalRole, "portal_buyer")));
    const line =
      what.kind === "message"
        ? "Bryel's Care wrote you a message about it."
        : what.status === "price_offer_sent"
          ? "There is a price offer for you to read."
          : `It is now: ${PRODUCT_REQUEST_CUSTOMER_LABEL[what.status]}.`;
    for (const p of people.filter((x) => x.status === "active")) {
      await sendEmail({
        organizationId,
        to: p.email,
        template: "portal.product_request.update",
        subject: `News about your new product request ${r.requestNumber}`,
        text: [
          `Hello ${p.name},`,
          "",
          `News about your new product request ${r.requestNumber} (${r.title}): ${line}`,
          what.kind === "status" ? PRODUCT_REQUEST_CUSTOMER_NEXT[what.status] : "",
          "",
          `Open it in the customer portal: ${appUrl(`/portal/new-product/${r.id}`)}`,
        ]
          .filter((l, i, all) => l !== "" || all[i - 1] !== "")
          .join("\n"),
      });
    }
  } catch {
    // A failed email never undoes the change (src/lib/email: the outbox row records the failure).
  }
}

/* ------------------------------------------------------------------ reads (staff) */

export type ProductRequestListFilter = { status?: string; customerId?: string; q?: string };
const OPEN_STATES = PRODUCT_REQUEST_STATUSES.filter((s) => !isFinalRequest(s));

export async function listProductRequests(ctx: AuthContext, f: ProductRequestListFilter = {}) {
  ctx.require(VIEW);
  const status = f.status ?? "open";
  const where = [eq(productRequests.organizationId, ctx.organizationId), inArray(productRequests.siteId, ctx.allowedSiteIds.length ? ctx.allowedSiteIds : ["00000000-0000-0000-0000-000000000000"])];
  if (status === "open") where.push(inArray(productRequests.status, OPEN_STATES));
  else if (status === "finished") where.push(inArray(productRequests.status, ["done", "declined", "withdrawn"]));
  else if ((PRODUCT_REQUEST_STATUSES as readonly string[]).includes(status)) where.push(eq(productRequests.status, status));
  if (f.customerId && isUuid(f.customerId)) where.push(eq(productRequests.customerId, f.customerId));
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    where.push(or(ilike(productRequests.title, like), ilike(productRequests.requestNumber, like), ilike(customers.name, like))!);
  }
  const rows = await db
    .select({
      r: productRequests,
      customerName: customers.name,
      siteCode: sites.code,
      lastFromCustomer: sql<boolean>`coalesce((select m.author_portal_user_id is not null from product_request_messages m where m.request_id = "product_requests"."id" order by m.created_at desc limit 1), false)`,
    })
    .from(productRequests)
    .innerJoin(customers, eq(customers.id, productRequests.customerId))
    .innerJoin(sites, eq(sites.id, productRequests.siteId))
    .where(and(...where))
    .orderBy(desc(productRequests.updatedAt))
    .limit(500);
  return rows.map(({ r, customerName, siteCode, lastFromCustomer }) => ({
    id: r.id,
    requestNumber: r.requestNumber,
    status: r.status as ProductRequestStatus,
    statusLabel: PRODUCT_REQUEST_STATUS_LABEL[r.status as ProductRequestStatus],
    customerId: r.customerId,
    customerName,
    title: r.title,
    productKind: r.productKind,
    kindOther: r.kindOther,
    qtyPieces: r.qtyPieces,
    wantedBy: r.wantedBy,
    origin: r.origin,
    sampleRound: r.sampleRound,
    siteCode,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    customerWroteLast: lastFromCustomer,
  }));
}

/** The moves this person may make now, for the page's buttons (the command checks everything again). */
export function movesFor(ctx: AuthContext, r: Pick<ProductRequestRow, "status" | "siteId">) {
  const out: { to: ProductRequestStatus; as: ProductRequestActor }[] = [];
  for (const to of PRODUCT_REQUEST_STATUSES) {
    const move = moveOf(r.status, to);
    if (!move) continue;
    const as = move.by.find((b) => ctx.canAt(b === "decline" ? VOID : b === "production" ? SAMPLE : EDIT, r.siteId));
    if (as) out.push({ to, as });
  }
  return out;
}

export async function getProductRequest(ctx: AuthContext, requestId: string) {
  ctx.require(VIEW);
  if (!isUuid(requestId)) throw new DomainError("not_found", NOT_FOUND);
  const [row] = await db
    .select({ r: productRequests, c: { id: customers.id, name: customers.name, code: customers.code, phone: customers.phone, email: customers.email }, siteCode: sites.code })
    .from(productRequests)
    .innerJoin(customers, eq(customers.id, productRequests.customerId))
    .innerJoin(sites, eq(sites.id, productRequests.siteId))
    .where(and(eq(productRequests.id, requestId), eq(productRequests.organizationId, ctx.organizationId), inArray(productRequests.siteId, ctx.allowedSiteIds.length ? ctx.allowedSiteIds : ["00000000-0000-0000-0000-000000000000"])))
    .limit(1);
  if (!row) throw new DomainError("not_found", NOT_FOUND);
  const r = row.r;
  const [messages, files, checks, history, product, formula, quote, portalAsker] = await Promise.all([
    db
      .select({ m: productRequestMessages, staffName: users.displayName, portalName: portalUsers.displayName })
      .from(productRequestMessages)
      .leftJoin(users, eq(users.id, productRequestMessages.authorUserId))
      .leftJoin(portalUsers, eq(portalUsers.id, productRequestMessages.authorPortalUserId))
      .where(eq(productRequestMessages.requestId, r.id))
      .orderBy(asc(productRequestMessages.createdAt), asc(productRequestMessages.id)),
    db
      .select({ f: productRequestFiles, a: { fileName: fileAttachments.fileName, contentType: fileAttachments.contentType, sizeBytes: fileAttachments.sizeBytes }, staffName: users.displayName, portalName: portalUsers.displayName })
      .from(productRequestFiles)
      .innerJoin(fileAttachments, eq(fileAttachments.id, productRequestFiles.fileAttachmentId))
      .leftJoin(users, eq(users.id, productRequestFiles.uploadedByUserId))
      .leftJoin(portalUsers, eq(portalUsers.id, productRequestFiles.uploadedByPortalUserId))
      .where(and(eq(productRequestFiles.requestId, r.id), sql`${fileAttachments.deletedAt} is null`))
      .orderBy(asc(productRequestFiles.createdAt)),
    db.select({ c: productRequestChecks, by: users.displayName }).from(productRequestChecks).leftJoin(users, eq(users.id, productRequestChecks.decidedBy)).where(eq(productRequestChecks.requestId, r.id)).orderBy(asc(productRequestChecks.lineNo)),
    db
      .select({ t: productRequestTransitions, staffName: users.displayName, portalName: portalUsers.displayName })
      .from(productRequestTransitions)
      .leftJoin(users, eq(users.id, productRequestTransitions.actorUserId))
      .leftJoin(portalUsers, eq(portalUsers.id, productRequestTransitions.actorPortalUserId))
      .where(eq(productRequestTransitions.requestId, r.id))
      .orderBy(asc(productRequestTransitions.at), asc(productRequestTransitions.id)),
    r.productId ? db.select({ id: products.id, code: products.skuCode, name: products.name, status: products.status }).from(products).where(eq(products.id, r.productId)).limit(1) : Promise.resolve([]),
    r.formulaId ? db.select({ id: formulas.id, code: formulas.code, name: formulas.name }).from(formulas).where(eq(formulas.id, r.formulaId)).limit(1) : Promise.resolve([]),
    r.offerQuoteId ? db.select({ id: quotes.id, number: quotes.quoteNumber, status: quotes.status }).from(quotes).where(eq(quotes.id, r.offerQuoteId)).limit(1) : Promise.resolve([]),
    r.requestedByPortalUserId ? db.select({ name: portalUsers.displayName }).from(portalUsers).where(eq(portalUsers.id, r.requestedByPortalUserId)).limit(1) : Promise.resolve([]),
  ]);
  const people = await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, [r.createdBy, r.assignedTo, r.offeredBy].filter((x): x is string => !!x).concat(["00000000-0000-0000-0000-000000000000"])));
  const nameOf = (id: string | null) => (id ? (people.find((p) => p.id === id)?.name ?? null) : null);
  const prices = canSeePrices(ctx);
  const recipes = r.productId && ctx.can("masterdata.formula.view") ? await db.select({ id: formulas.id, code: formulas.code, name: formulas.name }).from(formulas).where(eq(formulas.productId, r.productId)).orderBy(asc(formulas.code)) : [];
  const { targetUnitPrice, offerUnitPrice, idempotencyKey, ...rest } = r;
  void idempotencyKey;
  const can = {
    moves: isFinalRequest(r.status) ? [] : movesFor(ctx, r),
    messageCustomer: !isFinalRequest(r.status) && ctx.canAt(EDIT, r.siteId),
    note: ([EDIT, APPROVE, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId)),
    decideChecks: !isFinalRequest(r.status) && ctx.canAt(APPROVE, r.siteId),
    makeProduct: !isFinalRequest(r.status) && r.status !== "new" && !r.productId && ctx.can("masterdata.product.create") && ctx.canAt(VIEW, r.siteId),
    linkProduct: !isFinalRequest(r.status) && r.status !== "product_made_ready" && ctx.can("masterdata.product.view") && ([EDIT, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId)),
    linkRecipe: !isFinalRequest(r.status) && !!r.productId && ctx.can("masterdata.formula.view") && ([EDIT, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId)),
    startRecipe: !!r.productId && ctx.can("masterdata.formula.create"),
    addFile: !isFinalRequest(r.status) && ([EDIT, APPROVE, SAMPLE] as Permission[]).some((p) => ctx.canAt(p, r.siteId)),
  };
  return {
    request: {
      ...rest,
      siteCode: row.siteCode,
      statusLabel: PRODUCT_REQUEST_STATUS_LABEL[r.status as ProductRequestStatus],
      next: PRODUCT_REQUEST_STAFF_NEXT[r.status as ProductRequestStatus],
      targetUnitPrice: prices ? targetUnitPrice : undefined,
      offerUnitPrice: prices ? offerUnitPrice : undefined,
      _masked: prices ? [] : ["targetUnitPrice", "offerUnitPrice"],
      createdByName: nameOf(r.createdBy),
      assignedToName: nameOf(r.assignedTo),
      offeredByName: nameOf(r.offeredBy),
      askedByName: portalAsker[0]?.name ?? r.contactName ?? null,
    },
    customer: row.c,
    product: product[0] ?? null,
    recipe: formula[0] ?? null,
    recipes,
    quote: quote[0] ?? null,
    messages: messages.map(({ m, staffName, portalName }) => ({ id: m.id, body: m.body, at: m.createdAt, internal: !m.visibleToCustomer, fromCustomer: !!m.authorPortalUserId, by: (m.authorPortalUserId ? portalName : staffName) ?? "—" })),
    files: files.map(({ f, a, staffName, portalName }) => ({ id: f.id, kind: f.fileKind, fileName: a.fileName, contentType: a.contentType, sizeBytes: a.sizeBytes, internal: !f.visibleToCustomer, fromCustomer: !!f.uploadedByPortalUserId, by: (f.uploadedByPortalUserId ? portalName : staffName) ?? "—", at: f.createdAt })),
    checks: checks.map(({ c, by }) => ({ id: c.id, code: c.code, label: c.label, required: c.required, status: c.status, note: c.note, decidedByName: by, decidedAt: c.decidedAt })),
    history: history.map(({ t, staffName, portalName }) => ({ from: t.fromStatus, to: t.toStatus, at: t.at, by: (t.actorPortalUserId ? `${portalName} (customer)` : staffName) ?? "—", reason: t.reason, onBehalfOfCustomer: t.onBehalfOfCustomer })),
    can,
  };
}

/** Customers the "New product request" form offers (not the ones that no longer buy). */
export async function productRequestCustomerOptions(ctx: AuthContext) {
  ctx.require("sales.product_request.create");
  return db
    .select({ id: customers.id, code: customers.code, name: customers.name })
    .from(customers)
    .where(and(eq(customers.organizationId, ctx.organizationId), sql`${customers.status} <> 'inactive'`))
    .orderBy(asc(customers.name));
}

/** Open requests of one customer (customer page). */
export async function customerProductRequestsForStaff(ctx: AuthContext, customerId: string) {
  if (!ctx.can(VIEW)) return [];
  return listProductRequests(ctx, { status: "all", customerId });
}

/* ------------------------------------------------------------------ action centre (Needs me) */

/** Sales: new requests and samples the customer said OK to; production: samples to make (ADR-145, A-NPR-08). */
export async function productRequestCandidates(organizationId: string) {
  const rows = await db
    .select({ r: productRequests, customerName: customers.name })
    .from(productRequests)
    .innerJoin(customers, eq(customers.id, productRequests.customerId))
    .where(and(eq(productRequests.organizationId, organizationId), inArray(productRequests.status, [...SALES_ATTENTION, ...PRODUCTION_ATTENTION])));
  return rows.map(({ r, customerName }) => {
    const sample = (PRODUCTION_ATTENTION as readonly string[]).includes(r.status);
    return {
      kind: sample ? "approval.product_sample" : "approval.product_request",
      siteId: r.siteId,
      entityType: "product_request",
      entityId: r.id,
      recordNumber: r.requestNumber,
      title:
        r.status === "new"
          ? `${customerName} asks for a new product: ${r.title}`
          : r.status === "sample_ok"
            ? `${customerName} said the sample is OK: make ${r.title} ready`
            : `Make a sample for ${customerName}: ${r.title}${r.sampleRound > 1 ? ` (try ${r.sampleRound})` : ""}`,
      detail: `${r.qtyPieces.toLocaleString("en-PH")} pieces${r.wantedBy ? ` · wanted by ${r.wantedBy}` : ""}`,
      link: `/sales/product-requests/${r.id}`,
      openedAt: r.statusChangedAt,
    };
  });
}

/** "To approve" gates: anyone holding the step's permission at the request's site may act (no same-person rule). */
export function productRequestVerdicts(kind: "approval.product_request" | "approval.product_sample") {
  return async (ctx: AuthContext, ids: string[]) => {
    const out = new Map<string, { canDecide: boolean; waitingForRoles: string[]; stepLabel: string | null; blockedReason: string | null; requestedById?: string | null; requestedByName?: string | null }>();
    const valid = ids.filter(isUuid);
    if (!valid.length) return out;
    const want = kind === "approval.product_sample" ? PRODUCTION_ATTENTION : SALES_ATTENTION;
    const rows = await db
      .select({ id: productRequests.id, siteId: productRequests.siteId, status: productRequests.status, portalName: portalUsers.displayName })
      .from(productRequests)
      .leftJoin(portalUsers, eq(portalUsers.id, productRequests.requestedByPortalUserId))
      .where(and(eq(productRequests.organizationId, ctx.organizationId), inArray(productRequests.id, valid), inArray(productRequests.status, want), inArray(productRequests.siteId, ctx.allowedSiteIds)));
    const perm = kind === "approval.product_sample" ? SAMPLE : EDIT;
    for (const r of rows) {
      const can = ctx.canAt(perm, r.siteId);
      out.set(r.id, { canDecide: can, waitingForRoles: can ? [] : kind === "approval.product_sample" ? ["production_planner"] : ["sales_cs"], stepLabel: null, blockedReason: null, requestedById: null, requestedByName: r.portalName ? `${r.portalName} (customer)` : null });
    }
    return out;
  };
}
