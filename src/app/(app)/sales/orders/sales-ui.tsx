import { Lock } from "lucide-react";
import { fmtMoney, fmtQty } from "@/lib/qty";
import { Chip, StatusChip, statusWord, type StatusKind } from "@/ui/status";

/**
 * Sales statuses (ADR-143 R1): the words, colours and icons come from the one table in src/ui/status-words.ts.
 * Display only: the state machines and the stored statuses are unchanged. Without a `kind`, the kind is read from
 * the state (only price offers, price lists and customers have states of their own).
 */
const QUOTE_ONLY = new Set(["sent", "sent_given", "accepted", "expired", "converted"]);
const PRICE_ONLY = new Set(["effective", "scheduled", "retired"]);
const CUSTOMER_ONLY = new Set(["prospect", "active", "on_hold", "inactive"]);
const salesKind = (status: string): StatusKind => (QUOTE_ONLY.has(status) ? "quote" : PRICE_ONLY.has(status) ? "price_list" : CUSTOMER_ONLY.has(status) ? "customer" : "customer_order");

/** The word alone (for option lists, banners and history). */
export const salesWord = (status: string, kind?: StatusKind) => statusWord(status, kind ?? salesKind(status));

export function SalesStatus({ status, kind }: { status: string; kind?: StatusKind }) {
  return <StatusChip status={status} kind={kind ?? salesKind(status)} />;
}

/** Customer order status (same words as the order's step strip in src/ui/record-steps.ts). */
export function OrderChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="customer_order" />;
}

/** Shipment and "get from shelf" status: get from shelf, second check of the box, send out, delivered. */
export const shipWord = (status: string) => statusWord(status, "shipment");

export function ShipChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="shipment" />;
}

/** Money or a lock when the caller may not see prices (the value never reached the page). */
export function Money({ value, className }: { value: string | null | undefined; className?: string }) {
  if (value === undefined)
    return (
      <span className={`inline-flex items-center gap-1 text-muted ${className ?? ""}`} title="Hidden: needs price permission">
        <Lock size={12} aria-hidden /> <span className="sr-only">Price hidden</span>—
      </span>
    );
  return <span className={className}>{value === null ? "—" : fmtMoney(value)}</span>;
}

export function MaskedNote({ fields }: { fields?: string[] }) {
  if (!fields?.length) return null;
  return (
    <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-muted">
      <Lock size={12} aria-hidden /> Some fields are hidden for your role.
    </p>
  );
}

/** Red "Late N days" chip for an order past its requested delivery date (rule: orderDaysLate in the sales module). */
export function LateChip({ days }: { days: number }) {
  if (days <= 0) return null;
  return (
    <span data-testid="order-late" className="inline-flex">
      <Chip tone="bad">Late {days} {days === 1 ? "day" : "days"}</Chip>
    </span>
  );
}

/** Products on an order in plain words: "Acapulco Soap 135 g × 48, …" (product codes stay on the order page). */
export function linesSummary(lines: { sku: string; productName?: string | null; qty: string }[]): string {
  return lines.map((l) => `${l.productName || l.sku} × ${fmtQty(l.qty, "", 0)}`).join(", ");
}

export { historyLabel } from "./order-history";
