import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { fileAttachments, portalUsers, productRequestFiles, productRequestMessages, productRequestTransitions, productRequests, products } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import { READ_ONLY_MESSAGE, getMaintenanceState, isReadOnlyFor } from "@/lib/maintenance";
import {
  PRODUCT_REQUEST_CUSTOMER_LABEL,
  PRODUCT_REQUEST_CUSTOMER_NEXT,
  PRODUCT_REQUEST_KIND_LABEL,
  canWithdraw,
  customerAnswer,
  customerAskForProduct,
  customerAttachFile,
  customerFile,
  isFinalRequest,
  type CustomerAction,
  type PortalRequestActor,
  type ProductRequestAskInput,
  type ProductRequestKind,
  type ProductRequestStatus,
} from "@/modules/sales";
import type { PortalAuthContext } from "./context";
import { isUuid, limitPortalUser } from "./support";

/**
 * ADR-145 "Ask for a new product" in the customer portal (docs/permissions-matrix.md §7). Both portal roles see their
 * company's requests (`portal.product_request.view`); Buyers ask, write, answer the offer and the sample, add files and
 * take a request back (`portal.product_request.create`). Every read filters on the session's customer id; a foreign id
 * is "not found". The DTOs are allow-listed: no site, no staff names (Bryel's Care staff show as "Bryel's Care"), no
 * internal notes or internal files, no checklist, no recipe, no audit.
 */

const actorOf = (ctx: PortalAuthContext): PortalRequestActor => ({
  kind: "portal",
  organizationId: ctx.organizationId,
  portalUserId: ctx.portalUserId,
  tenantId: ctx.tenantId,
  customerId: ctx.customerId,
  fulfilmentSiteId: ctx.fulfilmentSiteId,
  displayName: ctx.displayName,
  correlationId: ctx.correlationId,
});

async function writable(ctx: PortalAuthContext, now?: Date) {
  await limitPortalUser(ctx, now);
  if (isReadOnlyFor(await getMaintenanceState(db, ctx.organizationId), [])) throw new DomainError("read_only", READ_ONLY_MESSAGE, { code: "READ_ONLY_MODE" });
}

const label = (s: string) => PRODUCT_REQUEST_CUSTOMER_LABEL[s as ProductRequestStatus] ?? "We are looking at it";

/** The four steps the customer sees (0-based index of the current one; -1 when closed without a product). */
export const PORTAL_REQUEST_STEPS = ["We got it", "Price offer", "Sample", "Product ready"] as const;
export function portalRequestStep(status: string): number {
  if (status === "declined" || status === "withdrawn") return -1;
  if (status === "new" || status === "being_looked_at") return 0;
  if (status === "price_offer_sent") return 1;
  if (status === "sample_being_made" || status === "sample_sent") return 2;
  return 3;
}

export async function askForNewProduct(ctx: PortalAuthContext, raw: ProductRequestAskInput, opts: { idempotencyKey?: string | null; now?: Date } = {}) {
  ctx.require("portal.product_request.create");
  await writable(ctx, opts.now);
  return customerAskForProduct(actorOf(ctx), raw, opts);
}

export type PortalProductRequestRow = { id: string; requestNumber: string; title: string; kindLabel: string; qtyPieces: number; wantedBy: string | null; status: string; statusLabel: string; createdAt: Date; updatedAt: Date; byUs: boolean };

export async function listPortalProductRequests(ctx: PortalAuthContext, opts: { limit?: number } = {}): Promise<PortalProductRequestRow[]> {
  ctx.require("portal.product_request.view");
  const rows = await db
    .select()
    .from(productRequests)
    .where(and(eq(productRequests.organizationId, ctx.organizationId), eq(productRequests.customerId, ctx.customerId)))
    .orderBy(desc(productRequests.updatedAt))
    .limit(Math.min(opts.limit ?? 200, 500));
  return rows.map((r) => ({
    id: r.id,
    requestNumber: r.requestNumber,
    title: r.title,
    kindLabel: r.productKind === "other" ? (r.kindOther ?? "Other") : PRODUCT_REQUEST_KIND_LABEL[r.productKind as ProductRequestKind],
    qtyPieces: r.qtyPieces,
    wantedBy: r.wantedBy,
    status: r.status,
    statusLabel: label(r.status),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    byUs: r.origin === "staff",
  }));
}

export async function getPortalProductRequest(ctx: PortalAuthContext, requestId: string) {
  ctx.require("portal.product_request.view");
  if (!isUuid(requestId)) throw new DomainError("not_found", "This request was not found.");
  const [r] = await db
    .select()
    .from(productRequests)
    .where(and(eq(productRequests.id, requestId), eq(productRequests.organizationId, ctx.organizationId), eq(productRequests.customerId, ctx.customerId)))
    .limit(1);
  if (!r) throw new DomainError("not_found", "This request was not found.");
  const [messages, files, history, asker, product] = await Promise.all([
    db
      .select({ id: productRequestMessages.id, body: productRequestMessages.body, at: productRequestMessages.createdAt, portalUserId: productRequestMessages.authorPortalUserId, name: portalUsers.displayName })
      .from(productRequestMessages)
      .leftJoin(portalUsers, eq(portalUsers.id, productRequestMessages.authorPortalUserId))
      .where(and(eq(productRequestMessages.requestId, r.id), eq(productRequestMessages.visibleToCustomer, true)))
      .orderBy(asc(productRequestMessages.createdAt), asc(productRequestMessages.id)),
    db
      .select({ id: productRequestFiles.id, kind: productRequestFiles.fileKind, fileName: fileAttachments.fileName, contentType: fileAttachments.contentType, at: productRequestFiles.createdAt, portalUserId: productRequestFiles.uploadedByPortalUserId, name: portalUsers.displayName })
      .from(productRequestFiles)
      .innerJoin(fileAttachments, eq(fileAttachments.id, productRequestFiles.fileAttachmentId))
      .leftJoin(portalUsers, eq(portalUsers.id, productRequestFiles.uploadedByPortalUserId))
      .where(and(eq(productRequestFiles.requestId, r.id), eq(productRequestFiles.visibleToCustomer, true), sql`${fileAttachments.deletedAt} is null`))
      .orderBy(asc(productRequestFiles.createdAt)),
    db.select({ to: productRequestTransitions.toStatus, at: productRequestTransitions.at }).from(productRequestTransitions).where(eq(productRequestTransitions.requestId, r.id)).orderBy(asc(productRequestTransitions.at), asc(productRequestTransitions.id)),
    r.requestedByPortalUserId ? db.select({ name: portalUsers.displayName }).from(portalUsers).where(eq(portalUsers.id, r.requestedByPortalUserId)).limit(1) : Promise.resolve([]),
    r.status === "done" && r.productId ? db.select({ name: products.name, code: products.skuCode }).from(products).where(eq(products.id, r.productId)).limit(1) : Promise.resolve([]),
  ]);
  const who = (portalUserId: string | null, name: string | null) => (portalUserId ? (portalUserId === ctx.portalUserId ? "You" : (name ?? "Your colleague")) : "Bryel's Care");
  const buyer = ctx.can("portal.product_request.create");
  const open = !isFinalRequest(r.status);
  return {
    id: r.id,
    requestNumber: r.requestNumber,
    title: r.title,
    kindLabel: r.productKind === "other" ? (r.kindOther ?? "Other") : PRODUCT_REQUEST_KIND_LABEL[r.productKind as ProductRequestKind],
    description: r.description,
    sizePackaging: r.sizePackaging,
    wishes: r.wishes,
    qtyPieces: r.qtyPieces,
    wantedBy: r.wantedBy,
    targetUnitPrice: r.targetUnitPrice,
    currency: r.currency,
    status: r.status,
    statusLabel: label(r.status),
    next: PRODUCT_REQUEST_CUSTOMER_NEXT[r.status as ProductRequestStatus],
    step: portalRequestStep(r.status),
    askedAt: r.createdAt,
    askedBy: r.origin === "staff" ? "Bryel's Care sales team, for you" : r.requestedByPortalUserId === ctx.portalUserId ? "You" : (asker[0]?.name ?? "Your colleague"),
    sampleRound: r.sampleRound,
    offer: r.offerUnitPrice ? { unitPrice: r.offerUnitPrice, moq: r.offerMoq, leadTimeDays: r.offerLeadTimeDays, note: r.offerNote, offeredAt: r.offeredAt } : null,
    productName: product[0]?.name ?? null,
    productCode: product[0]?.code ?? null,
    closedReason: r.status === "declined" || r.status === "withdrawn" ? r.closedReason : null,
    messages: messages.map((m) => ({ id: m.id, body: m.body, at: m.at, from: who(m.portalUserId, m.name), mine: m.portalUserId === ctx.portalUserId })),
    files: files.map((f) => ({ id: f.id, kind: f.kind, fileName: f.fileName, contentType: f.contentType, at: f.at, from: who(f.portalUserId, f.name) })),
    history: history.map((h) => ({ label: label(h.to), at: h.at })),
    canAnswer: buyer && open,
    canWithdraw: buyer && canWithdraw(r.status),
    canSayYes: buyer && r.status === "price_offer_sent",
    canAnswerSample: buyer && r.status === "sample_sent",
  };
}
export type PortalProductRequestView = Awaited<ReturnType<typeof getPortalProductRequest>>;

/** Write, say yes to the offer, say the sample is OK / not OK (with what to change), or take the request back. */
export async function answerPortalProductRequest(ctx: PortalAuthContext, requestId: string, input: { action: CustomerAction; body?: string | null }, opts: { now?: Date } = {}) {
  ctx.require("portal.product_request.create");
  await writable(ctx, opts.now);
  return customerAnswer(actorOf(ctx), requestId, input, opts);
}

export async function attachPortalProductRequestFile(
  ctx: PortalAuthContext,
  input: { requestId: string; fileKind: string; fileName: string; declaredType: string; bytes: Uint8Array; idempotencyKey: string },
) {
  ctx.require("portal.product_request.create");
  await writable(ctx);
  return customerAttachFile(actorOf(ctx), input);
}

/** The bytes of a file of the customer's own request (not internal ones); foreign ids are "not found". */
export async function portalProductRequestFile(ctx: PortalAuthContext, requestId: string, fileId: string) {
  ctx.require("portal.product_request.view");
  return customerFile(actorOf(ctx), requestId, fileId);
}
