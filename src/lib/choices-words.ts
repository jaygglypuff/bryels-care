import type { OrderLineChoice } from "@/db/schema";

/**
 * ADR-144: the customer's choices of an order line in words, the same on the order, the pick list, the delivery
 * receipt and the production order: "Scent: Lavender · Label: 'For Isla Spa'" (typed text in quotes). Empty when none.
 * Pure (no server import) so sales, production and the screens share it.
 */
export function choicesWords(choices: readonly Pick<OrderLineChoice, "group" | "kind" | "value">[] | null | undefined): string {
  if (!choices?.length) return "";
  return choices.map((c) => `${c.group}: ${c.kind === "text" ? `'${c.value}'` : c.value}`).join(" · ");
}
