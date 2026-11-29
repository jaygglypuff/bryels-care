import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db/client";
import { creditNotes, customers, expenseClaims, invoices, paymentRecords, suppliers, users } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { type ApprovalVerdict, stepVerdict } from "@/modules/governance";
import { BASE_APPROVE, approvalProgress } from "./approvals";
import { expenseCategories } from "./expenses";

/**
 * "To approve" verdicts for finance records (ADR-075, ADR-082 §4; registered in src/modules/wiring.ts):
 * the same step / role / same-person rules as `decideExpenseClaim` and `approveInvoice`, read only.
 * Only records at the caller's sites are returned; anything else is simply absent.
 */
export async function expenseClaimApprovalVerdicts(ctx: AuthContext, ids: string[]): Promise<Map<string, ApprovalVerdict>> {
  const out = new Map<string, ApprovalVerdict>();
  if (!ids.length || !ctx.allowedSiteIds.length) return out;
  const rows = await db
    .select({ c: expenseClaims, claimant: users.displayName })
    .from(expenseClaims)
    .innerJoin(users, eq(users.id, expenseClaims.claimantUserId))
    .where(and(eq(expenseClaims.organizationId, ctx.organizationId), inArray(expenseClaims.id, ids), inArray(expenseClaims.siteId, ctx.allowedSiteIds), eq(expenseClaims.status, "submitted")));
  const cats = rows.length ? await expenseCategories(ctx.organizationId) : [];
  for (const { c, claimant } of rows) {
    const progress = await approvalProgress(db, ctx.organizationId, { recordType: "expense_claim", recordId: c.id, siteId: c.siteId, basis: { amount: c.amount } });
    const v = stepVerdict(ctx, { step: progress.next, stepsCount: progress.steps.length, basePermission: BASE_APPROVE.expense_claim, siteId: c.siteId, pendingSince: c.submittedAt, excludedUserIds: [c.claimantUserId], priorApproverIds: progress.approvers, operational: true });
    const category = cats.find((x) => x.code === c.categoryCode)?.label ?? null;
    out.set(c.id, {
      ...v,
      requestedById: c.claimantUserId,
      requestedByName: claimant,
      amount: c.amount,
      currency: c.currency,
      title: `Expense claim from ${claimant}${category ? ` · ${category}` : ""}`,
      why: c.description ? c.description.slice(0, 160) : null,
    });
  }
  return out;
}

/**
 * QA round 6 S-03 (ADR-140): credits (money back) in To approve, with the rules of `decideCreditNote`: the person who
 * made or sent it never decides, one person one step, the record's site.
 */
export async function creditNoteApprovalVerdicts(ctx: AuthContext, ids: string[]): Promise<Map<string, ApprovalVerdict>> {
  const out = new Map<string, ApprovalVerdict>();
  if (!ids.length || !ctx.allowedSiteIds.length) return out;
  const rows = await db
    .select({ cn: creditNotes, customer: customers.name, submitter: users.displayName, invoiceNumber: invoices.invoiceNumber })
    .from(creditNotes)
    .innerJoin(customers, eq(customers.id, creditNotes.customerId))
    .innerJoin(invoices, eq(invoices.id, creditNotes.invoiceId))
    .leftJoin(users, eq(users.id, creditNotes.submittedBy))
    .where(and(eq(creditNotes.organizationId, ctx.organizationId), inArray(creditNotes.id, ids), inArray(creditNotes.siteId, ctx.allowedSiteIds), eq(creditNotes.status, "submitted")));
  for (const { cn, customer, submitter, invoiceNumber } of rows) {
    const progress = await approvalProgress(db, ctx.organizationId, { recordType: "credit_note", recordId: cn.id, siteId: cn.siteId, basis: { amount: cn.amount } });
    const v = stepVerdict(ctx, { step: progress.next, stepsCount: progress.steps.length, basePermission: BASE_APPROVE.credit_note, siteId: cn.siteId, pendingSince: cn.submittedAt, excludedUserIds: [cn.createdBy, cn.submittedBy], priorApproverIds: progress.approvers, operational: true, roleStandIn: false });
    out.set(cn.id, { ...v, requestedById: cn.submittedBy, requestedByName: submitter, amount: cn.amount, currency: cn.currency, title: `Credit (money back) for ${customer}${invoiceNumber ? ` on invoice ${invoiceNumber}` : ""}`, why: cn.reason.slice(0, 160) });
  }
  return out;
}

/** QA round 6 S-03: payments above the one-step amount, with the rules of `decidePayment`. */
export async function paymentApprovalVerdicts(ctx: AuthContext, ids: string[]): Promise<Map<string, ApprovalVerdict>> {
  const out = new Map<string, ApprovalVerdict>();
  if (!ids.length) return out;
  // Organization-wide payments (no site) only for organization-wide roles, as on the payment page.
  const visible = ctx.isOrganizationWide || !ctx.options.access ? or(isNull(paymentRecords.siteId), inArray(paymentRecords.siteId, ctx.allowedSiteIds.length ? ctx.allowedSiteIds : ["00000000-0000-0000-0000-000000000000"]))! : inArray(paymentRecords.siteId, ctx.allowedSiteIds.length ? ctx.allowedSiteIds : ["00000000-0000-0000-0000-000000000000"]);
  const rows = await db
    .select({ p: paymentRecords, customer: customers.name, supplier: suppliers.name, submitter: users.displayName })
    .from(paymentRecords)
    .leftJoin(customers, eq(customers.id, paymentRecords.customerId))
    .leftJoin(suppliers, eq(suppliers.id, paymentRecords.supplierId))
    .leftJoin(users, eq(users.id, paymentRecords.submittedBy))
    .where(and(eq(paymentRecords.organizationId, ctx.organizationId), inArray(paymentRecords.id, ids), visible, eq(paymentRecords.status, "submitted")));
  for (const { p, customer, supplier, submitter } of rows) {
    const progress = await approvalProgress(db, ctx.organizationId, { recordType: "payment_record", recordId: p.id, siteId: p.siteId, basis: { amount: p.amount } });
    const v = stepVerdict(ctx, { step: progress.next, stepsCount: progress.steps.length, basePermission: BASE_APPROVE.payment_record, siteId: p.siteId, pendingSince: p.submittedAt, excludedUserIds: [p.createdBy, p.submittedBy], priorApproverIds: progress.approvers, operational: true, roleStandIn: false });
    const party = customer ?? supplier ?? "a person";
    out.set(p.id, { ...v, requestedById: p.submittedBy, requestedByName: submitter, amount: p.amount, currency: p.currency, title: p.direction === "inbound" ? `Payment from ${party}` : `Payment to ${party}` });
  }
  return out;
}

export async function invoiceApprovalVerdicts(ctx: AuthContext, ids: string[]): Promise<Map<string, ApprovalVerdict>> {
  const out = new Map<string, ApprovalVerdict>();
  if (!ids.length || !ctx.allowedSiteIds.length) return out;
  const rows = await db
    .select({ i: invoices, customer: customers.name, submitter: users.displayName })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(users, eq(users.id, invoices.submittedBy))
    .where(and(eq(invoices.organizationId, ctx.organizationId), inArray(invoices.id, ids), inArray(invoices.siteId, ctx.allowedSiteIds), eq(invoices.status, "submitted")));
  for (const { i, customer, submitter } of rows) {
    const progress = await approvalProgress(db, ctx.organizationId, { recordType: "invoice", recordId: i.id, siteId: i.siteId, basis: { amount: i.totalAmount } });
    const v = stepVerdict(ctx, { step: progress.next, stepsCount: progress.steps.length, basePermission: BASE_APPROVE.invoice, siteId: i.siteId, pendingSince: i.submittedAt, excludedUserIds: [i.createdBy, i.submittedBy], priorApproverIds: progress.approvers, operational: true, roleStandIn: false });
    out.set(i.id, { ...v, requestedById: i.submittedBy, requestedByName: submitter, amount: i.totalAmount, currency: i.currency, title: `Invoice for ${customer}` });
  }
  return out;
}
