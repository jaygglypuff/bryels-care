import { StatusChip } from "@/ui/status";

/** Account status chip: invited | active | locked | deactivated (ADR-143: the one table, kind "user"). */
export function UserStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="user" />;
}
