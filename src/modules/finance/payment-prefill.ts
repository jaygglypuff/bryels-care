import Decimal from "decimal.js";

/**
 * "Record a payment" opened from an invoice (consultant review 2026-10-30, flow C): the form starts with
 * that invoice's customer, "Choose amounts" with the invoice preselected and its open amount as both the
 * payment amount and the amount applied to it, instead of "Oldest due first". Pure: it only picks from the
 * open documents the payment form already loaded for the caller's sites (`paymentFormOptions`), so an
 * invoice the caller may not see, or that is not open any more, gives no prefill. The server re-checks
 * every amount when the payment is saved (V-FIN-APPLY).
 */
export type PaymentPrefill = { counterparty: string; documentType: string; documentId: string; number: string; amount: string };

type OpenDoc = { documentType: string; documentId: string; number: string; open: string };

export function paymentPrefillFor(open: Record<string, OpenDoc[]>, parties: string[], invoiceId: string | null | undefined): PaymentPrefill | null {
  if (!invoiceId) return null;
  for (const party of parties) {
    if (!party.startsWith("customer:")) continue;
    const doc = (open[party.slice("customer:".length)] ?? []).find((d) => d.documentType === "invoice" && d.documentId === invoiceId);
    if (doc && new Decimal(doc.open).gt(0)) return { counterparty: party, documentType: doc.documentType, documentId: doc.documentId, number: doc.number, amount: trimAmount(doc.open) };
  }
  return null;
}

/** "1234.5000" → "1234.50" (two decimals for the money field; the open amount is stored with four). */
function trimAmount(v: string): string {
  return new Decimal(v).toFixed(2);
}

const asAmount = (v: string): Decimal | null => {
  try {
    const d = new Decimal(v.trim().replace(/,/g, ""));
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
};

/**
 * QA round 6 S-05 (ADR-140): the amount for the prefilled invoice follows the payment amount, but never above what is
 * still to pay on it (the rest stays on the customer's account, A-FIN-07). Anything that is not a number is copied
 * as typed, so the server's own message explains it.
 */
export function appliedFollowing(paid: string, stillToPay: string): string {
  const p = asAmount(paid);
  if (!p) return paid;
  return p.gt(stillToPay) ? new Decimal(stillToPay).toFixed(2) : paid;
}

/** What a payment leaves on the customer's account when it is bigger than the invoice ("1120.00"), else null. */
export function leftOverAfter(paid: string, stillToPay: string): string | null {
  const p = asAmount(paid);
  if (!p || p.lte(stillToPay)) return null;
  return p.minus(stillToPay).toFixed(2);
}
