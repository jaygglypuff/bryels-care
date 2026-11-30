/**
 * ADR-143 R1: the ONE table of status words, colours and icons for every screen (docs/ui/rules.md).
 *
 * Pure (no React): server pages, client components, history lines, option lists and unit tests read it. `StatusChip`
 * (src/ui/status.tsx) draws it. The stored states and the state machines are unchanged; only the words people read
 * live here.
 *
 * How it works:
 *   - `COMMON` holds the word of a stored status that means the same thing everywhere ("submitted" = "Waiting for
 *     approval", "cancelled" = "Cancelled", "partially_paid" = "Partly paid").
 *   - `KINDS` holds, per kind of record, only the states whose meaning differs from `COMMON` (a shipment's "draft" is
 *     "Getting from shelf"; a lot's "rejected" is "Not OK – don't use") and the states only that kind has.
 *   - A chip says WHERE a record is, never what to do next: that is the record page's "Next step" line (R17).
 *
 * Unit test: tests/unit/ui-rules-adr143.test.ts (every module status has a word; no word tables elsewhere).
 */

export type StatusTone = "ok" | "warn" | "bad" | "info" | "neu" | "q" | "hold" | "exp" | "rej" | "appr";
export type StatusIcon = "draft" | "wait" | "ok" | "stop" | "truck" | "x" | "box" | "lock" | "clock" | "alert" | "check" | "send" | "undo" | "book" | "wrench" | "list";
export type StatusLook = { word: string; tone: StatusTone; icon: StatusIcon };

const L = (word: string, tone: StatusTone, icon: StatusIcon): StatusLook => ({ word, tone, icon });

/** One word per stored status, for every kind that means the same thing by it. */
export const COMMON: Readonly<Record<string, StatusLook>> = {
  // writing and approving
  draft: L("Draft", "neu", "draft"),
  submitted: L("Waiting for approval", "appr", "wait"),
  pending_approval: L("Waiting for approval", "appr", "wait"),
  awaiting_approval: L("Waiting for approval", "appr", "wait"),
  approved: L("Approved", "info", "ok"),
  rejected: L("Not approved", "rej", "x"),
  cancelled: L("Cancelled", "neu", "x"),
  voided: L("Undone (kept on record)", "neu", "undo"),
  reversed: L("Undone (kept on record)", "neu", "undo"),
  // working
  planned: L("Planned", "neu", "draft"),
  pending: L("Not started", "neu", "wait"),
  open: L("Open", "info", "draft"),
  in_progress: L("In progress", "info", "draft"),
  on_hold: L("Stopped by QA", "hold", "stop"),
  closed: L("Done", "neu", "ok"),
  completed: L("Done", "ok", "ok"),
  done: L("Done", "ok", "ok"),
  failed: L("Failed", "rej", "x"),
  // lots and batches (glossary, docs/help/words.md)
  released: L("OK to use", "ok", "ok"),
  quarantine: L("Waiting for QA check", "q", "lock"),
  quarantined: L("Waiting for QA check", "q", "lock"),
  awaiting_qc: L("Waiting for QA check", "appr", "wait"),
  expired: L("Expired", "exp", "clock"),
  recalled: L("Recalled – don't use", "bad", "alert"),
  materials_staged: L("Materials ready", "info", "draft"),
  in_process: L("Being made", "info", "draft"),
  dispensed: L("Weighed", "ok", "ok"),
  exception: L("Problem", "warn", "alert"),
  // orders, deliveries and money
  confirmed: L("Confirmed", "info", "ok"),
  allocated: L("Set aside", "appr", "box"),
  picking: L("Getting from shelf", "appr", "box"),
  picked: L("Waiting for second check", "warn", "wait"),
  packed: L("Ready to send out", "appr", "box"),
  partially_shipped: L("Partly sent out", "warn", "truck"),
  shipped: L("Sent out", "ok", "truck"),
  dispatched: L("Sent out", "ok", "truck"),
  delivered: L("Delivered", "ok", "ok"),
  returned: L("Came back", "warn", "undo"),
  invoiced: L("Billed", "ok", "ok"),
  sent: L("Sent", "info", "send"),
  partially_received: L("Partly delivered", "q", "truck"),
  received: L("All delivered", "ok", "box"),
  issued: L("In the books – not paid yet", "info", "send"),
  partially_paid: L("Partly paid", "warn", "clock"),
  paid: L("Paid", "ok", "ok"),
  posted: L("Saved", "ok", "book"),
  verified: L("Checked", "ok", "ok"),
  acknowledged: L("Seen", "ok", "ok"),
  // set-up records
  active: L("Active", "ok", "ok"),
  inactive: L("Not used", "neu", "x"),
  retired: L("No longer used", "neu", "lock"),
  discontinued: L("No longer made", "neu", "lock"),
  blocked: L("Blocked", "hold", "stop"),
  down: L("Not working", "warn", "alert"),
  overdue: L("Late", "bad", "alert"),
};

/** Kinds of record with words of their own (only where the same code means something else, or only they have it). */
export const KINDS = {
  lot: {
    rejected: L("Not OK – don't use", "rej", "x"),
    expired: L("Expired – don't use", "exp", "clock"),
  },
  /** What an item's stock is like (read model `stockByItem`): derived, not stored. */
  stock_state: {
    ok: L("OK to use", "ok", "ok"),
    expiring: L("Expiring soon", "warn", "clock"),
    waiting: L("Waiting for QA check", "q", "lock"),
    on_hold: L("Stopped by QA", "hold", "stop"),
    low: L("Low stock", "warn", "alert"),
    expired: L("Expired – don't use", "exp", "clock"),
    rejected: L("Not OK – don't use", "rej", "x"),
    recalled: L("Recalled – don't use", "bad", "alert"),
  },
  batch: {
    rejected: L("Not OK – don't use", "rej", "x"),
    closed: L("Done", "neu", "ok"),
  },
  /** Production order (ADR-074): a new order waits for approval (QA6 P-18); "quality_check" waits for QA. */
  production_order: {
    draft: L("Waiting for approval", "appr", "wait"),
    approved: L("Approved", "info", "ok"),
    quality_check: L("Quality check", "appr", "wait"),
    failed: L("Not OK – don't use", "rej", "x"),
  },
  customer_order: {
    submitted: L("Waiting for approval", "warn", "wait"),
    pending_approval: L("Waiting for approval", "warn", "wait"),
    packed: L("Box checked", "appr", "box"),
    voided: L("Cancelled", "neu", "x"),
  },
  /** Price offers (ADR-131): "Sent" only once it really reached the customer. */
  quote: {
    sent: L("Ready to give the customer", "info", "draft"),
    sent_given: L("Given to the customer", "info", "truck"),
    accepted: L("Customer said yes", "ok", "ok"),
    rejected: L("Customer said no", "rej", "x"),
    expired: L("Too old", "exp", "clock"),
    converted: L("Made into an order", "ok", "ok"),
    pending_approval: L("Waiting for approval", "warn", "wait"),
    voided: L("Cancelled", "neu", "x"),
  },
  price_list: {
    approved: L("Approved", "ok", "ok"),
    effective: L("In use now", "ok", "ok"),
    scheduled: L("Starts later", "info", "clock"),
  },
  customer: {
    prospect: L("New, not buying yet", "info", "draft"),
    on_hold: L("Stopped: unpaid bills", "hold", "stop"),
    inactive: L("Not buying any more", "neu", "x"),
  },
  /** Shipments: a shipment starts as "draft" while the goods are being taken off the shelf. */
  shipment: {
    draft: L("Getting from shelf", "info", "box"),
    in_progress: L("Getting from shelf", "info", "box"),
    completed: L("Got everything", "ok", "ok"),
  },
  customer_return: {
    approved: L("Approved", "info", "box"),
    received: L("Back in, waiting for QA check", "q", "lock"),
    inspected: L("QA decided", "ok", "ok"),
  },
  invoice: {},
  bill: {
    posted: L("In the books – to pay", "info", "book"),
    disputed: L("Does not match – check it", "bad", "alert"),
  },
  payment: {
    recorded: L("Saved to the books", "ok", "book"),
    reconciled: L("Checked with the bank", "ok", "ok"),
  },
  credit_note: {
    applied: L("Taken off the invoice", "ok", "ok"),
  },
  expense: {
    posted: L("To pay back", "info", "book"),
    paid: L("Paid back", "ok", "ok"),
  },
  period: {
    open: L("Open", "ok", "draft"),
    locked: L("Closed (locked)", "hold", "lock"),
  },
  tax: {
    proposed: L("Waiting for the accountant's check", "warn", "wait"),
  },
  purchase_request: {
    approved: L("Approved", "ok", "ok"),
    converted: L("Ordered", "info", "send"),
  },
  purchase_order: {
    sent: L("Sent to the supplier", "info", "send"),
  },
  /** One line of a purchase order. */
  po_line: {
    open: L("Still coming", "info", "truck"),
    received: L("All here", "ok", "box"),
    short_closed: L("Rest not coming", "neu", "x"),
  },
  supplier_return: {
    posted: L("Sent back", "ok", "truck"),
  },
  /** Deliveries in (goods receipts). */
  goods_receipt: {
    posted: L("Saved to stock", "ok", "ok"),
  },
  supplier: {
    approved: L("OK to buy from", "ok", "ok"),
    conditional: L("OK with conditions", "warn", "wait"),
    new: L("New – QA to check", "warn", "draft"),
    suspended: L("Stopped – do not buy", "bad", "x"),
  },
  inspection: {
    in_progress: L("Testing", "info", "check"),
    awaiting_review: L("Waiting for a second QA person", "appr", "wait"),
    approved: L("Checked", "ok", "ok"),
    rejected: L("Not accepted – test again", "rej", "x"),
  },
  deviation: {
    open: L("New – QA to look", "bad", "alert"),
    investigating: L("QA is looking into it", "warn", "check"),
  },
  hold: {
    open: L("Stopped by QA", "hold", "stop"),
    investigating: L("QA is looking into it", "appr", "check"),
    closed: L("No longer stopped", "neu", "ok"),
  },
  capa: {
    open: L("New", "warn", "alert"),
    in_progress: L("Being fixed", "info", "wrench"),
    verification: L("Checking the fix works", "appr", "check"),
    closed: L("Done", "ok", "ok"),
  },
  /** One action of a fix-and-prevent plan. */
  capa_action: {
    open: L("To do", "info", "draft"),
    done: L("Done – to be checked", "appr", "wait"),
    verified: L("Checked", "ok", "ok"),
  },
  change_control: {
    implemented: L("Change made – to confirm", "ok", "wrench"),
    closed: L("Done", "ok", "ok"),
  },
  recall: {
    approved: L("Approved", "warn", "alert"),
    notifying: L("Telling customers", "bad", "alert"),
    recovering: L("Getting the products back", "warn", "truck"),
    closed: L("Done", "ok", "ok"),
  },
  complaint: {
    open: L("New – QA to look", "warn", "alert"),
    investigating: L("QA is looking into it", "info", "check"),
    resolved: L("Answered", "appr", "ok"),
  },
  maintenance: {
    open: L("To do", "info", "draft"),
    in_progress: L("Being worked on", "appr", "wrench"),
    on_hold: L("Paused", "hold", "stop"),
    completed: L("Done", "ok", "ok"),
  },
  stock_count: {
    planned: L("Not started", "neu", "draft"),
    in_progress: L("Counting now (shelves locked)", "info", "lock"),
    counted: L("Counted, waiting for the manager", "appr", "list"),
    recount: L("Count again", "warn", "undo"),
    pending_approval: L("Waiting for a second OK", "appr", "wait"),
    posted: L("Saved to stock", "ok", "ok"),
  },
  adjustment: {
    posted: L("Saved to stock", "ok", "ok"),
  },
  pack: {
    open: L("Boxing now", "info", "box"),
    submitted: L("Waiting for the check", "appr", "wait"),
    closed: L("Done", "ok", "ok"),
  },
  takeout: {
    posted: L("Taken out", "ok", "ok"),
  },
  user: {
    invited: L("Not signed in yet", "info", "send"),
    active: L("Active", "ok", "ok"),
    locked: L("Locked", "bad", "lock"),
    deactivated: L("Switched off", "neu", "x"),
  },
  /** Recipe, steps, how-to sheet and label versions. */
  version: {
    pending_approval: L("Waiting for approval", "appr", "wait"),
    approved: L("Approved", "ok", "ok"),
    effective: L("In use", "ok", "ok"),
    scheduled: L("Approved, starts later", "info", "clock"),
    superseded: L("Old version", "exp", "clock"),
  },
  /** Label and printout layouts (QA approves them). */
  template: {
    approved: L("OK for printing", "ok", "ok"),
  },
  /** A label print job. */
  label_job: {
    queued: L("Waiting", "neu", "draft"),
    rendering: L("Getting ready", "info", "wait"),
    ready: L("Ready to print", "info", "send"),
    printed: L("Printed", "ok", "ok"),
    failed: L("Did not print", "bad", "x"),
  },
  /** ADR-145 new product requests, staff words (src/modules/sales/product-request-rules.ts). */
  product_request: {
    new: L("New", "warn", "alert"),
    being_looked_at: L("Being looked at", "info", "draft"),
    price_offer_sent: L("Price offer sent", "appr", "send"),
    sample_being_made: L("Sample being made", "info", "wrench"),
    sample_sent: L("Sample sent", "appr", "truck"),
    sample_ok: L("Sample OK", "ok", "check"),
    product_made_ready: L("Product made ready", "info", "list"),
    done: L("Done", "ok", "ok"),
    declined: L("Declined", "rej", "x"),
    withdrawn: L("Withdrawn", "neu", "undo"),
  },
  /** ADR-145 the same states in the customer's words (portal). */
  product_request_customer: {
    new: L("We got it", "info", "check"),
    being_looked_at: L("We are looking at it", "info", "draft"),
    price_offer_sent: L("Price offer for you", "warn", "send"),
    sample_being_made: L("We are making a sample", "info", "wrench"),
    sample_sent: L("Sample sent to you", "warn", "truck"),
    sample_ok: L("You said the sample is OK", "ok", "check"),
    product_made_ready: L("Getting the product ready", "info", "list"),
    done: L("Ready to order", "ok", "ok"),
    declined: L("We cannot make it", "rej", "x"),
    withdrawn: L("You took it back", "neu", "undo"),
  },
  /** ADR-145 a QA/regulatory checklist item on a product request. */
  product_request_check: {
    open: L("Open", "warn", "wait"),
    done: L("Done", "ok", "ok"),
    not_needed: L("Not needed", "neu", "x"),
  },
  /** Products and sellable items. */
  item: {
    active: L("Ready to use", "ok", "ok"),
  },
} as const satisfies Record<string, Record<string, StatusLook>>;

export type StatusKind = keyof typeof KINDS;

/** Unknown codes never show as code: "partly_done" → "Partly done". */
export function humanize(code: string): string {
  const s = code.replace(/_/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : "—";
}

/** The look of a status for a kind of record: the kind's own word, else the common one, else the code in words. */
export function statusLook(status: string | null | undefined, kind?: StatusKind): StatusLook {
  if (!status) return L("—", "neu", "draft");
  const own = kind ? (KINDS[kind] as Record<string, StatusLook>)[status] : undefined;
  return own ?? COMMON[status] ?? L(humanize(status), "neu", "draft");
}

/** The word alone (history lines, option lists, banners). */
export const statusWord = (status: string | null | undefined, kind?: StatusKind): string => statusLook(status, kind).word;

/** The word in a sentence ("sent for approval" style lower case: "waiting for approval"). */
export const statusWordLower = (status: string | null | undefined, kind?: StatusKind): string => {
  const w = statusWord(status, kind);
  // "OK to use" and "QA decided" keep their capitals.
  return w === "—" || /^[A-Z]{2}/.test(w) ? w : w[0].toLowerCase() + w.slice(1);
};
