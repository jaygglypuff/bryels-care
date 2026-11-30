/**
 * ADR-143 (docs/ui/rules.md, docs/qa/ui-audit.md): guards for the app-wide UI rules that a code check can see.
 * R1 one status table · R6 one money format · R9 one date field · R12 Help per role · R11/R3 menus · R14 not-found ·
 * R19 a field error once · R20 no browser pop-ups.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COMMON, KINDS, statusLook, statusWord, statusWordLower, type StatusKind } from "@/ui/status-words";

import { fmtMoney } from "@/lib/qty";


import { ROLE_GUIDES, loadGuide } from "@/ui/help/guides";
import { guideKeyFor } from "@/ui/help/screen-guides";
import { buildNav, groupEntries, NAV } from "@/app/(app)/nav";
import { ROLE_BUNDLES, type Permission } from "@/lib/permissions";

// The unit runner compiles JSX with the classic runtime; the UI modules are imported after this line.
(globalThis as unknown as { React: typeof React }).React = React;
const { StatusChip } = await import("@/ui/status");
const { dayInWords } = await import("@/ui/date-input");
const { formMessageShown } = await import("@/ui/form");

const ROOT = join(__dirname, "../..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = join(dir, f);
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (/\.(tsx?|cjs)$/.test(f)) out.push(p);
  }
  return out;
}
const APP = [...walk("src/app"), ...walk("src/ui")];

/** The keys of an object literal `export const NAME ... = { a: "...", b: "..." }` in a source file. */
function keysOf(file: string, name: string): string[] {
  const s = src(file);
  const i = s.indexOf(`${name}`);
  expect(i, `${name} in ${file}`).toBeGreaterThan(-1);
  const open = s.indexOf("{", s.indexOf("=", i));
  const close = s.indexOf("};", open);
  return [...s.slice(open, close).matchAll(/^\s*(?:"([a-z_0-9]+)"|([a-z_0-9]+)):/gm)].map((m) => m[1] ?? m[2]);
}

describe("R1 one status table", () => {
  const MODULE_MAPS: [string, string, StatusKind][] = [
    ["src/modules/sales/orders.ts", "ORDER_STATUS_LABEL", "customer_order"],
    ["src/modules/sales/quotations.ts", "QUOTE_STATUS_LABEL", "quote"],
    ["src/modules/sales/returns-rules.ts", "RETURN_STATUS_LABEL", "customer_return"],
    ["src/modules/sales/fulfilment-state.ts", "SHIPMENT_STATUS_WORD", "shipment"],
    ["src/modules/finance/invoices.ts", "INVOICE_STATUS_LABEL", "invoice"],
    ["src/modules/finance/bills.ts", "BILL_STATUS_LABEL", "bill"],
    ["src/modules/finance/payments.ts", "PAYMENT_STATUS_LABEL", "payment"],
    ["src/modules/finance/expenses.ts", "EXPENSE_STATUS_LABEL", "expense"],
    ["src/modules/finance/credit-notes.ts", "CREDIT_NOTE_STATUS_LABEL", "credit_note"],
    ["src/modules/procurement/state.ts", "PR_STATUS_LABEL", "purchase_request"],
    ["src/modules/procurement/state.ts", "PO_STATUS_LABEL", "purchase_order"],
    ["src/modules/procurement/state.ts", "SR_STATUS_LABEL", "supplier_return"],
    ["src/modules/production/production-order-status.ts", "PRODUCTION_ORDER_LABEL", "production_order"],
    ["src/modules/quality/inspection-rules.ts", "INSPECTION_STATUS_LABEL", "inspection"],
    ["src/modules/quality/capa-rules.ts", "CAPA_STATUS_LABEL", "capa"],
    ["src/modules/quality/capa-rules.ts", "CHANGE_CONTROL_STATUS_LABEL", "change_control"],
    ["src/modules/quality/capa-rules.ts", "RECALL_CASE_STATUS_LABEL", "recall"],
    ["src/modules/quality/complaints-rules.ts", "COMPLAINT_STATUS_LABEL", "complaint"],
    ["src/modules/maintenance/rules.ts", "MWO_STATUS_LABEL", "maintenance"],
    ["src/modules/inventory/takeout-rules.ts", "STATUS_WORDS", "takeout"],
    ["src/modules/sales/product-request-rules.ts", "PRODUCT_REQUEST_STATUS_LABEL", "product_request"],
    ["src/modules/sales/product-request-rules.ts", "PRODUCT_REQUEST_CUSTOMER_LABEL", "product_request_customer"],
  ];
  it.each(MODULE_MAPS)("every state of %s %s has a word in the table (%s)", (file, name, kind) => {
    const keys = keysOf(file, name);
    expect(keys.length).toBeGreaterThan(2);
    for (const k of keys) {
      const own = (KINDS[kind] as Record<string, unknown>)[k] ?? COMMON[k];
      expect(own, `${kind}.${k}`).toBeTruthy();
    }
  });

  it("one word per meaning: the states every record shares read the same", () => {
    for (const k of ["invoice", "bill", "purchase_order", "purchase_request", "customer_return", "change_control", "recall", "expense"] as StatusKind[]) {
      expect(statusWord("submitted", k), k).toBe("Waiting for approval");
      expect(statusWord("cancelled", k), k).toBe("Cancelled");
      expect(statusWord("draft", k), k).toBe("Draft");
    }
    expect(statusWord("draft", "production_order")).toBe("Waiting for approval");
    expect(statusWord("partially_paid", "invoice")).toBe("Partly paid");
    expect(statusWord("partially_received", "purchase_order")).toBe("Partly delivered");
    // The glossary words for lots (docs/help/words.md), with and without a kind.
    for (const k of [undefined, "lot", "stock_state"] as const) expect(statusWord(k === "stock_state" ? "ok" : "released", k)).toBe("OK to use");
    expect(statusWord("quarantine", "lot")).toBe("Waiting for QA check");
    expect(statusWord("on_hold", "lot")).toBe("Stopped by QA");
    expect(statusWord("rejected", "lot")).toBe("Not OK – don't use");
  });

  it("no code ever shows: unknown states read as words", () => {
    expect(statusWord("short_closed")).toBe("Short closed");
    expect(statusLook(null).word).toBe("—");
    expect(statusWordLower("submitted")).toBe("waiting for approval");
    expect(statusWordLower("released")).toBe("OK to use");
    for (const table of [COMMON, ...Object.values(KINDS)]) for (const [k, v] of Object.entries(table as Record<string, { word: string }>)) expect(v.word, k).not.toMatch(/_|^[a-z]/);
  });

  it("the chip draws the table's word with an icon", () => {
    const html = renderToStaticMarkup(createElement(StatusChip, { status: "partially_paid", kind: "invoice" }));
    expect(html).toContain("Partly paid");
    expect(html).toContain("<svg");
  });

  it("no status word tables outside src/ui/status-words.ts (chips and option lists read the table)", () => {
    // A table that maps a stored state to a capitalised chip word (event words in history lines are lower case,
    // next-step sentences end with a full stop; both are allowed).
    const bad: string[] = [];
    const re = /\b(draft|submitted|pending_approval|cancelled|approved|rejected|posted|released|quarantine|on_hold): (?:\{ tone: "[a-z]+", label: )?"([A-Z][^".]{0,40})"/g;
    // Allowed: history event words, button verbs, the words printed on labels, import row results, decision sentences, place kinds.
    const ALLOW = new Set(["src/ui/status-words.ts", "src/app/(app)/sales/orders/order-history.ts", "src/app/(app)/masterdata/materials/[id]/page.tsx", "src/app/(app)/labels/bits.tsx", "src/app/(app)/admin/imports/[id]/page.tsx", "src/app/(app)/quality/actions.ts", "src/app/(app)/quality/w2c-forms.tsx", "src/ui/inventory/words.ts"]);
    for (const f of APP) {
      if (ALLOW.has(f) || f.startsWith("tests/")) continue;
      const s = src(f);
      for (const m of s.matchAll(re)) bad.push(`${f}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("R6 one money format", () => {
  it("₱1,234.56 from the decimal string, never through a float", () => {
    expect(fmtMoney("1234.5")).toBe("₱1,234.50");
    expect(fmtMoney("12345678901234567.89")).toBe("₱12,345,678,901,234,567.89");
    expect(fmtMoney("0.005")).toBe("₱0.01");
    expect(fmtMoney("-50")).toBe("-₱50.00");
    expect(fmtMoney("-0.001")).toBe("₱0.00");
    expect(fmtMoney("12500.4", { whole: true })).toBe("₱12,500");
    expect(fmtMoney("72.5", { currency: "USD" })).toBe("USD 72.50");
    expect(fmtMoney(null)).toBe("₱0.00");
    expect(fmtMoney(null, { dash: true })).toBe("—");
  });
  it("no own peso formatter on screens (they call fmtMoney)", () => {
    // Chart axes may shorten ("₱12.5k"): src/ui/charts/format.ts axisFmt.
    const bad = APP.filter((f) => f !== "src/ui/charts/format.ts" && /₱\$\{[^}]*toLocaleString|"₱" \+|PHP \$\{/.test(src(f)));
    expect(bad).toEqual([]);
  });
});

describe("R9 one date field", () => {
  it("no raw date box outside DateInput", () => {
    const bad = APP.filter((f) => f !== "src/ui/date-input.tsx" && /<(Input|input)\b[^>]*type="date"/.test(src(f)));
    expect(bad).toEqual([]);
  });
  it("says the picked day in words", () => {
    expect(dayInWords("2026-12-03")).toBe("Thu 3 Dec 2026");
    expect(dayInWords("2026-09-01")).toBe("Tue 1 Sept 2026");
    expect(dayInWords("2026-02-30")).toBe("");
    expect(dayInWords("")).toBe("");
  });
});

describe("R19 / R20 forms", () => {
  it("a field error is shown once (P-12)", () => {
    expect(formMessageShown("Enter a number above 0.", ["Enter a number above 0."])).toBe(false);
    expect(formMessageShown("Check the highlighted fields.", ["Enter a number above 0."])).toBe(true);
    expect(formMessageShown("Saved.", [])).toBe(true);
    expect(formMessageShown(undefined, [])).toBe(false);
  });
  it("no browser pop-ups (window.confirm / alert / prompt)", () => {
    const bad = APP.filter((f) => /\bwindow\.(confirm|alert|prompt)\(|(?<![.\w])(confirm|alert|prompt)\(["'`]/.test(src(f)));
    expect(bad).toEqual([]);
  });
});

describe("R4 the same verb for the same action", () => {
  it("no Submit / Send for an OK / Reject / Send back to draft on buttons", () => {
    const banned = /(submit|label|submitLabel|button)="(Submit for approval|Submit for checking|Send for an OK|Send to QA for OK|Send back to draft|Send back to change|Reject)"|reject: "Reject"/;
    const bad = APP.filter((f) => banned.test(src(f)));
    expect(bad).toEqual([]);
  });
});

describe("R12 Help for the person's job", () => {
  it("sales and finance have their own 5-step guide; the ? falls back to it", () => {
    for (const [role, key] of [["sales_cs", "role.sales"], ["finance", "role.finance"]] as const) {
      expect(ROLE_GUIDES.find((r) => r.roles.includes(role))?.key).toBe(key);
      const g = loadGuide(key)!;
      expect(g.blocks.some((b) => b.kind === "h" && b.text === "Your day in 5 steps")).toBe(true);
      expect(guideKeyFor("/account", [role])).toBe(key);
    }
  });
});

describe("R3 / R11 menus", () => {
  const canFor = (role: string) => {
    const set = new Set<string>(ROLE_BUNDLES[role].permissions);
    return (p: Permission) => set.has(p);
  };
  it("no page twice in one person's menu", () => {
    for (const role of ["owner_director", "site_manager", "sales_cs", "finance", "warehouse_operator", "production_operator", "qa_qc", "procurement"]) {
      const hrefs = buildNav(canFor(role), [role]).flatMap((g) => groupEntries(g).map((i) => i.href));
      expect(new Set(hrefs).size, role).toBe(hrefs.length);
    }
  });
  it("deliveries say in or out", () => {
    const labels = NAV.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).not.toContain("Deliveries");
    expect(labels).toContain("Deliveries in");
    expect(labels).toContain("Deliveries out");
  });
  it("the sidebar folds rare pages under More inside each area", () => {
    const shell = src("src/app/(app)/shell.tsx");
    expect(shell).toContain("groupSections(g)");
    expect(shell).toMatch(/data-testid=\{`nav-more-\$\{g\.label\}`\}/);
  });
});

describe("R14 / R15 frame", () => {
  it("a wrong address and a missing record show plain words with a way back", () => {
    expect(existsSync(join(ROOT, "src/app/not-found.tsx"))).toBe(true);
    expect(existsSync(join(ROOT, "src/app/(app)/not-found.tsx"))).toBe(true);
    const files = APP.filter((f) => f.endsWith("not-found.tsx"));
    for (const f of files) expect(src(f), f).toContain("NotFoundPanel");
  });
  it("the table header sticks only where the page scrolls (≥ 1024 px), never over a row on a tablet", () => {
    const kit = src("src/ui/kit.tsx");
    expect(kit).toContain("lg:sticky lg:top-[calc(3.5rem+var(--demo-h,0px))]");
    expect(kit).not.toMatch(/"sticky top-\[calc\(3\.5rem/);
  });
});

it("ADR-143 is recorded and the rule book exists", () => {
  expect(src("docs/decision-log.md")).toContain("## ADR-143");
  expect(src("docs/ui/rules.md")).toContain("R1");
  expect(relative(ROOT, join(ROOT, "docs/qa/ui-audit.md"))).toBe("docs/qa/ui-audit.md");
});
