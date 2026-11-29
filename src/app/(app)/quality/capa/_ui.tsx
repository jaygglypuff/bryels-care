import { StatusChip } from "@/ui/status";

/** State chips of the W4C quality-system records (ADR-143: the one table, src/ui/status-words.ts); the stored states stay. */
export function CapaStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="capa" />;
}

export function ChangeStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="change_control" />;
}

export function RecallStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="recall" />;
}

export const filterLinkCls = (active: boolean) => `inline-flex min-h-[44px] items-center rounded-[6px] border px-4 text-[14px] ${active ? "border-ring bg-primary-soft font-semibold" : "border-line hover:bg-surface-2"}`;
export const exportLinkCls = "inline-flex min-h-[44px] items-center rounded-[6px] border border-line bg-surface px-5 text-[14px] font-medium hover:bg-surface-2";
