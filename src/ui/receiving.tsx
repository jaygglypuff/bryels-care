import { StatusChip } from "./status";

/** Status chips for deliveries in and suppliers (ADR-143: the words come from the one table, src/ui/status-words.ts). */
export function ReceiptStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="goods_receipt" />;
}

export function SupplierStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="supplier" />;
}

export function fmtBytes(n: number): string {
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
