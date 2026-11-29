import { StatusChip, statusWord } from "@/ui/status";

/**
 * Count and stock-fix statuses (usability test 2026-10-30; ADR-143: the words come from the one table,
 * src/ui/status-words.ts). The stored codes are unchanged.
 */
const COUNT_STEPS = ["planned", "in_progress", "counted", "recount", "pending_approval", "approved", "posted", "cancelled"] as const;
export const COUNT_STATUS_LABEL: Record<string, string> = Object.fromEntries(COUNT_STEPS.map((s) => [s, statusWord(s, "stock_count")]));

export function CountStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="stock_count" />;
}

/** Stock-fix (adjustment) statuses in plain words. */
export function AdjustmentStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="adjustment" />;
}
