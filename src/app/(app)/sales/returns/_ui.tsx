import { StatusChip, statusWord } from "@/ui/status";

/** Customer return statuses (ADR-143: the one table, src/ui/status-words.ts). Display only; the state machine is unchanged. */
export const returnWord = (status: string) => statusWord(status, "customer_return");

export function ReturnStatusChip({ status }: { status: string; label?: string }) {
  return <StatusChip status={status} kind="customer_return" />;
}
