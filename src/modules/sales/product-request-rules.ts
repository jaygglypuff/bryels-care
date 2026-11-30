/**
 * ADR-145 "Ask for a new product": the state machine `product_request` and its words, without database access
 * (unit-tested in tests/unit/product-request-rules.test.ts).
 *
 *   new → being_looked_at → price_offer_sent → sample_being_made → sample_sent → sample_ok → product_made_ready → done
 *
 * plus `declined` (Bryel's Care says no, with a reason) from every open state, and `withdrawn` (the customer takes it
 * back) while nothing is decided yet (up to "sample sent"). A "not OK" on the sample sends it back to
 * "sample being made" with the customer's comments; "Change the offer" sends an offer back to "being looked at".
 *
 * Who may make each move (`by`):
 *   - `sales`      the sales desk: `sales.product_request.edit` at the request's site;
 *   - `production` production / R&D, who make the sample: `masterdata.formula.edit` at the site;
 *   - `customer`   the customer in the portal (`portal.product_request.create`, Buyer) or the sales desk on the
 *                  customer's behalf (`sales.product_request.edit`, recorded as "on behalf of the customer");
 *   - `decline`    `sales.product_request.void` at the site, with a reason.
 */
import type { PRODUCT_REQUEST_KINDS, PRODUCT_REQUEST_STATUSES } from "@/db/schema/product-requests";

export type ProductRequestStatus = (typeof PRODUCT_REQUEST_STATUSES)[number];
export type ProductRequestKind = (typeof PRODUCT_REQUEST_KINDS)[number];
export type ProductRequestActor = "sales" | "production" | "customer" | "decline";

export type ProductRequestMove = { to: ProductRequestStatus; by: readonly ProductRequestActor[] };

export const PRODUCT_REQUEST_TRANSITIONS: Readonly<Record<ProductRequestStatus, readonly ProductRequestMove[]>> = {
  new: [
    { to: "being_looked_at", by: ["sales"] },
    { to: "declined", by: ["decline"] },
    { to: "withdrawn", by: ["customer"] },
  ],
  being_looked_at: [
    { to: "price_offer_sent", by: ["sales"] },
    { to: "declined", by: ["decline"] },
    { to: "withdrawn", by: ["customer"] },
  ],
  price_offer_sent: [
    { to: "sample_being_made", by: ["customer", "sales"] },
    { to: "being_looked_at", by: ["sales"] },
    { to: "declined", by: ["decline"] },
    { to: "withdrawn", by: ["customer"] },
  ],
  sample_being_made: [
    { to: "sample_sent", by: ["production"] },
    { to: "declined", by: ["decline"] },
    { to: "withdrawn", by: ["customer"] },
  ],
  sample_sent: [
    { to: "sample_ok", by: ["customer"] },
    { to: "sample_being_made", by: ["customer"] },
    { to: "declined", by: ["decline"] },
    { to: "withdrawn", by: ["customer"] },
  ],
  sample_ok: [
    { to: "product_made_ready", by: ["sales", "production"] },
    { to: "declined", by: ["decline"] },
  ],
  product_made_ready: [
    { to: "done", by: ["sales"] },
    { to: "declined", by: ["decline"] },
  ],
  done: [],
  declined: [],
  withdrawn: [],
};

export const PRODUCT_REQUEST_FINAL: readonly ProductRequestStatus[] = ["done", "declined", "withdrawn"];
export const isFinalRequest = (s: string) => (PRODUCT_REQUEST_FINAL as readonly string[]).includes(s);
/** The customer may still take the request back (nothing decided yet). */
export const canWithdraw = (s: string) => moveOf(s, "withdrawn") !== null;

export function moveOf(from: string, to: string): ProductRequestMove | null {
  return (PRODUCT_REQUEST_TRANSITIONS[from as ProductRequestStatus] ?? []).find((m) => m.to === to) ?? null;
}

export function canMoveRequest(from: string, to: string, by: ProductRequestActor): boolean {
  return moveOf(from, to)?.by.includes(by) ?? false;
}

/** Staff words per status (also in the one status table, src/ui/status-words.ts kind `product_request`). */
export const PRODUCT_REQUEST_STATUS_LABEL: Record<ProductRequestStatus, string> = {
  new: "New",
  being_looked_at: "Being looked at",
  price_offer_sent: "Price offer sent",
  sample_being_made: "Sample being made",
  sample_sent: "Sample sent",
  sample_ok: "Sample OK",
  product_made_ready: "Product made ready",
  done: "Done",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

/** What the customer reads (src/ui/status-words.ts kind `product_request_customer`). */
export const PRODUCT_REQUEST_CUSTOMER_LABEL: Record<ProductRequestStatus, string> = {
  new: "We got it",
  being_looked_at: "We are looking at it",
  price_offer_sent: "Price offer for you",
  sample_being_made: "We are making a sample",
  sample_sent: "Sample sent to you",
  sample_ok: "You said the sample is OK",
  product_made_ready: "Getting the product ready",
  done: "Ready to order",
  declined: "We cannot make it",
  withdrawn: "You took it back",
};

/** "What happens next" for the customer, one line per status. */
export const PRODUCT_REQUEST_CUSTOMER_NEXT: Record<ProductRequestStatus, string> = {
  new: "Our sales team will look at your request and write to you here.",
  being_looked_at: "Our sales team is working out the price, the minimum and how long it takes. You will see a price offer here.",
  price_offer_sent: "Read the price offer. If it is OK, tap \"Yes, make a sample\". If not, write to us below.",
  sample_being_made: "We are making a sample for you. We will tell you here when it is sent.",
  sample_sent: "When you have the sample, tell us here: is it OK, or what should we change?",
  sample_ok: "Thank you. We are now setting up the product and its checks.",
  product_made_ready: "The product is being set up. When it is ready you can order it.",
  done: "The product is ready. Ask your sales contact to add it to your orders.",
  declined: "We are sorry. The reason is written below.",
  withdrawn: "You took this request back. Nothing more happens.",
};

export const PRODUCT_REQUEST_KIND_LABEL: Record<ProductRequestKind, string> = { soap: "Soap", lotion: "Lotion", cream: "Cream", other: "Other" };

/** Who is waiting for whom, in staff words (the record page's "Next" line). */
export const PRODUCT_REQUEST_STAFF_NEXT: Record<ProductRequestStatus, string> = {
  new: "Next: sales takes the request (\"I'll look at it\").",
  being_looked_at: "Next: sales writes the price offer (price per piece, minimum, days to make).",
  price_offer_sent: "Waiting for the customer to say yes to the offer (or sales says it for them).",
  sample_being_made: "Next: production makes the sample and marks it sent.",
  sample_sent: "Waiting for the customer to say if the sample is OK (or sales says it for them).",
  sample_ok: "Next: make the product (a draft), link the recipe, finish the required checks, then \"Product made ready\".",
  product_made_ready: "Next: when the product is active, sales marks the request done.",
  done: "Done. The product is in the product list.",
  declined: "Declined. Nothing more to do.",
  withdrawn: "The customer took it back. Nothing more to do.",
};

/** States whose new-request card shows in sales' "Needs me" (A-NPR-08). */
export const SALES_ATTENTION: readonly ProductRequestStatus[] = ["new", "sample_ok"];
/** State whose card shows in production's "Needs me". */
export const PRODUCTION_ATTENTION: readonly ProductRequestStatus[] = ["sample_being_made"];

/** A checklist row copied from the setting; required items still open block "product made ready". */
export type ChecklistItem = { code: string; label: string; required: boolean };
export function openRequiredChecks(rows: readonly { required: boolean; status: string; label: string }[]): string[] {
  return rows.filter((r) => r.required && r.status === "open").map((r) => r.label);
}
