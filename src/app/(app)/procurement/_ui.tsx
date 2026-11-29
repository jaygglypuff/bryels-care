import Link from "next/link";
import type { ReactNode } from "react";
import Decimal from "decimal.js";
import { CheckCircle2, PauseCircle } from "lucide-react";
import { roleCodesWords } from "@/lib/next-actors-words";
import { fmtDateTime, fmtMoney } from "@/lib/qty";
import { cx } from "@/ui/core";
import { Chip, StatusChip } from "@/ui/status";

/**
 * Shared display helpers of the purchasing screens (Wave 4 W4A; grade-5 words ADR-088). No business logic here:
 * the stored states stay, only the words people read change. Status words: the one table (ADR-143,
 * src/ui/status-words.ts).
 */

export const PoChip = ({ status }: { status: string }) => <StatusChip status={status} kind="purchase_order" />;
export const PrChip = ({ status }: { status: string }) => <StatusChip status={status} kind="purchase_request" />;
export const SrChip = ({ status }: { status: string }) => <StatusChip status={status} kind="supplier_return" />;

/** Plain word of a stored state for the history list (all three records share most states). */
const STATE_WORD: Record<string, string> = {
  draft: "draft",
  submitted: "sent for approval",
  approved: "approved",
  rejected: "not approved",
  converted: "ordered",
  sent: "sent to the supplier",
  partially_received: "part delivered",
  received: "all delivered",
  closed: "done",
  posted: "sent back",
  cancelled: "cancelled",
};
export const stateWord = (s: string | null | undefined) => (s ? STATE_WORD[s] ?? s.replace(/_/g, " ") : "—");

/** Who decides the next approval step, in words ("a site manager or the owner"; src/lib/next-actors-words.ts). */
export function approverWords(next: { label: string; roleCodes: string[] } | null | undefined): string {
  if (!next) return "the approver";
  return roleCodesWords(next.roleCodes, next.label);
}

/** Base-unit quantity shown in the purchase unit people use (g → kg, mL → L). */
export function fmtBase(qty: string | number | null | undefined, uom: string): string {
  if (qty === null || qty === undefined) return "—";
  const d = new Decimal(qty);
  const n = (x: Decimal) => x.toDecimalPlaces(3).toNumber().toLocaleString("en-PH", { maximumFractionDigits: 3 });
  if (uom === "g" && d.abs().gte(1000)) return `${n(d.div(1000))} kg`;
  if (uom === "mL" && d.abs().gte(1000)) return `${n(d.div(1000))} L`;
  return `${n(d)} ${uom}`;
}

/** Money with the peso sign and two decimals ("₱12,500.00"); other currencies keep their code (ADR-143 R6: fmtMoney). */
export function money(v: string | null | undefined, currency = "PHP"): string {
  return fmtMoney(v, { currency, dash: true });
}

/**
 * Round 5 (ADR-129, B report #10): the purchasing chip row is gone. It repeated the menu on every purchasing page (a
 * third navigation level). The menu ("Buy & stock", or "Buying" for purchasing) and the search reach every screen.
 * Kept as a no-op so the pages that still render it need no change.
 */
export function SubNav(): ReactNode {
  return null;
}

/** Approval steps in plain words. */
export function Steps({ steps }: { steps: { step: number; label: string; roleCodes?: string[]; done: boolean; approvals: { name: string; at: Date }[] }[] }): ReactNode {
  if (!steps.length) return <p className="text-[14px] text-fg-2">One person who may approve decides (no extra steps set up).</p>;
  return (
    <ol className="flex flex-col gap-2 text-[14px]">
      {steps.map((s) => (
        <li key={s.step} className="flex flex-wrap items-center gap-2">
          {s.done ? (
            <Chip tone="ok">
              <CheckCircle2 size={13} aria-hidden /> Done
            </Chip>
          ) : (
            <Chip tone="appr">
              <PauseCircle size={13} aria-hidden /> Waiting
            </Chip>
          )}
          <span>
            {s.label}
            {s.done ? ` — approved by ${s.approvals.map((a) => a.name).join(", ")}` : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What happened, newest last, in plain words. */
export function History({ rows }: { rows: { id: string; occurredAt: Date; fromState: string | null; toState: string; actorName: string; reason: string | null }[] }) {
  return (
    <ol className="flex flex-col gap-1.5 text-[14px]">
      {rows.map((t) => (
        <li key={t.id}>
          <span className="text-muted">{fmtDateTime(t.occurredAt)}</span> · {t.actorName}: <strong>{stateWord(t.toState)}</strong>
          {t.reason ? ` — ${t.reason}` : ""}
        </li>
      ))}
    </ol>
  );
}

/** The amount on the right of a list row: tabular, right-aligned, never wrapped. */
export function Amount({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("whitespace-nowrap font-semibold tabular-nums text-fg", className)}>{children}</span>;
}

/** Supplier quality status in words (stored values unchanged; ADR-143 one table). */
export function SupplierChip({ status }: { status: string }) {
  return <StatusChip status={status} kind="supplier" />;
}
