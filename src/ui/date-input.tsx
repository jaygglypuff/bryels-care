"use client";
import { useState, type ComponentProps } from "react";
import { Input } from "./core";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"] as const;

/** "2026-12-03" → "Thu 3 Dec 2026" (a calendar day, no time zone); "" when not a full date. Pure, unit tested. */
export function dayInWords(v: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[3])) return "";
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * ADR-143 R9: the ONE date field. A native date box (the phone's own calendar) with the picked day in words under
 * it ("Thu 3 Dec 2026"), because the box itself shows the browser's order (12/03/2026 reads as 12 March to many
 * people). The value sent is always "YYYY-MM-DD". Works controlled (`value` + `onChange`) and uncontrolled
 * (`defaultValue`), in server pages and client forms. `words={false}` for tight filter rows.
 */
export function DateInput({ words = true, onChange, ...props }: Omit<ComponentProps<"input">, "type"> & { words?: boolean }) {
  const [own, setOwn] = useState<string>(String(props.defaultValue ?? ""));
  const shown = dayInWords(props.value !== undefined ? String(props.value ?? "") : own);
  const input = (
    <Input
      {...props}
      type="date"
      onChange={(e) => {
        setOwn(e.target.value);
        onChange?.(e);
      }}
    />
  );
  if (!words) return input;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {input}
      <span className="min-h-[16px] text-[12px] text-fg-2 tabular" aria-live="polite" data-testid="date-in-words">
        {shown}
      </span>
    </span>
  );
}
