import Decimal from "decimal.js";

/**
 * QA round 6 S-08 (ADR-140): a customer statement never says "They owe us ₱-1,120.00". What they owe minus what they
 * paid ahead is either still owed, nothing, or paid ahead (money we keep for them; how it is used or paid back is the
 * accountant's decision, A-QA6-SAL-05). The amount returned is never negative. Pure (unit-tested).
 */
export function aheadOrOwed(balance: Decimal.Value): { label: string; amount: string; facts: string } {
  const b = new Decimal(balance);
  if (b.lt(0)) return { label: "Paid ahead: we keep this for them", amount: b.neg().toFixed(2), facts: "Paid ahead" };
  return { label: "They owe us", amount: String(balance), facts: b.gt(0) ? "Still owes us" : "Owes nothing" };
}
