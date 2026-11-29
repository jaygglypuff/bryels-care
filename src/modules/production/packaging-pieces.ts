import Decimal from "decimal.js";

/**
 * QA round 6 P-01 (ADR-141): packaging counted in pieces is taken in whole pieces. A recipe line for 120 wrappers
 * per 120-bar batch scales to 15.003 wrappers for a 15-bar batch (the batch size is rounded to whole grams), and
 * 5 boxes per 120 bars to 0.625 box. Nobody takes 0.625 box: the batch takes whole pieces.
 *
 * The scaled amount is first cut to 2 decimals (dropping the rest of the batch-size rounding: 15.003 → 15.00), then
 * rounded up (0.63 → 1). Never 0 for a line that needs something. Applies to packaging lines in pieces that grow with
 * the batch; fixed lines are per batch as typed, and ingredients are weighed. The per-piece setup (A-G5-01) already
 * rounds up (`perPieceQty`).
 */
export function wholePackagingPieces(qty: Decimal.Value): Decimal {
  const q = new Decimal(qty);
  if (q.lte(0)) return new Decimal(0);
  const whole = q.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).ceil();
  return whole.gt(0) ? whole : new Decimal(1);
}

/** Units counted in whole pieces (the reference unit list has one: pcs). */
export const WHOLE_PIECE_UOMS: readonly string[] = ["pcs"];

export function isWholePieceLine(l: { materialKind: string | null | undefined; baseUom: string | null | undefined; scaling: string | null | undefined }): boolean {
  return l.materialKind === "packaging" && WHOLE_PIECE_UOMS.includes(l.baseUom ?? "") && l.scaling === "proportional";
}
