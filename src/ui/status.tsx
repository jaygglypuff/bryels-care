import { AlertOctagon, Ban, BookCheck, CheckCircle2, CircleDashed, ClipboardList, Clock, Lock, PackageCheck, PauseCircle, RotateCcw, Search, Send, Truck, Wrench, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./core";
import { statusLook, type StatusIcon, type StatusKind, type StatusTone } from "./status-words";

export { statusLook, statusWord, statusWordLower, type StatusKind } from "./status-words";

type Tone = StatusTone;
const TONE: Record<Tone, string> = {
  ok: "bg-[var(--ok-bg)] text-[var(--ok-fg)] border-[var(--ok-bd)]",
  warn: "bg-[var(--warn-bg)] text-[var(--warn-fg)] border-[var(--warn-bd)]",
  bad: "bg-[var(--bad-bg)] text-[var(--bad-fg)] border-[var(--bad-bd)]",
  info: "bg-[var(--info-bg)] text-[var(--info-fg)] border-[var(--info-bd)]",
  neu: "bg-[var(--neu-bg)] text-[var(--neu-fg)] border-[var(--neu-bd)]",
  q: "bg-[var(--q-bg)] text-[var(--q-fg)] border-[var(--q-bd)]",
  hold: "bg-[var(--hold-bg)] text-[var(--hold-fg)] border-[var(--hold-bd)]",
  exp: "bg-[var(--exp-bg)] text-[var(--exp-fg)] border-[var(--exp-bd)]",
  rej: "bg-[var(--rej-bg)] text-[var(--rej-fg)] border-[var(--rej-bd)]",
  appr: "bg-[var(--appr-bg)] text-[var(--appr-fg)] border-[var(--appr-bd)]",
};

/** Icon of each look (status-words.ts): risk states are never shown by colour alone. */
const ICONS: Record<StatusIcon, ReactNode> = {
  draft: <CircleDashed size={13} aria-hidden />,
  wait: <PauseCircle size={13} aria-hidden />,
  ok: <CheckCircle2 size={13} aria-hidden />,
  stop: <PauseCircle size={13} aria-hidden />,
  truck: <Truck size={13} aria-hidden />,
  x: <XCircle size={13} aria-hidden />,
  box: <PackageCheck size={13} aria-hidden />,
  lock: <Lock size={13} aria-hidden />,
  clock: <Clock size={13} aria-hidden />,
  alert: <AlertOctagon size={13} aria-hidden />,
  check: <Search size={13} aria-hidden />,
  send: <Send size={13} aria-hidden />,
  undo: <RotateCcw size={13} aria-hidden />,
  book: <BookCheck size={13} aria-hidden />,
  wrench: <Wrench size={13} aria-hidden />,
  list: <ClipboardList size={13} aria-hidden />,
};
/** Cancelled-type states: a "no entry" sign. */
const CANCEL_ICON = <Ban size={13} aria-hidden />;

/** ADR-136 badge: small, square-ish (4 px corners), muted tint + text + icon; never colour alone. */
export const BADGE = "inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] border px-1.5 py-px text-[12px] font-medium leading-[18px] [&_svg]:size-3 [&_svg]:shrink-0";
export type BadgeTone = Tone;
export const toneClass = (t: Tone) => TONE[t];

/**
 * ADR-143 R1: the one status chip. The word, colour and icon come from `src/ui/status-words.ts` for the record's
 * `kind` (a lot, an invoice, a purchase order…). `label` is only for a derived state the table cannot know
 * ("In progress · Curing until Fri"), never to rename a stored status.
 */
export function StatusChip({ status, kind, label, className }: { status: string; kind?: StatusKind; label?: string; className?: string }) {
  const s = statusLook(status, kind);
  const icon = s.icon === "x" && s.tone === "neu" ? CANCEL_ICON : ICONS[s.icon];
  return (
    <span className={cx(BADGE, TONE[s.tone], className)} data-status={status}>
      {icon}
      {label ?? s.word}
    </span>
  );
}

export function Chip({ tone = "neu", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx(BADGE, TONE[tone])}>{children}</span>;
}

/** An alert line: tint, hairline border, 8 px corners; the title says what happened, the action sits on the right. */
export function Banner({ tone = "info", title, children, action }: { tone?: Tone; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[8px] border px-3.5 py-2.5 text-[14px]", TONE[tone])}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-0.5 text-[13px]">{children}</div>}
      </div>
      {action}
    </div>
  );
}
