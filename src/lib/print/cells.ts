import { fmtDate, fmtDateTime } from "@/lib/qty";

/**
 * ADR-147 S-4: report cells on paper. Exports (CSV, Excel) keep the raw values; the printed page shows numbers with
 * thousands separators (decimals kept as they are, never through a float), dates with the month in words and status
 * codes as words.
 */
export function groupDigits(v: string): string {
  const m = /^(-?)(\d+)(\.\d+)?$/.exec(v.trim());
  if (!m) return v;
  return `${m[1]}${m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${m[3] ?? ""}`;
}

export function printCell(value: unknown, col: { key: string; numeric?: boolean }): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (col.numeric) return groupDigits(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return fmtDate(`${s}T00:00:00+08:00`);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return fmtDateTime(s);
  if (/status|state|kind/i.test(col.key) && /^[a-z]+(_[a-z]+)*$/.test(s)) {
    const w = s.replace(/_/g, " ");
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  return s;
}
