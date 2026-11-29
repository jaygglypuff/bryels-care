import type { ItemState } from "@/modules/inventory/stock-by-item";
import { statusWord } from "../status-words";

/**
 * Plain words for stock states (owner review 2026-10-30): no "Quarantined", no "FEFO". The codes come from
 * the server read model `stockByItem`; this file only names them. Colours and icons: stock-items.tsx.
 */
export const ITEM_STATE_LABEL: Record<ItemState, string> = Object.fromEntries(
  // ADR-143 R1: the one table (src/ui/status-words.ts, kind "stock_state").
  (["ok", "expiring", "waiting", "on_hold", "low", "expired", "rejected", "recalled"] as const).map((s) => [s, statusWord(s, "stock_state")]),
) as Record<ItemState, string>;

export type StockChipKey = "" | "ok" | "waiting" | "on_hold" | "expiring" | "low";

/** The chips above the list, in the order the owner reads them. */
export const STATUS_CHIPS: { key: StockChipKey; label: string }[] = [
  { key: "", label: "All" },
  { key: "ok", label: "OK to use" },
  { key: "waiting", label: "Waiting for QA check" },
  { key: "on_hold", label: "Stopped by QA" },
  { key: "expiring", label: "Expiring" },
  { key: "low", label: "Low stock" },
];

/** Older links (/inventory?status=quarantine …) keep working with the new chips. */
export function normaliseStockStatus(s: string | undefined): "ok" | "waiting" | "on_hold" | "expiring" | "low" | "do_not_use" | undefined {
  switch (s) {
    case "ok":
    case "released":
      return "ok";
    case "waiting":
    case "quarantine":
      return "waiting";
    case "on_hold":
      return "on_hold";
    case "expiring":
      return "expiring";
    case "low":
      return "low";
    case "do_not_use":
    case "expired":
    case "rejected":
    case "recalled":
      return "do_not_use";
    default:
      return undefined;
  }
}
