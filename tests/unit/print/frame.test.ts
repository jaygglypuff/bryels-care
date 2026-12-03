/**
 * ADR-147 print frame (docs/print/standard.md): the marking rules (DRAFT, VOID …, copy words, the copy notice on money
 * documents, REPRINT), the GMP form control line, "Page x of y" on every page, the cell formatting of reports, and the
 * frame's parts in both builds (React for office documents, text for recorded documents).
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/recorded-before-adr147.json";
import { groupDigits, printCell } from "@/lib/print/cells";
import { DEFAULT_COPY_NOTICE, docControlLine, frameMarking, pageCss, printedLine, companyLines } from "@/lib/print/frame";
import { frameBody, frameCss, recordedMarking, type FrameInput } from "@/modules/documents/renderers/frame";
import { html } from "@/modules/documents/html";
import { renderFrozen, renderersForKind } from "@/modules/documents/renderers/registry";
import type { DocumentMeta, FrozenDataset } from "@/modules/documents/renderers/types";
import type { TemplateDefinition } from "@/modules/documents/schemas";
import { PrintDocument, Signatures } from "@/ui/print";

(globalThis as unknown as { React: typeof React }).React = React;

const company = { name: "Demo Soap Co. (fictional)", address: "1 Sample St, Calamba", tin: "000-000-000-00000", contact: "0917 000 0000" };

describe("marking rules (standard §5)", () => {
  it("a draft says DRAFT across the page and 'not approved, do not use' on the marking line", () => {
    const m = frameMarking({ state: "draft" });
    expect(m.watermark).toBe("DRAFT");
    expect(m.copyLine).toContain("DRAFT — not approved, do not use");
  });
  it.each([["void", "VOID"], ["cancelled", "CANCELLED"], ["superseded", "SUPERSEDED"]] as const)("%s says %s across the page", (state, word) => {
    expect(frameMarking({ state }).watermark).toBe(word);
  });
  it("an issued document has no watermark", () => {
    expect(frameMarking({ state: "issued" })).toEqual({ watermark: null, copyLine: null });
  });
  it("money documents always carry the copy notice; the default when the setting is empty", () => {
    expect(frameMarking({ state: "issued", money: true }).copyLine).toBe(DEFAULT_COPY_NOTICE);
    expect(frameMarking({ state: "issued", money: true, copyNotice: "  " }).copyLine).toBe(DEFAULT_COPY_NOTICE);
    expect(frameMarking({ state: "issued", money: true, copyNotice: "Billing copy only" }).copyLine).toBe("Billing copy only");
    expect(frameMarking({ state: "issued", money: false }).copyLine).toBeNull();
  });
  it("copy word, notice and reprint number in that order", () => {
    expect(frameMarking({ state: "issued", copy: "customer", money: true, reprintNo: 2 }).copyLine).toBe(`CUSTOMER COPY · ${DEFAULT_COPY_NOTICE} · REPRINT 2`);
    expect(frameMarking({ state: "issued", copy: "driver" }).copyLine).toBe("DRIVER COPY");
  });
});

const meta = (over: Partial<DocumentMeta> = {}): DocumentMeta =>
  ({
    documentNumber: "DOC-26-0000001",
    documentKind: "pick_list",
    organizationName: "Demo Org",
    siteCode: "NFD",
    generatedAt: "03 Dec 2026, 14:36",
    generatedByName: "Demo User",
    templateCode: "PICK-LIST",
    templateVersionNo: 2,
    watermark: null,
    reprintNo: 0,
    reprintOfNumber: null,
    recordRevisionNo: 1,
    traceRef: "t",
    print: { company, paperSize: "A4", docControl: null },
    ...over,
  }) as DocumentMeta;
const def = { schema_version: "document_template/v1", renderer: { id: "pick_list", version: 2 }, dataset: "x", page: { size: "A4", orientation: "portrait", margin_mm: { top: 0, right: 0, bottom: 0, left: 0 } }, sections: [], options: { watermarks: "default" } } as unknown as TemplateDefinition;

describe("recorded document marking", () => {
  it("a not-final word (IN PROGRESS, NOT STAGED, PREVIEW) goes across the page", () => {
    expect(recordedMarking(meta({ watermark: "IN PROGRESS — NOT THE FINAL RECORD" }), def).watermark).toBe("IN PROGRESS — NOT THE FINAL RECORD");
  });
  it("a state word (CONTROLLED COPY, ACKNOWLEDGED) stays on the marking line, never over the content", () => {
    const m = recordedMarking(meta({ watermark: "CONTROLLED COPY" }), def);
    expect(m.watermark).toBeNull();
    expect(m.copyLine).toBe("CONTROLLED COPY");
  });
  it("void and superseded records say so across the page; reprints are numbered", () => {
    expect(recordedMarking(meta({ watermark: "VOID" }), def).watermark).toBe("VOID");
    expect(recordedMarking(meta({ watermark: "SUPERSEDED" }), def).watermark).toBe("SUPERSEDED");
    expect(recordedMarking(meta({ reprintNo: 1 }), def).copyLine).toBe("REPRINT 1");
  });
  it("templates with watermarks 'none' keep the marking line but no big word", () => {
    const m = recordedMarking(meta({ watermark: "VOID" }), { ...def, options: { watermarks: "none" } } as TemplateDefinition);
    expect(m.watermark).toBeNull();
  });
});

describe("document control and footer lines", () => {
  it("GMP records print form code, version and effective date; a missing code is said plainly", () => {
    expect(docControlLine({ code: "BC-PRD-F-001", version: "02", effective: "01 Dec 2026" }, true)).toBe("Form BC-PRD-F-001 · Version 02 · Effective 01 Dec 2026");
    expect(docControlLine(null, true)).toBe("Form code not set — QA to assign");
    expect(docControlLine({ code: " ", version: "", effective: null }, false)).toBeNull();
  });
  it("printed-by line and company lines leave out what is not set (never invented)", () => {
    expect(printedLine("03 Dec 2026, 14:45", "Ana")).toBe("Printed 03 Dec 2026, 14:45 by Ana");
    expect(printedLine("03 Dec 2026, 14:45", null)).toBe("Printed 03 Dec 2026, 14:45");
    expect(companyLines({ name: "X", address: null, tin: null, contact: null })).toEqual([]);
    expect(companyLines(company)).toEqual(["1 Sample St, Calamba", "TIN 000-000-000-00000 · 0917 000 0000"]);
  });
});

describe("page box", () => {
  it("prints Page x of y, the company and the document on every page and sets the paper size", () => {
    const css = pageCss({ size: "Letter", orientation: "landscape", running: { topLeft: "Co", topRight: "Invoice INV-1", bottomLeft: "Printed …", bottomCenter: "VOID" } });
    expect(css).toMatch(/@page \{ size: letter landscape;/);
    expect(css).toMatch(/@bottom-right \{ content: "Page " counter\(page\) " of " counter\(pages\)/);
    expect(css).toContain('@top-left { content: "Co"');
    expect(css).toContain('@bottom-center { content: "VOID"');
    expect(pageCss({ size: "A4", running: { topLeft: "a", topRight: "b", bottomLeft: "c" } })).toMatch(/size: A4 portrait/);
  });
  it("text that goes into the margin boxes cannot break out of the CSS string", () => {
    const css = pageCss({ size: "A4", running: { topLeft: 'Evil "Co"\n</style><script>', topRight: "b", bottomLeft: "c" } });
    expect(css).not.toContain("</style>");
    expect(css).toContain('content: "Evil \\"Co\\" /stylescript"');
  });
});

describe("report cells", () => {
  it("numbers get thousands separators, dates in words, codes in plain words", () => {
    expect(groupDigits("1234567.50")).toBe("1,234,567.50");
    expect(groupDigits("-1000")).toBe("-1,000");
    expect(printCell("12500", { key: "qty", numeric: true })).toBe("12,500");
    expect(printCell("2026-12-03", { key: "date" })).toMatch(/3 Dec 2026|03 Dec 2026|Dec 3, 2026/);
    expect(printCell("on_hold", { key: "status" })).toBe("On hold");
    expect(printCell(null, { key: "x" })).toBe("");
  });
});

describe("the two builds of the frame have the same parts", () => {
  const input: FrameInput = {
    title: "Pick list",
    number: "PL-0001",
    idRows: [["Order", "SO-1"], ["Empty", null]],
    company,
    marking: { watermark: "DRAFT", copyLine: "DRAFT — not approved, do not use" },
    qrPayload: "PL-0001",
    bottomLeft: "Recorded …",
    footLines: ["Line one", null],
    size: "A4",
  };
  const text = frameBody(input, html`<p>content</p>`).value;
  const react = renderToStaticMarkup(
    createElement(PrintDocument, {
      company,
      paperSize: "A4",
      title: "Pick list",
      number: "PL-0001",
      idRows: [["Order", "SO-1"], ["Empty", null]],
      marking: input.marking,
      qr: { payload: "PL-0001", svg: "<svg></svg>" },
      bottomLeft: "Recorded …",
      footLines: ["Line one", null],
      back: { href: "/x", label: "Back" },
      children: createElement("p", null, "content"),
    }),
  );
  it.each([["pf-sheet"], ["data-print-frame"], ["pf-head"], ["pf-co-name"], ["pf-title"], ["pf-idrows"], ["pf-qr"], ["pf-wm"], ["pf-mark"], ["pf-foot"]])("both have %s", (part) => {
    expect(text).toContain(part);
    expect(react).toContain(part);
  });
  it("empty identity rows are left out and the number is labelled No.", () => {
    for (const out of [text, react]) {
      expect(out).toContain("<dt>No.</dt><dd>PL-0001</dd>");
      expect(out).toContain("<dt>Order</dt><dd>SO-1</dd>");
      expect(out).not.toContain("Empty");
    }
  });
  it("the React page has the screen-only bar with the one Print button", () => {
    expect(react).toMatch(/class="pf-bar no-print"/);
    expect(react).toContain('data-testid="print-button"');
  });
  it("the text frame's stylesheet has the page box and the frame styles", () => {
    const css = frameCss(input);
    expect(css).toMatch(/counter\(pages\)/);
    expect(css).toContain(".pf-wm");
    expect(css).toContain("@media print");
  });
  it("signature blocks have name, signature and date lines", () => {
    const s = renderToStaticMarkup(createElement(Signatures, { items: [{ role: "Prepared by", name: "Ana" }, { role: "Approved by" }] }));
    expect(s).toContain("Prepared by");
    expect(s).toContain("Ana");
    expect(s).toMatch(/Signature/);
    expect(s).toMatch(/Date/);
  });
});

type Fixture = { kind: string; templateKind: string; definition: TemplateDefinition; dataset: FrozenDataset; checksum: string };

describe("every recorded document kind renders in the frame with its newest layout (fixtures from the lite demo)", () => {
  for (const f of fixtures as unknown as Fixture[]) {
    if (f.templateKind === "label") continue;
    it(`${f.kind}`, () => {
      const newest = renderersForKind(f.templateKind).find((r) => r.id === f.definition.renderer.id)!;
      expect(newest.frame).toBe(true);
      const d = { ...f.definition, renderer: { id: newest.id, version: newest.version } } as TemplateDefinition;
      const withPrint = { ...f.dataset, meta: { ...f.dataset.meta, print: { company, paperSize: "Letter" as const, docControl: { code: "BC-T-001", version: "01", effective: "01 Dec 2026" } } } };
      const out = renderFrozen(d, f.templateKind, withPrint);
      expect(out.body.value).toContain("data-print-frame");
      expect(out.body.value).toContain(company.name);
      expect(out.body.value).toContain(`BC:DOC:${f.dataset.meta.documentNumber}`);
      expect(out.css).toMatch(/counter\(page\) " of " counter\(pages\)/);
      expect(out.css).toMatch(/size: letter/);
      // Re-rendering the same frozen data gives the same bytes (ADR-026).
      expect(renderFrozen(d, f.templateKind, withPrint).checksumSha256).toBe(out.checksumSha256);
      const gmp = ["bmr", "dispensing_sheet", "traveler", "boxing_note"].includes(f.templateKind);
      if (gmp) expect(out.css + out.body.value).toContain("Form BC-T-001 · Version 01 · Effective 01 Dec 2026");
    });
  }

  it("a document recorded without print settings falls back to the organisation name and says the form code is missing", () => {
    const f = (fixtures as unknown as Fixture[]).find((x) => x.templateKind === "dispensing_sheet")!;
    const d = { ...f.definition, renderer: { id: "dispensing_sheet", version: 2 } } as TemplateDefinition;
    const out = renderFrozen(d, f.templateKind, { ...f.dataset, meta: { ...f.dataset.meta, print: undefined } });
    expect(out.body.value).toContain("Form code not set — QA to assign");
  });

  it("label v3: nothing readable under 6 pt, only the trace line at 5 pt, storage wraps", () => {
    const f = (fixtures as unknown as Fixture[]).find((x) => x.templateKind === "label")!;
    const d = { ...f.definition, renderer: { id: "label", version: 3 } } as TemplateDefinition;
    const out = renderFrozen(d, "label", f.dataset);
    const sizes = [...out.css.matchAll(/(\d+(?:\.\d+)?)pt/g)].map((m) => Number(m[1]));
    // v2's rules are kept first and overridden after; the overrides must not go below the minimum.
    const overrides = out.css.slice(out.css.indexOf(".lbl-cap { font-size"));
    const oSizes = [...overrides.matchAll(/font-size: (\d+(?:\.\d+)?)pt/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...oSizes)).toBe(5);
    expect(oSizes.filter((s) => s < 6)).toEqual([5]);
    expect(out.css).toContain("dd.wrap");
  });
});
