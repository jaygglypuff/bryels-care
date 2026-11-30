import { sql } from "drizzle-orm";
import { boolean, char, check, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { MONEY, createdAt, id, updatedAt } from "./_common";
import { organizations, sites, users } from "./identity";
import { customers, formulas, products } from "./masterdata";
import { customerPortalTenants, portalUsers } from "./portal";
import { quotes } from "./crm";
import { fileAttachments } from "./files";

/**
 * ADR-145 "Ask for a new product" (owner 2026-11-30: "They may request for a new product, so a customer is not only
 * limited to what products are only in recipe"). A customer (portal Buyer) or the sales team on the customer's behalf
 * asks for a product Bryel's Care does not make yet. The request is followed through an explicit state machine
 * (`product_request`, src/modules/sales/product-request-rules.ts) from "new" to "done" (the product is active in the
 * product master), or "declined" (by Bryel's Care, with a reason) or "withdrawn" (by the customer). Migration 0047.
 *
 * - `product_requests`: one request; the site is the tenant's fulfilment site (portal) or the staff member's current
 *   site; the offer (price per piece, minimum, days to make) is stored here because a price offer (`quotes`) can only
 *   carry products that already exist and are active (gap recorded in ADR-145, A-NPR-03); a quote may be linked later.
 * - `product_request_transitions`: who moved it from which state to which, when and why (append-only by service).
 * - `product_request_messages`: the conversation; staff notes may be internal (`visible_to_customer` false).
 * - `product_request_checks`: the regulatory and QA checklist copied from setting `sales.product_request.checklist`
 *   (QA to confirm, A-NPR-05); required items block "product made ready" while open (setting, A-NPR-06).
 * - `product_request_files`: reference photos and label artwork, stored through the safe upload path
 *   (`file_attachments`, validateUpload, opaque keys); a portal upload records the portal user here (the attachment's
 *   `created_by` is the organization's system user because `file_attachments.created_by` references staff users).
 */

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(","));

export const PRODUCT_REQUEST_STATUSES = [
  "new",
  "being_looked_at",
  "price_offer_sent",
  "sample_being_made",
  "sample_sent",
  "sample_ok",
  "product_made_ready",
  "done",
  "declined",
  "withdrawn",
] as const;
export const PRODUCT_REQUEST_KINDS = ["soap", "lotion", "cream", "other"] as const;
export const PRODUCT_REQUEST_ORIGINS = ["portal", "staff"] as const;
export const PRODUCT_REQUEST_CHANNELS = ["phone", "email", "visit", "message", "other"] as const;
export const PRODUCT_REQUEST_CHECK_STATUSES = ["open", "done", "not_needed"] as const;
export const PRODUCT_REQUEST_FILE_KINDS = ["reference_photo", "label_artwork", "other"] as const;

/** States in which an offer has been made (the offer columns must be set). */
const OFFERED = ["price_offer_sent", "sample_being_made", "sample_sent", "sample_ok", "product_made_ready", "done"] as const;

export const productRequests = pgTable(
  "product_requests",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    siteId: uuid("site_id").notNull().references(() => sites.id),
    requestNumber: text("request_number").notNull(),
    customerId: uuid("customer_id").notNull().references(() => customers.id),
    portalTenantId: uuid("portal_tenant_id").references(() => customerPortalTenants.id),
    status: text("status").notNull().default("new"),
    /** What it is: soap | lotion | cream | other (then `kind_other` says what). */
    productKind: text("product_kind").notNull(),
    kindOther: text("kind_other"),
    /** A short name the customer gives it ("Lavender bath bar"). */
    title: text("title").notNull(),
    description: text("description").notNull(),
    /** Size and packaging in the customer's words ("100 g bar in a paper box"). */
    sizePackaging: text("size_packaging"),
    /** Scent, colour and other wishes. */
    wishes: text("wishes"),
    qtyPieces: integer("qty_pieces").notNull(),
    wantedBy: date("wanted_by"),
    /** What the customer hopes to pay per piece (optional; sensitive like prices). */
    targetUnitPrice: numeric("target_unit_price", MONEY),
    currency: char("currency", { length: 3 }).notNull().default("PHP"),
    origin: text("origin").notNull(),
    requestedByPortalUserId: uuid("requested_by_portal_user_id").references(() => portalUsers.id),
    /** Staff-entered requests: how the customer asked and who asked. */
    channel: text("channel"),
    contactName: text("contact_name"),
    createdBy: uuid("created_by").references(() => users.id),
    /** The sales person who took it ("being looked at"). */
    assignedTo: uuid("assigned_to").references(() => users.id),
    offerUnitPrice: numeric("offer_unit_price", MONEY),
    offerMoq: integer("offer_moq"),
    offerLeadTimeDays: integer("offer_lead_time_days"),
    offerNote: text("offer_note"),
    offerQuoteId: uuid("offer_quote_id").references(() => quotes.id),
    offeredBy: uuid("offered_by").references(() => users.id),
    offeredAt: timestamp("offered_at", { withTimezone: true }),
    /** How many times a sample was started (a "not OK" sends it back to "sample being made"). */
    sampleRound: integer("sample_round").notNull().default(0),
    productId: uuid("product_id").references(() => products.id),
    formulaId: uuid("formula_id").references(() => formulas.id),
    closedReason: text("closed_reason"),
    idempotencyKey: text("idempotency_key"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("product_requests_org_number_uq").on(t.organizationId, t.requestNumber),
    uniqueIndex("product_requests_org_idem_uq").on(t.organizationId, t.idempotencyKey),
    index("product_requests_site_status_idx").on(t.siteId, t.status),
    index("product_requests_customer_idx").on(t.customerId, t.createdAt),
    index("product_requests_portal_user_idx").on(t.requestedByPortalUserId),
    index("product_requests_product_idx").on(t.productId),
    check("product_requests_status_ck", sql`${t.status} in (${inList(PRODUCT_REQUEST_STATUSES)})`),
    check("product_requests_kind_ck", sql`${t.productKind} in (${inList(PRODUCT_REQUEST_KINDS)}) and ((${t.productKind} = 'other') = (${t.kindOther} is not null))`),
    check("product_requests_origin_ck", sql`${t.origin} in (${inList(PRODUCT_REQUEST_ORIGINS)})`),
    check(
      "product_requests_who_ck",
      sql`(${t.origin} = 'portal' and ${t.requestedByPortalUserId} is not null and ${t.portalTenantId} is not null and ${t.createdBy} is null and ${t.channel} is null)
       or (${t.origin} = 'staff' and ${t.createdBy} is not null and ${t.requestedByPortalUserId} is null and ${t.channel} in (${inList(PRODUCT_REQUEST_CHANNELS)}))`,
    ),
    check("product_requests_qty_ck", sql`${t.qtyPieces} > 0 and ${t.sampleRound} >= 0`),
    check("product_requests_target_ck", sql`${t.targetUnitPrice} is null or ${t.targetUnitPrice} > 0`),
    check("product_requests_text_ck", sql`length(btrim(${t.title})) between 2 and 120 and length(btrim(${t.description})) between 5 and 2000`),
    check(
      "product_requests_offer_ck",
      sql`(${t.offerUnitPrice} is null or (${t.offerUnitPrice} > 0 and ${t.offerMoq} >= 1 and ${t.offerLeadTimeDays} >= 0 and ${t.offeredBy} is not null and ${t.offeredAt} is not null))
       and (${t.status} not in (${inList(OFFERED)}) or ${t.offerUnitPrice} is not null)`,
    ),
    check("product_requests_product_ck", sql`${t.status} not in ('product_made_ready', 'done') or ${t.productId} is not null`),
    check("product_requests_closed_ck", sql`${t.status} <> 'declined' or length(btrim(coalesce(${t.closedReason}, ''))) >= 5`),
  ],
);

export const productRequestTransitions = pgTable(
  "product_request_transitions",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    requestId: uuid("request_id").notNull().references(() => productRequests.id),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    actorPortalUserId: uuid("actor_portal_user_id").references(() => portalUsers.id),
    /** Staff acting for the customer (said by phone that the sample is OK, for example). */
    onBehalfOfCustomer: boolean("on_behalf_of_customer").notNull().default(false),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("product_request_transitions_request_idx").on(t.requestId, t.at),
    check("product_request_transitions_actor_ck", sql`(${t.actorUserId} is null) <> (${t.actorPortalUserId} is null)`),
    check("product_request_transitions_to_ck", sql`${t.toStatus} in (${inList(PRODUCT_REQUEST_STATUSES)})`),
  ],
);

export const productRequestMessages = pgTable(
  "product_request_messages",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    requestId: uuid("request_id").notNull().references(() => productRequests.id),
    authorUserId: uuid("author_user_id").references(() => users.id),
    authorPortalUserId: uuid("author_portal_user_id").references(() => portalUsers.id),
    body: text("body").notNull(),
    visibleToCustomer: boolean("visible_to_customer").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    index("product_request_messages_request_idx").on(t.requestId, t.createdAt),
    check("product_request_messages_author_ck", sql`(${t.authorUserId} is null) <> (${t.authorPortalUserId} is null)`),
    check("product_request_messages_portal_visible_ck", sql`${t.authorPortalUserId} is null or ${t.visibleToCustomer}`),
    check("product_request_messages_body_ck", sql`length(btrim(${t.body})) between 1 and 2000`),
  ],
);

export const productRequestChecks = pgTable(
  "product_request_checks",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    requestId: uuid("request_id").notNull().references(() => productRequests.id),
    lineNo: integer("line_no").notNull(),
    code: text("code").notNull(),
    label: text("label").notNull(),
    required: boolean("required").notNull().default(true),
    status: text("status").notNull().default("open"),
    note: text("note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("product_request_checks_line_uq").on(t.requestId, t.lineNo),
    uniqueIndex("product_request_checks_code_uq").on(t.requestId, t.code),
    check("product_request_checks_status_ck", sql`${t.status} in (${inList(PRODUCT_REQUEST_CHECK_STATUSES)})`),
    check("product_request_checks_decided_ck", sql`(${t.status} = 'open') = (${t.decidedBy} is null) and (${t.decidedBy} is null) = (${t.decidedAt} is null)`),
    check("product_request_checks_not_needed_ck", sql`${t.status} <> 'not_needed' or length(btrim(coalesce(${t.note}, ''))) >= 5`),
  ],
);

export const productRequestFiles = pgTable(
  "product_request_files",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    requestId: uuid("request_id").notNull().references(() => productRequests.id),
    fileAttachmentId: uuid("file_attachment_id").notNull().references(() => fileAttachments.id),
    fileKind: text("file_kind").notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id),
    uploadedByPortalUserId: uuid("uploaded_by_portal_user_id").references(() => portalUsers.id),
    visibleToCustomer: boolean("visible_to_customer").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("product_request_files_attachment_uq").on(t.fileAttachmentId),
    index("product_request_files_request_idx").on(t.requestId),
    check("product_request_files_kind_ck", sql`${t.fileKind} in (${inList(PRODUCT_REQUEST_FILE_KINDS)})`),
    check("product_request_files_who_ck", sql`(${t.uploadedByUserId} is null) <> (${t.uploadedByPortalUserId} is null)`),
    check("product_request_files_portal_visible_ck", sql`${t.uploadedByPortalUserId} is null or ${t.visibleToCustomer}`),
  ],
);
