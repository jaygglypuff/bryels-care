/**
 * Goods receipt state machine and receiving configuration (pure, no I/O; US-2-07).
 *
 *   draft ──post──▶ posted ──reverse──▶ reversed
 *     └───cancel──▶ cancelled
 *
 * Stock, lots and numbers exist only from `posted`. A reversed receipt keeps its lots (zero balance)
 * and ledger rows; history is never edited (ADR-006).
 */
import Decimal from "decimal.js";
import { DomainError } from "@/lib/errors";

export type ReceiptStatus = "draft" | "posted" | "cancelled" | "reversed";
export type ReceiptAction = "edit" | "post" | "cancel" | "reverse";

export const RECEIPT_TRANSITIONS: Record<ReceiptAction, { from: readonly ReceiptStatus[]; to: ReceiptStatus; label: string }> = {
  edit: { from: ["draft"], to: "draft", label: "Edit" },
  post: { from: ["draft"], to: "posted", label: "Post" },
  cancel: { from: ["draft"], to: "cancelled", label: "Cancel draft" },
  reverse: { from: ["posted"], to: "reversed", label: "Reverse receipt" },
};

const STATUS_WORDS: Record<string, string> = { draft: "a draft", posted: "posted", cancelled: "cancelled", reversed: "reversed" };

/** Throws a 409 `state` error unless the action is allowed from the current status. */
export function assertReceiptTransition(action: ReceiptAction, status: string, label: string): ReceiptStatus {
  const t = RECEIPT_TRANSITIONS[action];
  if (!(t.from as readonly string[]).includes(status)) {
    throw new DomainError("state", `${t.label} is not possible: receipt ${label} is ${STATUS_WORDS[status] ?? status}.`, { status });
  }
  return t.to;
}

export const DISCREPANCY_KINDS = ["short", "over", "damaged", "wrong_item", "missing_documents"] as const;
export type DiscrepancyKind = (typeof DISCREPANCY_KINDS)[number];
/**
 * QA6 W-23: one word list for a delivery problem. The receive form, the receipt, QA's lot page, Delivery problems
 * and the buyer's messages all use these words.
 */
export const DISCREPANCY_WORDS: Record<DiscrepancyKind, string> = {
  short: "Less than ordered",
  over: "More than ordered",
  damaged: "Damaged",
  wrong_item: "Wrong item",
  missing_documents: "Papers missing",
};
export const DISCREPANCY_LABELS = DISCREPANCY_WORDS;
/** Problems the buyer decides on Delivery problems (a posted receipt line against a purchase order). */
export const DELIVERY_PROBLEM_KINDS: readonly DiscrepancyKind[] = ["short", "damaged", "wrong_item"];

/** W-02: a posted line against a purchase order with one of these problems is decided once, on Delivery problems. */
export function isDeliveryProblem(l: { kind: string | null | undefined; onPurchaseOrder: boolean; posted: boolean }): boolean {
  return l.posted && l.onPurchaseOrder && !!l.kind && (DELIVERY_PROBLEM_KINDS as readonly string[]).includes(l.kind);
}

/** What QA (and everyone else) reads while a recorded problem still waits for purchasing (W-02, W-23: one wording). */
export function discrepancyWaitWords(l: { receiptLabel: string; lineNo: number | null | undefined; kind: string; onPurchaseOrder: boolean; posted: boolean }): string {
  const what = (DISCREPANCY_WORDS[l.kind as DiscrepancyKind] ?? l.kind.replace(/_/g, " ")).toLowerCase();
  const where = `Delivery ${l.receiptLabel}${l.lineNo ? ` line ${l.lineNo}` : ""}`;
  return isDeliveryProblem(l) ? `${where}: ${what}. Purchasing decides what happens on Delivery problems first.` : `${where}: ${what}. Purchasing accepts the problem on the delivery first.`;
}
/**
 * Kinds that stop posting until procurement approves them (data-model §3.4: "posting with an unapproved
 * over or wrong_item line is refused"). Every unapproved kind blocks QA release of the lot (W01-04, AC2).
 * Over-delivery tolerance against a PO (A-PROC-11, default 0 %) applies once purchase orders exist (Phase 6).
 */
export const DISCREPANCY_BLOCKS_POSTING: readonly DiscrepancyKind[] = ["over", "wrong_item"];

/** Unplanned-receipt reasons are shared reason codes (category `receipt`, US-1-24, A-PROC-26); this is the default code. */
export const DEFAULT_UNPLANNED_REASON = "no_purchase_order";

/* Units and conversions come from the UOM service (src/modules/masterdata uom.ts, W2G): no factors in code. */

/** Location kinds a receipt line may be put into for the lot's initial status (V-LOC at receipt). */
export function receiptLocationKinds(initialStatus: "quarantine" | "released"): string[] {
  return initialStatus === "released" ? ["receiving", "quarantine", "storage"] : ["receiving", "quarantine", "hold"];
}

/**
 * Material kinds whose deliveries need the supplier's lot number (A-SCAN-14, re-audit B #13): ingredients and
 * in-house intermediates go into the product, so QA traces them by the supplier's lot. Packaging and supplies
 * (cartons, wrappers, spare parts) may be received without one. Flagged for owner and QA approval in docs/PRD.md.
 */
export const SUPPLIER_LOT_REQUIRED_KINDS: readonly string[] = ["raw_material", "intermediate"];
export function supplierLotRequired(materialKind: string | null | undefined): boolean {
  return SUPPLIER_LOT_REQUIRED_KINDS.includes(materialKind ?? "raw_material");
}

/**
 * Round 5 (C-office B3, A-RCV-EXP-01, QA to confirm): an expiry date is asked for every delivery line except
 * packaging (wrappers, bottles, caps, boxes, labels), unless the setting `inventory.receiving.packaging_expiry_required`
 * is on. People invented dates for cartons ("expires 2031") when it was always required.
 */
export function expiryRequired(materialKind: string | null | undefined, packagingExpiryRequired: boolean): boolean {
  return (materialKind ?? "raw_material") !== "packaging" || packagingExpiryRequired;
}
