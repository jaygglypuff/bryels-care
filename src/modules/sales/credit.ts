import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { db, type DbOrTx } from "@/db/client";
import { customers, salesOrderLines, salesOrders } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import { isUuid, money, salesTaxRatePct } from "./crm-support";

/**
 * Credit check at order submission (W09-03, A-PROC-14, docs/modules/finance.md A-FIN-27).
 *
 * Finance (Phase 6) will provide the customer's open receivables and overdue invoices. Until then the
 * exposure is the value of the customer's accepted, not yet closed orders (confirmed through invoiced,
 * all sites of the organization) — an interim stand-in for the open balance recorded as A-W3D-07.
 * The check fails when the customer is on credit hold, when exposure + this order exceeds the credit
 * limit, or — only if setting `sales.credit_check.require_limit` is on — when no limit is set. The
 * outcome feeds the `approval_rules` basis `credit_check_failed`; no tax, legal or payment rule is
 * decided here.
 */

/** Order states whose value counts as credit exposure. */
export const EXPOSURE_STATUSES = ["confirmed", "allocated", "picking", "packed", "partially_shipped", "shipped", "invoiced"] as const;

/**
 * QA round 6 S-01 (ADR-140, A-QA6-SAL-01): what the customer's invoices add to the credit check, from finance
 * (registered in src/modules/wiring.ts; sales does not read finance's tables). `billedByOrder`: the total of every
 * live invoice (not cancelled or voided) per order; `stillToPay`: what is still to pay on invoices in the books
 * (sent, part paid) plus the total of invoices on their way to the books (draft, sent for approval, approved).
 */
export type CustomerReceivables = { billedByOrder: Map<string, Decimal>; stillToPay: Decimal };
export type CustomerReceivablesSource = (q: DbOrTx, organizationId: string, customerId: string) => Promise<CustomerReceivables>;
const RECEIVABLES_KEY = "__bc_customer_receivables_source__";
export function registerCustomerReceivablesSource(fn: CustomerReceivablesSource) {
  (globalThis as unknown as Record<string, CustomerReceivablesSource>)[RECEIVABLES_KEY] = fn;
}

/** The two parts of what a customer owes us for the credit check (tax included). */
export async function creditExposureParts(q: DbOrTx, organizationId: string, customerId: string, excludeOrderId?: string | null): Promise<{ notBilled: Decimal; invoicesToPay: Decimal; total: Decimal }> {
  const where = [eq(salesOrders.organizationId, organizationId), eq(salesOrders.customerId, customerId), inArray(salesOrders.status, [...EXPOSURE_STATUSES])];
  if (excludeOrderId) where.push(ne(salesOrders.id, excludeOrderId));
  const rows = await q
    .select({ orderId: salesOrders.id, v: sql<string>`coalesce(sum(${salesOrderLines.qtyUnits} * ${salesOrderLines.unitPrice}), 0)::text` })
    .from(salesOrderLines)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.salesOrderId))
    .where(and(...where))
    .groupBy(salesOrders.id);
  const rate = await salesTaxRatePct(q, organizationId);
  const fn = (globalThis as unknown as Record<string, CustomerReceivablesSource | undefined>)[RECEIVABLES_KEY];
  const rec = fn ? await fn(q, organizationId, customerId) : null;
  let notBilled = new Decimal(0);
  for (const r of rows) {
    const value = new Decimal(r.v).times(new Decimal(100).plus(rate)).div(100);
    // A billed order is counted through its invoices, never twice; a part-billed order counts its unbilled rest.
    notBilled = notBilled.plus(rec ? Decimal.max(value.minus(rec.billedByOrder.get(r.orderId) ?? 0), 0) : value);
  }
  const invoicesToPay = rec?.stillToPay ?? new Decimal(0);
  return { notBilled, invoicesToPay, total: notBilled.plus(invoicesToPay) };
}

/**
 * What the customer owes us for the credit check: the value not billed yet of their open orders plus what is still
 * to pay on their invoices (S-01). Before ADR-140 it was the value of every order from confirmed to billed, so a paid
 * order (orders stay "billed") kept using the limit and an unpaid invoice counted only through its order.
 */
export async function creditExposure(q: DbOrTx, organizationId: string, customerId: string, excludeOrderId?: string | null): Promise<Decimal> {
  return (await creditExposureParts(q, organizationId, customerId, excludeOrderId)).total;
}

export type CreditOutcome = {
  failed: boolean;
  status: "passed" | "failed" | "not_required";
  reasons: { code: "credit_hold" | "credit_limit" | "no_credit_limit"; message: string }[];
  exposure: string;
  limit: string | null;
  available: string | null;
};

export async function evaluateCredit(q: DbOrTx, organizationId: string, customer: { id: string; status: string; creditLimitAmount: string | null }, orderTotal: Decimal.Value, excludeOrderId?: string | null): Promise<CreditOutcome> {
  const exposure = await creditExposure(q, organizationId, customer.id, excludeOrderId);
  const reasons: CreditOutcome["reasons"] = [];
  if (customer.status === "on_hold") reasons.push({ code: "credit_hold", message: "Customer is on credit hold" });
  let available: Decimal | null = null;
  if (customer.creditLimitAmount !== null) {
    available = new Decimal(customer.creditLimitAmount).minus(exposure);
    if (exposure.plus(orderTotal).gt(customer.creditLimitAmount)) reasons.push({ code: "credit_limit", message: "Over credit limit" });
  } else if (await getSetting(q, organizationId, "sales.credit_check.require_limit")) {
    reasons.push({ code: "no_credit_limit", message: "No credit limit set for this customer" });
  } else {
    // ADR-131 (owner 2026-11-08, A-CREDIT-NOLIMIT-01): no limit set = fine up to the amount in Settings; a bigger
    // order (with the customer's other open orders) waits for an OK instead of "Credit check: not needed".
    const upTo = new Decimal(await getSetting(q, organizationId, "sales.credit.no_limit_check_above"));
    if (exposure.plus(orderTotal).gt(upTo)) reasons.push({ code: "no_credit_limit", message: `No credit limit set and the order is above ₱${upTo.toNumber().toLocaleString("en-PH")}` });
  }
  return {
    failed: reasons.length > 0,
    status: reasons.length ? "failed" : customer.creditLimitAmount === null && customer.status !== "on_hold" ? "not_required" : "passed",
    reasons,
    exposure: money(exposure),
    limit: customer.creditLimitAmount === null ? null : money(customer.creditLimitAmount),
    available: available === null ? null : money(available),
  };
}

/** Credit summary for the customer page (finance.credit_terms.view only, US-4-01 AC1). */
export async function creditSummary(ctx: AuthContext, customerId: string) {
  ctx.require("finance.credit_terms.view");
  if (!isUuid(customerId)) throw new DomainError("not_found", "Customer not found.");
  const [c] = await db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, ctx.organizationId))).limit(1);
  if (!c) throw new DomainError("not_found", "Customer not found.");
  const parts = await creditExposureParts(db, ctx.organizationId, c.id);
  const exposure = parts.total;
  return {
    notBilled: money(parts.notBilled),
    invoicesToPay: money(parts.invoicesToPay),
    limit: c.creditLimitAmount === null ? null : money(c.creditLimitAmount),
    paymentTermsDays: c.paymentTermsDays,
    exposure: money(exposure),
    available: c.creditLimitAmount === null ? null : money(new Decimal(c.creditLimitAmount).minus(exposure)),
    onHold: c.status === "on_hold",
    usedPct: c.creditLimitAmount && new Decimal(c.creditLimitAmount).gt(0) ? Math.min(999, exposure.div(c.creditLimitAmount).times(100).round().toNumber()) : null,
  };
}
