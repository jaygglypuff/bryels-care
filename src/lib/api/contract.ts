/**
 * `/api/v1` contract (US-2-22, ADR-018 groundwork, docs/architecture.md §6). Isomorphic: imports
 * only zod, so the typed client and the docs generator can use it without server code.
 *
 * Every command is `POST <path>` with a JSON envelope:
 *   { commandId: <client UUIDv7>, siteId, deviceId?, clientCreatedAt?, payload }
 * plus an `Idempotency-Key: <uuid>` header (required when `idempotent`). Responses are
 * `{ ok: true, data }` or `{ ok: false, error: { code, message, details } }` and echo `X-Request-Id`.
 *
 * Adding a command: add an entry here (payload schema, permission, idempotent flag, offline
 * eligibility from docs/process-maps.md §6), add its route file, run `pnpm api:contract` and commit
 * the regenerated `docs/api/v1-contract.json`; the contract test fails otherwise. Breaking changes
 * go to `/api/v2`.
 */
import { z } from "zod";
import type { Permission } from "@/lib/permissions";

export const API_VERSION = "v1";

const QTY = z.string().trim().regex(/^\d{1,12}(\.\d{1,6})?$/, "Enter a quantity like 1500 or 12.5 (up to 6 decimals).");
const REASON = z.string().trim().min(3, "Give a reason of at least 3 characters.").max(500);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

/** Offline eligibility (docs/process-maps.md §6): queueable commands may be replayed from the Phase 7 outbox. */
export type OfflineEligibility = "queueable" | "online_only";

export type CommandContract<P extends z.ZodType = z.ZodType> = {
  kind: "command";
  name: string;
  method: "POST";
  path: string;
  summary: string;
  /** null = self-service (own records only). */
  permission: Permission | null;
  payload: P;
  idempotent: boolean;
  offline: OfflineEligibility;
};

export type QueryContract<Q extends z.ZodType = z.ZodType> = {
  kind: "query";
  name: string;
  method: "GET";
  path: string;
  summary: string;
  permission: Permission | null;
  query: Q;
  /** `file` = a CSV/XLSX download through the export layer. */
  response: "json" | "file";
};

/** The command envelope every POST carries. */
export function commandEnvelope<P extends z.ZodType>(payload: P) {
  return z
    .object({
      commandId: z.uuid({ version: "v7", message: "commandId must be a client-generated UUIDv7." }),
      siteId: z.uuid(),
      deviceId: z.string().trim().min(1).max(100).optional(),
      clientCreatedAt: z.iso.datetime({ offset: true }).optional(),
      payload,
    })
    .strict();
}

export const commands = {
  transferStock: {
    kind: "command",
    name: "inventory.movement.transfer",
    method: "POST",
    path: "/api/v1/inventory/movements/transfer",
    summary: "Move a quantity of one lot between two locations of its site (scan-to-move).",
    permission: "inventory.movement.post",
    payload: z.object({ lotId: z.uuid(), fromLocationId: z.uuid(), toLocationId: z.uuid(), qty: QTY, reason: REASON }).strict(),
    idempotent: true,
    offline: "online_only", // ADR-146: stock moves are not an offline task
  },
  reverseMovement: {
    kind: "command",
    name: "inventory.movement.reverse",
    method: "POST",
    path: "/api/v1/inventory/movements/reverse",
    summary: "Reverse a posted movement with a reason, optionally posting a corrected replacement transfer.",
    permission: "inventory.movement.void",
    payload: z
      .object({
        movementId: z.uuid(),
        reason: REASON,
        confirmation: z.string().trim().min(1),
        replacement: z.object({ fromLocationId: z.uuid(), toLocationId: z.uuid(), qty: QTY }).strict().nullable().optional(),
      })
      .strict(),
    idempotent: true,
    offline: "online_only",
  },
  runReconciliation: {
    kind: "command",
    name: "inventory.reconciliation.run",
    method: "POST",
    path: "/api/v1/inventory/reconciliation/run",
    summary: "Enqueue an on-demand ledger reconciliation for the site.",
    permission: "inventory.balance.admin",
    payload: z.object({}).strict(),
    idempotent: true,
    offline: "online_only",
  },
  rebuildBalances: {
    kind: "command",
    name: "inventory.balance.rebuild",
    method: "POST",
    path: "/api/v1/inventory/balances/rebuild",
    summary: "Enqueue a projection rebuild from the ledger for the site (optionally the lots of a reconciliation run).",
    permission: "inventory.balance.admin",
    payload: z.object({ reconciliationRunId: z.uuid().nullable().optional(), lotIds: z.array(z.uuid()).max(5000).nullable().optional(), reason: REASON }).strict(),
    idempotent: true,
    offline: "online_only",
  },
  retryJob: {
    kind: "command",
    name: "platform.job.retry",
    method: "POST",
    path: "/api/v1/platform/jobs/retry",
    summary: "Put a failed or cancelled background job back in the queue.",
    permission: "platform.job.admin",
    payload: z.object({ jobId: z.uuid(), reason: z.string().trim().max(500).optional() }).strict(),
    idempotent: true,
    offline: "online_only",
  },
  cancelJob: {
    kind: "command",
    name: "platform.job.cancel",
    method: "POST",
    path: "/api/v1/platform/jobs/cancel",
    summary: "Cancel a queued (or failed) background job.",
    permission: "platform.job.admin",
    payload: z.object({ jobId: z.uuid(), reason: z.string().trim().max(500).optional() }).strict(),
    idempotent: true,
    offline: "online_only",
  },
  acknowledgeNotification: {
    kind: "command",
    name: "platform.notification.acknowledge",
    method: "POST",
    path: "/api/v1/platform/notifications/acknowledge",
    summary: "Acknowledge one of your own notifications.",
    permission: null,
    payload: z.object({ notificationId: z.uuid() }).strict(),
    idempotent: true,
    offline: "online_only", // ADR-146: only the tasks in OFFLINE_TASKS are queueable
  },
  // Wave 3 W3D (US-4-05)
  submitSalesOrder: {
    kind: "command",
    name: "sales.sales_order.submit",
    method: "POST",
    path: "/api/v1/sales/orders/submit",
    summary: "Submit a draft order: requirements snapshot, MOQ, credit and approval rules; confirmed within limits, else pending approval with the reasons.",
    permission: "sales.sales_order.submit",
    payload: z.object({ orderId: z.uuid() }).strict(),
    idempotent: true,
    offline: "online_only",
  },
  approveSalesOrder: {
    kind: "command",
    name: "sales.sales_order.approve",
    method: "POST",
    path: "/api/v1/sales/orders/approve",
    summary: "Approve the next step of a pending order (approval rules; the creator or submitter cannot approve while approvals.sod.sales_order is on).",
    permission: "sales.sales_order.approve",
    payload: z.object({ orderId: z.uuid(), note: z.string().trim().max(500).optional() }).strict(),
    idempotent: true,
    offline: "online_only",
  },
  // ADR-138: take a few finished pieces out (online shop orders, samples, giveaways, display, staff use)
  createTakeout: {
    kind: "command",
    name: "inventory.takeout.create",
    method: "POST",
    path: "/api/v1/inventory/takeouts",
    summary: "Take a few finished pieces out of stock with a reason; posts at once within the limits, else waits for an OK (approval rules stock_takeout). Released, in-date, free stock only.",
    permission: "inventory.takeout.create",
    payload: z
      .object({
        purpose: z.enum(["sold_online", "customer_sample", "giveaway", "display", "staff_use", "other"]),
        channel: z.string().trim().max(40).nullish(),
        platformOrderRef: z.string().trim().max(60).nullish(),
        customerId: z.uuid().nullish(),
        recipientName: z.string().trim().max(120).nullish(),
        note: z.string().trim().max(500).nullish(),
        lines: z
          .array(z.object({ containerId: z.uuid().nullish(), lotId: z.uuid().nullish(), locationId: z.uuid().nullish(), productId: z.uuid().nullish(), pieces: z.string().trim().regex(/^\d{1,7}$/, "Whole pieces only.") }).strict())
          .min(1)
          .max(30),
      })
      .strict(),
    idempotent: true,
    offline: "online_only",
  },
} as const satisfies Record<string, CommandContract>;

export const queries = {
  availability: {
    kind: "query",
    name: "inventory.availability.list",
    method: "GET",
    path: "/api/v1/inventory/availability",
    summary: "On hand, reserved, allocated, blocked and available per lot and location of a site.",
    permission: "inventory.balance.view",
    query: z
      .object({ siteId: z.uuid(), asOf: DATE.optional(), locationId: z.uuid().optional(), itemKind: z.enum(["material", "product"]).optional(), q: z.string().max(100).optional() })
      .strict(),
    response: "json",
  },
  availabilityExport: {
    kind: "query",
    name: "inventory.availability.export",
    method: "GET",
    path: "/api/v1/inventory/availability/export",
    summary: "CSV/XLSX of the availability rows (same scope as the screen; audited).",
    permission: "inventory.balance.export",
    query: z
      .object({
        siteId: z.uuid(),
        asOf: DATE.optional(),
        locationId: z.uuid().optional(),
        itemKind: z.enum(["material", "product"]).optional(),
        q: z.string().max(100).optional(),
        format: z.enum(["csv", "xlsx"]).default("csv"),
      })
      .strict(),
    response: "file",
  },
  takeoutsExport: {
    kind: "query",
    name: "inventory.takeouts.export",
    method: "GET",
    path: "/api/v1/inventory/takeouts/export",
    summary: "CSV/XLSX of the Taken out lines of the current site (ADR-138; same filters and scope as the screen; audited). Pieces only, no money.",
    permission: "inventory.takeout.export",
    query: z
      .object({
        from: DATE.optional(),
        to: DATE.optional(),
        purpose: z.string().max(40).optional(),
        channel: z.string().max(40).optional(),
        personId: z.uuid().optional(),
        productId: z.uuid().optional(),
        status: z.enum(["awaiting_approval", "posted", "rejected", "cancelled", "reversed"]).optional(),
        q: z.string().max(100).optional(),
        format: z.enum(["csv", "xlsx"]).default("csv"),
      })
      .strict(),
    response: "file",
  },
  stockCard: {
    kind: "query",
    name: "inventory.stock_card.get",
    method: "GET",
    path: "/api/v1/inventory/lots/{lotId}/stock-card",
    summary: "Stock card of a lot for a date range: opening, movements, running balance, closing and projection check.",
    permission: "inventory.movement.view",
    query: z.object({ lotId: z.uuid(), from: DATE, to: DATE, locationId: z.uuid().optional() }).strict(),
    response: "json",
  },
  stockCardExport: {
    kind: "query",
    name: "inventory.stock_card.export",
    method: "GET",
    path: "/api/v1/inventory/lots/{lotId}/stock-card/export",
    summary: "CSV/XLSX of the stock card (audited).",
    permission: "inventory.movement.export",
    query: z.object({ lotId: z.uuid(), from: DATE, to: DATE, locationId: z.uuid().optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  jobs: {
    kind: "query",
    name: "platform.job.list",
    method: "GET",
    path: "/api/v1/platform/jobs",
    summary: "Background jobs visible to the caller (payload summaries never contain secrets).",
    permission: "platform.job.view",
    query: z.object({ status: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]).optional() }).strict(),
    response: "json",
  },
  notifications: {
    kind: "query",
    name: "platform.notification.list",
    method: "GET",
    path: "/api/v1/platform/notifications",
    summary: "Your own notifications (open by default).",
    permission: null,
    query: z.object({ show: z.enum(["open", "all"]).optional() }).strict(),
    response: "json",
  },
  // Wave 2 W2C (US-3-16, US-3-21)
  genealogyExport: {
    kind: "query",
    name: "quality.genealogy.export",
    method: "GET",
    path: "/api/v1/quality/genealogy/export",
    summary: "CSV/XLSX of a forward/reverse trace from a lot, batch or supplier lot (names customers and suppliers; audited).",
    permission: "quality.genealogy.export",
    query: z
      .object({
        lotNumber: z.string().max(80).optional(),
        batchNumber: z.string().max(80).optional(),
        supplierLot: z.string().max(80).optional(),
        format: z.enum(["csv", "xlsx"]).default("csv"),
      })
      .strict(),
    response: "file",
  },
  deviationsExport: {
    kind: "query",
    name: "quality.deviation.export",
    method: "GET",
    path: "/api/v1/quality/deviations/export",
    summary: "CSV/XLSX of the current site's deviations (audited).",
    permission: "quality.deviation.export",
    query: z.object({ status: z.enum(["active", "open", "investigating", "closed", "all"]).optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  // Wave 3 W3D (US-4-01, US-4-04, US-4-05): masked by the service DTOs (docs/permissions-matrix.md §6)
  salesCustomer: {
    kind: "query",
    name: "masterdata.customer.get",
    method: "GET",
    path: "/api/v1/sales/customers/{customerId}",
    summary: "Customer with addresses and contacts; credit limit, payment terms and tax id are absent (with a _masked hint) without finance.credit_terms.view.",
    permission: "masterdata.customer.view",
    query: z.object({ customerId: z.uuid() }).strict(),
    response: "json",
  },
  salesCustomersExport: {
    kind: "query",
    name: "masterdata.customer.export",
    method: "GET",
    path: "/api/v1/sales/customers/export",
    summary: "CSV/XLSX of customers; credit columns only with finance.credit_terms.view (audited).",
    permission: "masterdata.customer.export",
    query: z.object({ q: z.string().max(100).optional(), status: z.string().max(20).optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  salesOrdersExport: {
    kind: "query",
    name: "sales.sales_order.export",
    method: "GET",
    path: "/api/v1/sales/orders/export",
    summary: "CSV/XLSX of the current site's sales orders; values only with sales.price_list.view (audited).",
    permission: "sales.sales_order.export",
    query: z.object({ status: z.string().max(30).optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  salesQuotesExport: {
    kind: "query",
    name: "sales.quote.export",
    method: "GET",
    path: "/api/v1/sales/quotations/export",
    summary: "CSV/XLSX of the current site's quotations; amounts only with sales.price_list.view (audited).",
    permission: "sales.quote.export",
    query: z.object({ status: z.string().max(30).optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  // Wave 3 W3E (US-4-14)
  shipmentExport: {
    kind: "query",
    name: "sales.shipment.export",
    method: "GET",
    path: "/api/v1/sales/shipments/export",
    summary: "CSV/XLSX of dispatched and delivered shipments of a period for the accountant (lots, boxes, quantities; prices only for price-list viewers; audited).",
    permission: "sales.shipment.export",
    query: z.object({ siteId: z.uuid(), from: DATE, to: DATE, format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  // Wave 3 W3F (US-4-17)
  recallExport: {
    kind: "query",
    name: "quality.recall.export",
    method: "GET",
    path: "/api/v1/quality/recall/export",
    summary: "CSV/XLSX of the recall explorer: affected customers, shipments, boxes, stock, lots and batches from a lot, box, batch, supplier lot or complaint (names customers; audited).",
    permission: "quality.genealogy.export",
    query: z
      .object({
        code: z.string().max(120).optional(),
        supplierLot: z.string().max(80).optional(),
        complaintId: z.uuid().optional(),
        mode: z.enum(["forward", "reverse"]).optional(),
        format: z.enum(["csv", "xlsx"]).default("csv"),
      })
      .strict(),
    response: "file",
  },
  // Wave 4 W4C: CAPA register and recall-case customer notification list (US-6-18)
  capaExport: {
    kind: "query",
    name: "quality.capa.export",
    method: "GET",
    path: "/api/v1/quality/capa/export",
    summary: "CSV/XLSX of the CAPA register at the caller's sites (owners named; audited).",
    permission: "quality.capa.view",
    query: z.object({ status: z.enum(["active", "open", "in_progress", "verification", "closed", "cancelled", "all"]).optional(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
  recallNotificationExport: {
    kind: "query",
    name: "quality.recall_case.notification_list",
    method: "GET",
    path: "/api/v1/quality/recalls/{recallCaseId}/notification-list",
    summary: "CSV/XLSX customer notification list of a recall case with shipped, returned, accounted and outstanding quantities (names customers; audited).",
    permission: "quality.recall_case.export",
    query: z.object({ recallCaseId: z.uuid(), format: z.enum(["csv", "xlsx"]).default("csv") }).strict(),
    response: "file",
  },
} as const satisfies Record<string, QueryContract>;

export type Commands = typeof commands;
export type Queries = typeof queries;

/** Machine-readable contract (OpenAPI-style summary) written to docs/api/v1-contract.json. */
export function contractDocument() {
  const schema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" });
  return {
    api: `/api/${API_VERSION}`,
    conventions: {
      envelope: schema(commandEnvelope(z.object({}).passthrough())),
      idempotencyHeader: "Idempotency-Key (UUID); required on every command marked idempotent; a repeat returns the stored response; same key with a different body or user → 422 IDEMPOTENCY_KEY_REUSED",
      correlationHeader: "X-Request-Id (accepted or generated, echoed)",
      success: "{ ok: true, data }",
      error: "{ ok: false, error: { code, message, details } }",
      versioning: "breaking changes create /api/v2 routes",
    },
    commands: Object.values(commands).map((c) => ({
      name: c.name,
      method: c.method,
      path: c.path,
      summary: c.summary,
      permission: c.permission,
      idempotent: c.idempotent,
      offline: c.offline,
      payload: schema(c.payload),
    })),
    queries: Object.values(queries).map((q) => ({
      name: q.name,
      method: q.method,
      path: q.path,
      summary: q.summary,
      permission: q.permission,
      response: q.response,
      query: schema(q.query),
    })),
  };
}
