/**
 * Approval kinds that can be decided straight from the "To approve" list (ADR-075), with the
 * plain-English label of the "no" button (some send the record back instead of rejecting it).
 * Other kinds open their record page.
 */
export const INLINE_DECISIONS: Record<string, { reject: string }> = {
  "approval.stock_adjustment": { reject: "Say no" },
  // ADR-138: OK posts the pieces out (re-checked now); "Say no" needs a reason.
  "approval.stock_takeout": { reject: "Say no" },
  "approval.purchase_request": { reject: "Say no" },
  "approval.purchase_order": { reject: "Send back" },
  "approval.supplier_return": { reject: "Send back" },
  "approval.sales_order": { reject: "Send back" },
  "approval.quote": { reject: "Send back" },
  "approval.price_list": { reject: "Say no" },
  "approval.customer_requirement": { reject: "Say no" },
  "approval.customer_return": { reject: "" },
  "approval.invoice": { reject: "Send back" },
  // QA round 6 S-03: "Send back" returns the credit or payment to a draft with what to change.
  "approval.credit_note": { reject: "Send back" },
  "approval.payment_record": { reject: "Send back" },
  "approval.expense_claim": { reject: "Say no" },
  "approval.change_control": { reject: "Say no" },
  "approval.import_job": { reject: "Say no" },
  // Approve only: a production order is not sent back; it is cancelled (with a reason) on its own page.
  "approval.production_order": { reject: "" },
  "approval.material_substitution": { reject: "Say no" },
};
