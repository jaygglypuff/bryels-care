import { Chip, StatusChip } from "@/ui/status";

/** Complaint status (ADR-143: the one table, kind "complaint"); the stored states and the printed acknowledgement keep theirs. */
export function ComplaintStatusChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="complaint" />;
}

const MATCH_TONE = { verified: "ok", unverified: "neu", mismatch: "warn", not_given: "neu" } as const;
const MATCH_WORD = { verified: "We sent them this", unverified: "Cannot check", mismatch: "Not in what we sent them", not_given: "No label number" } as const;

export function TraceMatchChip({ match }: { match: string }) {
  const k = match as keyof typeof MATCH_TONE;
  return <Chip tone={MATCH_TONE[k] ?? "neu"}>{MATCH_WORD[k] ?? match}</Chip>;
}
