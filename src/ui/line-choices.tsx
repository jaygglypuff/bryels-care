"use client";
import Decimal from "decimal.js";
import { Field, Input, Select } from "@/ui/core";
import { fmtMoney } from "@/lib/qty";

/**
 * ADR-144: the customer's choices on one order line (Scent, Text on the label …), the same control on the staff order
 * form and in the customer portal. "Pick one" is a select (with "+₱5.00 a piece" when an option costs more); a typed
 * choice is a text box with its maximum length. Values are group id → option id or the typed text. The server checks
 * every choice again (required, offered to this customer, length); nothing typed here changes a price.
 */
export type ChoiceGroupOption = {
  id: string;
  name: string;
  kind: "pick_one" | "text";
  required: boolean;
  maxLength: number | null;
  values: { id: string; label: string; extraAmount: string }[];
};

/** The extra price per piece of the chosen options. */
export function extraOf(groups: readonly ChoiceGroupOption[], value: Record<string, string>): Decimal {
  let sum = new Decimal(0);
  for (const g of groups) {
    if (g.kind !== "pick_one") continue;
    const v = g.values.find((x) => x.id === value[g.id]);
    if (v) sum = sum.plus(v.extraAmount);
  }
  return sum;
}

/** "Scent: Lavender · Text on the label: 'For Isla Spa'" from the form values (the server stores the same words). */
export function wordsOf(groups: readonly ChoiceGroupOption[], value: Record<string, string>): string {
  const out: string[] = [];
  for (const g of groups) {
    const raw = (value[g.id] ?? "").trim();
    if (!raw) continue;
    if (g.kind === "text") out.push(`${g.name}: '${raw.replace(/\s+/g, " ")}'`);
    else {
      const v = g.values.find((x) => x.id === raw);
      if (v) out.push(`${g.name}: ${v.label}`);
    }
  }
  return out.join(" · ");
}

export function LineChoices({
  groups,
  value,
  onChange,
  errors = {},
  errorPrefix = "",
  idPrefix,
  pricesVisible = true,
  namePrefix,
  legend = "Customer's choices",
}: {
  groups: readonly ChoiceGroupOption[];
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  errors?: Record<string, string>;
  /** Field-error key before the group id (e.g. "lines.0.choices."). */
  errorPrefix?: string;
  idPrefix: string;
  pricesVisible?: boolean;
  /** When set, each choice is also a named form field `${namePrefix}${groupId}` (the portal form posts them). */
  namePrefix?: string;
  /** The box title: "Customer's choices" for staff, "Your choices" in the portal. */
  legend?: string;
}) {
  if (!groups.length) return null;
  return (
    <fieldset className="mt-3 rounded-[8px] border border-line bg-surface-2 px-3 py-2" data-testid="line-choices">
      <legend className="px-1 text-[12.5px] font-semibold text-fg-2">{legend}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {groups.map((g) => {
          const id = `${idPrefix}-${g.id}`;
          // A "choose / type it" error from the last try goes away once the person has filled the choice in.
          const raw = errors[`${errorPrefix}${g.id}`];
          const filled = (value[g.id] ?? "").trim() !== "";
          const err = raw && filled && /^(.*: )?(Choose|Type) the /.test(raw) ? undefined : raw;
          const label = g.required ? g.name : `${g.name} (if wanted)`;
          if (g.kind === "text") {
            const v = value[g.id] ?? "";
            return (
              <Field key={g.id} label={label} htmlFor={id} error={err} hint={g.maxLength ? `Up to ${g.maxLength} letters (${v.length} now)` : undefined}>
                <Input id={id} name={namePrefix ? `${namePrefix}${g.id}` : undefined} maxLength={g.maxLength ?? 200} value={v} autoComplete="off" onChange={(e) => onChange({ ...value, [g.id]: e.target.value })} aria-invalid={err ? true : undefined} />
              </Field>
            );
          }
          return (
            <Field key={g.id} label={label} htmlFor={id} error={err}>
              <Select id={id} name={namePrefix ? `${namePrefix}${g.id}` : undefined} value={value[g.id] ?? ""} onChange={(e) => onChange({ ...value, [g.id]: e.target.value })} aria-invalid={err ? true : undefined}>
                <option value="">{g.required ? `Choose the ${g.name.toLowerCase()}…` : "None"}</option>
                {g.values.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                    {pricesVisible && new Decimal(v.extraAmount).gt(0) ? ` (+${fmtMoney(v.extraAmount)} a piece)` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          );
        })}
      </div>
    </fieldset>
  );
}
