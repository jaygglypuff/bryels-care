import Decimal from "decimal.js";

/** Pure words of the QA round 6 making fixes (ADR-141); no database. */

/**
 * P-09: a person typed grams in a box that is in kg (1053 instead of 1.053). When the number ÷ 1000 falls inside the OK
 * range, say so; otherwise null (the normal "too much" message stays).
 */
export function gramsInKgHint(p: { typed: string; unit: string; minKg: Decimal.Value; maxKg: Decimal.Value }): string | null {
  if (p.unit !== "kg") return null;
  const t = p.typed.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const typed = new Decimal(t);
  if (typed.lt(100)) return null;
  const asKg = typed.div(1000);
  if (asKg.lt(p.minKg) || asKg.gt(p.maxKg)) return null;
  return `Did you type grams? This box is in kg: ${t} g = ${asKg.toString()} kg.`;
}

/** P-13: a percentage with at most 2 decimals and no trailing zeros ("0.833333" → "0.83"). */
export function pctText(v: Decimal.Value): string {
  return new Decimal(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString();
}

/** P-10: the planner's Home line, with the verb that fits the number ("1 production order is approved …"). */
export function productionOrdersSentence(n: number, what: "approved_not_started" | "wait_for_approval"): string {
  const one = n === 1;
  const orders = `${n} production order${one ? "" : "s"}`;
  return what === "approved_not_started" ? `${orders} ${one ? "is" : "are"} approved but not started.` : `${orders} ${one ? "waits" : "wait"} for approval.`;
}
