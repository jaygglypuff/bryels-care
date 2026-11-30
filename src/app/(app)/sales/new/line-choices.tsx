"use client";
import type Decimal from "decimal.js";
import type { OrderEntryProductExtras } from "@/modules/sales";
import { LineChoices as Choices, extraOf, wordsOf, type ChoiceGroupOption } from "@/ui/line-choices";

/** ADR-144: the choices this customer may pick (options limited to other customers left out; empty pick-one groups dropped). */
export function offeredFor(x: OrderEntryProductExtras | undefined, customerId: string): ChoiceGroupOption[] {
  if (!x) return [];
  return x.groups
    .map((g) => ({ ...g, values: g.values.filter((v) => v.customerIds === null || (!!customerId && v.customerIds.includes(customerId))) }))
    .filter((g) => g.kind === "text" || g.values.length > 0);
}

export const choicesExtra = (x: OrderEntryProductExtras | undefined, value: Record<string, string>, customerId: string): Decimal => extraOf(offeredFor(x, customerId), value);
export const choicesSummary = (x: OrderEntryProductExtras | undefined, value: Record<string, string>): string => (x ? wordsOf(x.groups, value) : "");

export function LineChoices({
  extras,
  customerId,
  ...rest
}: { extras: OrderEntryProductExtras | undefined; customerId: string } & Omit<Parameters<typeof Choices>[0], "groups">) {
  return <Choices groups={offeredFor(extras, customerId)} {...rest} />;
}
