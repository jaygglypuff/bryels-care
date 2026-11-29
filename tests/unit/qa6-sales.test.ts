/**
 * QA round 6, sales and money (ADR-140, docs/qa/round6-sales.md): the pure and screen-level parts of the fixes.
 * The money rules themselves are tested on a real database in tests/integration/finance/qa6-sales-money.test.ts.
 */
import * as React from "react";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DomainError, toActionState } from "@/lib/errors";
import { appliedFollowing, leftOverAfter } from "@/modules/finance/payment-prefill";
import { aheadOrOwed } from "@/lib/statement-words";
import { invoiceGivenWords } from "@/lib/send-words";
import { activeTabHref } from "@/app/(app)/tab-match";

(globalThis as unknown as { React: typeof React }).React = React;
vi.mock("@/app/(app)/approvals/actions", () => ({ decideApprovalAction: async () => ({ ok: true }) }));

const src = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("S-31 To approve: one tap decides only the item the person tapped", () => {
  it("the side panel and its decision start fresh for each item", () => {
    const page = src("src/app/(app)/approvals/page.tsx");
    expect(page).toMatch(/<Detail key=\{selected\.id\}/);
    expect(page).toMatch(/<InlineDecision key=\{a\.id\}/);
    expect(page).toContain("<DecisionNotice />");
  });
  it("a decision is announced in a place that stays, naming the item", async () => {
    const { announceDecision, lastDecision, DecisionNotice } = await import("@/app/(app)/approvals/forms");
    expect(lastDecision()).toBeNull();
    announceDecision("Approved: customer order SO-26-00005 from Mara Santos.");
    expect(lastDecision()?.message).toBe("Approved: customer order SO-26-00005 from Mara Santos.");
    // Server markup never shows a stale notice (the store is per browser tab).
    expect(renderToStaticMarkup(createElement(DecisionNotice))).toContain('role="status"');
  });
});

describe("S-04 field messages drop machine codes", () => {
  it("the field error reads like the main message", () => {
    const s = toActionState(new DomainError("validation", "OVER_APPLICATION: the invoice has ₱3,880.00 open.", { field: "amount" }));
    expect(s?.fieldErrors?.amount).toBe("The invoice has ₱3,880.00 open.");
    expect(s?.message).toBe("The invoice has ₱3,880.00 open.");
  });
});

describe("S-05 a payment bigger than the invoice", () => {
  it("the invoice's box follows the payment up to what is still to pay", () => {
    expect(appliedFollowing("4000", "2880.00")).toBe("2880.00");
    expect(appliedFollowing("1500", "2880.00")).toBe("1500");
    expect(appliedFollowing("", "2880.00")).toBe("");
    expect(appliedFollowing("abc", "2880.00")).toBe("abc");
  });
  it("says what is kept for later", () => {
    expect(leftOverAfter("4000", "2880.00")).toBe("1120.00");
    expect(leftOverAfter("2880", "2880.00")).toBeNull();
    expect(leftOverAfter("x", "2880.00")).toBeNull();
  });
});

describe("S-06 part-paid invoice words", () => {
  it("says what is still to pay", () => {
    expect(invoiceGivenWords("printed", "29 Nov 2026", { status: "partially_paid", stillToPay: "3880.0000" })).toBe("Given to the customer on 29 Nov 2026 (printed) – part paid: ₱3,880.00 still to pay");
    expect(invoiceGivenWords("printed", "29 Nov 2026", { status: "issued", stillToPay: "8880" })).toBe("Given to the customer on 29 Nov 2026 (printed) – not paid yet");
    expect(invoiceGivenWords("printed", "29 Nov 2026")).toBe("Given to the customer on 29 Nov 2026 (printed) – not paid yet");
  });
});

describe("S-08 money paid ahead is never a negative 'owe'", () => {
  it("words for owed, nothing, and paid ahead", () => {
    expect(aheadOrOwed("8880.00")).toEqual({ label: "They owe us", amount: "8880.00", facts: "Still owes us" });
    expect(aheadOrOwed("0")).toEqual({ label: "They owe us", amount: "0", facts: "Owes nothing" });
    expect(aheadOrOwed("-1120.00")).toEqual({ label: "Paid ahead: we keep this for them", amount: "1120.00", facts: "Paid ahead" });
  });
});

describe("S-09 phone bar lights the right tab", () => {
  const tabs = [
    { href: "/finance", also: [] },
    { href: "/finance/invoices", also: ["/finance/payments", "/finance/statements", "/finance/credit-notes"] },
    { href: "/finance/bills", also: ["/finance/expenses"] },
  ];
  it("money pages light Money in or Money out, not Home", () => {
    expect(activeTabHref(tabs, "/finance")).toBe("/finance");
    expect(activeTabHref(tabs, "/finance/payments/new")).toBe("/finance/invoices");
    expect(activeTabHref(tabs, "/finance/statements/abc")).toBe("/finance/invoices");
    expect(activeTabHref(tabs, "/finance/credit-notes")).toBe("/finance/invoices");
    expect(activeTabHref(tabs, "/finance/expenses/1")).toBe("/finance/bills");
    expect(activeTabHref(tabs, "/finance/invoices/1")).toBe("/finance/invoices");
    expect(activeTabHref(tabs, "/sales")).toBeNull();
  });
});

describe("S-07, S-10, S-13, S-14 screens", () => {
  it("the 'saved as a draft' note shows only for a draft, without a second Next", () => {
    const pay = src("src/app/(app)/finance/payments/[id]/page.tsx");
    expect(pay).toContain('{created && p.status === "draft" && (');
    expect(pay).not.toContain("Next: save it to the books (one step).");
    expect(src("src/app/(app)/finance/credit-notes/[id]/page.tsx")).toContain('{created && c.status === "draft" && (');
  });
  it("choosing the full void ticks 'Give back the whole invoice' or says why it cannot", () => {
    const f = src("src/app/(app)/finance/credit-notes/new/credit-note-form.tsx");
    expect(f).toContain('if (code === "invoice_void" && canVoid) setVoids(true);');
    expect(f).toContain("cannot be given back whole");
  });
  it("the To approve row of a customer return says what came back and why", () => {
    const d = src("src/modules/action-centre/detectors.ts");
    expect(d).toMatch(/approval\.customer_return[\s\S]{0,900}detail: \[r\.what, r\.why\]/);
  });
  it("the board shows the approval reason only while the order waits for approval", () => {
    expect(src("src/modules/sales/orders-board.ts")).toContain('reasons: status === "pending_approval" || status === "submitted" ? (o.approvalReasons ?? []) : [],');
  });
});

describe("S-12, S-15, S-16 words", () => {
  it("no doubled (explain), no PHP code, no 'ask finance' to finance", () => {
    expect(src("src/app/(app)/sales/returns/forms.tsx")).toMatch(/requiresNote && !\/\\\(explain\\\)\/i\.test/);
    expect(src("src/app/(app)/sales/customers/[id]/portal-access.tsx")).toContain('i.currency === "PHP" ? fmtMoney(i.priceFrom)');
    expect(src("src/app/(app)/finance/statements/page.tsx")).not.toContain("Ask finance");
  });
});
