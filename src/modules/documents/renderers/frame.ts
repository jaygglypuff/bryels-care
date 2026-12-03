import { type CompanyBlock, type Marking, type Orientation, type PaperSize, GMP_ENTRY_RULES, PRINT_FRAME_CSS, companyLines, docControlLine, frameMarking, pageCss, sheetWidthMm } from "@/lib/print/frame";
import { qrSvg } from "../barcode";
import { html, type SafeHtml } from "../html";
import type { TemplateDefinition } from "../schemas";
import { logoSvg } from "./bmr-logo";
import type { DocumentMeta } from "./types";

/**
 * ADR-147: the print frame as HTML text for the recorded (numbered, checksummed) renderers. Same parts and class
 * names as `src/ui/print.tsx`; the rules and the stylesheet are `src/lib/print/frame.ts`. Pure: the output depends
 * only on the frozen dataset, so a re-render reproduces the checksum.
 */

export type FrameInput = {
  title: string;
  number: string;
  /** Identity rows under the title ("Date", "Valid until" …); empty values are left out. */
  idRows: [string, string | null | undefined][];
  company: CompanyBlock;
  showLogo?: boolean;
  marking: Marking;
  /** Encoded in the QR code of the title block; null = no code. */
  qrPayload: string | null;
  /** Bottom-left of every page: the document control (GMP) or the recorded-by line. */
  bottomLeft: string;
  /** Footer lines on the last page. */
  footLines: (string | SafeHtml | null | undefined | false)[];
  size: PaperSize;
  orientation?: Orientation;
  /** Running header on the right; default "Title Number". */
  runningRight?: string;
  /** Also style the classes of older bodies (idgrid, table.grid …). */
  legacy?: boolean;
  testId?: string;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export function frameCss(f: FrameInput, extra = ""): string {
  return `${pageCss({
    size: f.size,
    orientation: f.orientation,
    running: { topLeft: f.company.name, topRight: f.runningRight ?? `${cap(f.title)} ${f.number}`, bottomLeft: f.bottomLeft, bottomCenter: f.marking.copyLine ?? f.marking.watermark },
  })}\n${PRINT_FRAME_CSS}${extra}`;
}

export function frameBody(f: FrameInput, content: SafeHtml): SafeHtml {
  const lines = companyLines(f.company);
  const rows = f.idRows.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return html`<div class="pf pf-sheet${f.legacy ? " pf-legacy" : ""}" data-print-frame="" data-testid="${f.testId ?? "document"}" data-document-number="${f.number}" style="width:${sheetWidthMm(f.size, f.orientation)}mm">
${f.marking.watermark ? html`<div class="pf-wm" aria-hidden="true">${f.marking.watermark}</div>` : ""}
<div class="pf-content">
<header class="pf-head">
  <div class="pf-co">${f.showLogo === false ? html`<div></div>` : html`<div class="pf-logo">${logoSvg()}</div>`}<div><div class="pf-co-name">${f.company.name}</div>${lines.map((l) => html`<div class="pf-co-line">${l}</div>`)}</div></div>
  <div class="pf-id"><div><h1 class="pf-title">${f.title}</h1><dl class="pf-idrows"><dt>No.</dt><dd>${f.number}</dd>${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl></div>${f.qrPayload ? html`<div class="pf-qr" data-payload="${f.qrPayload}">${qrSvg(f.qrPayload, `QR code ${f.qrPayload}`)}</div>` : ""}</div>
</header>
${f.marking.copyLine ? html`<p class="pf-mark" data-testid="print-marking">${f.marking.copyLine}</p>` : ""}
${content}
<footer class="pf-foot"><div>${f.footLines.filter((l) => l !== null && l !== undefined && l !== false).map((l) => html`<p>${l as string | SafeHtml}</p>`)}</div></footer>
</div>
</div>`;
}

export type PartyBlock = { label: string; name?: string | null; lines: (string | null | undefined)[] };

export function parties(blocks: PartyBlock[]): SafeHtml {
  return html`<section class="pf-parties">${blocks.map(
    (b) => html`<div class="pf-party"><h2>${b.label}</h2>${b.name ? html`<p class="pf-name">${b.name}</p>` : ""}${b.lines.filter(Boolean).map((l) => html`<p>${l}</p>`)}</div>`,
  )}</section>`;
}

export function facts(items: [string, string | null | undefined][]): SafeHtml {
  return html`<dl class="pf-facts" data-testid="identity">${items.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v || "—"}</dd></div>`)}</dl>`;
}

export type Col = { head: string; num?: boolean; width?: string };
export type Cell = string | number | SafeHtml | null | undefined;

export function table(cols: Col[], rows: Cell[][], opts: { ruled?: boolean; testId?: string; subRows?: Set<number> } = {}): SafeHtml {
  return html`<table class="pf-table${opts.ruled ? " ruled" : ""}"${opts.testId ? html` data-testid="${opts.testId}"` : ""}>
<thead><tr>${cols.map((c) => html`<th${c.num ? html` class="num"` : ""}${c.width ? html` style="width:${c.width}"` : ""}>${c.head}</th>`)}</tr></thead>
<tbody>${rows.map((r, i) => html`<tr${opts.subRows?.has(i) ? html` class="pf-sub"` : ""}>${r.map((v, j) => html`<td${cols[j]?.num ? html` class="num"` : ""}>${v === null || v === undefined || v === "" ? "" : v}</td>`)}</tr>`)}</tbody>
</table>`;
}

export function sectionTitle(text: string): SafeHtml {
  return html`<h2 class="pf-sec">${text}</h2>`;
}

export type TotalRow = { label: string; value: string; grand?: boolean };

export function totals(rows: TotalRow[]): SafeHtml {
  return html`<table class="pf-totals" data-testid="totals"><tbody>${rows.map((r) => html`<tr${r.grand ? html` class="grand"` : ""}><th>${r.label}</th><td>${r.value}</td></tr>`)}</tbody></table>`;
}

export type SignItem = { role: string; name?: string | null; date?: string | null };

/** "Prepared by / Checked by / Approved by": name, signature and date lines (names printed when known). */
export function signatures(items: SignItem[]): SafeHtml {
  return html`<section class="pf-signs" data-testid="signatures">${items.map(
    (s) => html`<div class="pf-sign"><h3>${s.role}</h3><div class="line">${s.name ?? ""}</div><div class="cap">Name</div><div class="line"></div><div class="cap">Signature</div><div class="line">${s.date ?? ""}</div><div class="cap">Date</div></div>`,
  )}</section>`;
}

export function gmpRules(): SafeHtml {
  return html`<div class="pf-gmp" data-testid="gmp-rules"><strong>How to fill in this record</strong><ul>${GMP_ENTRY_RULES.map((r) => html`<li>${r}</li>`)}</ul></div>`;
}

export function notes(lines: (string | null | undefined)[]): SafeHtml {
  const l = lines.filter((x): x is string => !!x && !!x.trim());
  return l.length ? html`<div class="pf-notes" data-testid="notes">${l.map((x) => html`<p>${x}</p>`)}</div>` : html``;
}

/* ------------------------------------------------------------------ recorded documents */

export type RecordedFrameOptions = {
  title: string;
  number: string;
  idRows: [string, string | null | undefined][];
  /** GMP record: form control line on every page and in the footer. */
  gmp?: boolean;
  copy?: "customer" | "supplier" | "driver" | "file" | null;
  draft?: boolean;
  orientation?: Orientation;
  /** Extra footer lines (template notice, statutory text …). */
  notices?: (string | null | undefined)[];
  /** Running header on the right, default "Title Number". */
  runningRight?: string;
};

/** Frame of a recorded document from its frozen meta and template definition: `{ css, body }` for the renderer. */
export function recordedFrame(def: TemplateDefinition, meta: DocumentMeta, o: RecordedFrameOptions, content: SafeHtml, extraCss = ""): { css: string; body: SafeHtml } {
  const control = docControlLine(meta.print?.docControl ?? null, !!o.gmp);
  const f: FrameInput = {
    title: def.header?.title ?? o.title,
    number: o.number,
    idRows: [...o.idRows, ["Document", meta.documentNumber], ["Revision", meta.recordRevisionNo > 1 ? String(meta.recordRevisionNo) : null]],
    company: companyOf(meta),
    showLogo: def.header?.show_logo !== false,
    marking: recordedMarking(meta, def, { copy: o.copy ?? null, draft: o.draft }),
    qrPayload: def.footer?.show_qr === false ? null : `BC:DOC:${meta.documentNumber}`,
    bottomLeft: bottomLeftOf(meta, !!o.gmp),
    footLines: [
      recordedLine(meta),
      control,
      meta.reprintNo > 0 ? `Reprint ${meta.reprintNo} of ${meta.reprintOfNumber ?? meta.documentNumber}` : null,
      def.footer?.uncontrolled_copy_text ?? null,
      ...(o.notices ?? []),
    ],
    size: sizeOf(meta, def),
    orientation: o.orientation ?? def.page.orientation,
    runningRight: o.runningRight,
  };
  return { css: frameCss(f, extraCss), body: frameBody(f, content) };
}

/** A defaultDefinition of an older version moved to `version` (same sections, options and footer). */
export function definitionAt(def: TemplateDefinition, version: number): TemplateDefinition {
  return { ...def, renderer: { id: def.renderer.id, version } };
}

/* ------------------------------------------------------------------ from the frozen meta */

/** The company block frozen when recorded; documents without one fall back to the organisation name. */
export function companyOf(meta: DocumentMeta): CompanyBlock {
  return meta.print?.company ?? { name: meta.organizationName || "Bryel's Care", address: null, tin: null, contact: null };
}

/** Paper size frozen when recorded, else the template's size. */
export function sizeOf(meta: DocumentMeta, def: TemplateDefinition): PaperSize {
  return meta.print?.paperSize ?? (def.page.size === "Letter" ? "Letter" : "A4");
}

/** "Recorded 03 Dec 2026, 14:36 by Joy Navarro · DOC-26-0000007". */
export function recordedLine(meta: DocumentMeta): string {
  return `Recorded ${meta.generatedAt} by ${meta.generatedByName} · ${meta.documentNumber}${meta.siteCode ? ` · site ${meta.siteCode}` : ""}`;
}

/** Bottom-left of every page: the form control for GMP records, else the recorded line. */
export function bottomLeftOf(meta: DocumentMeta, gmp: boolean): string {
  return docControlLine(meta.print?.docControl ?? null, gmp) ?? `${meta.documentNumber} · recorded ${meta.generatedAt}`;
}

/** Marking of a recorded document: watermark words of the record (void, superseded) and the reprint number. */
export function recordedMarking(meta: DocumentMeta, def: TemplateDefinition, extra: { copy?: "customer" | "supplier" | "driver" | "file" | null; draft?: boolean } = {}): Marking {
  const w = (meta.watermark ?? "").trim().toUpperCase();
  const state = extra.draft || w.startsWith("DRAFT") ? "draft" : w.startsWith("VOID") ? "void" : w.startsWith("SUPERSEDED") ? "superseded" : w.startsWith("CANCELLED") ? "cancelled" : "issued";
  const m = frameMarking({ state, copy: extra.copy ?? null, reprintNo: meta.reprintNo });
  // The record's own word: not final yet (IN PROGRESS, NOT STAGED, NOT VERIFIED, PREVIEW) goes across the page; a
  // state word (CONTROLLED COPY, ACKNOWLEDGED …) goes on the marking line only, never over the content.
  const own = !w || w.startsWith("REPRINT") || state !== "issued" ? null : w;
  const notFinal = !!own && /IN PROGRESS|NOT |PREVIEW|WORKING/.test(own);
  const out: Marking = { watermark: m.watermark ?? (notFinal ? own : null), copyLine: [own, m.copyLine].filter(Boolean).join(" · ") || null };
  return def.options?.watermarks === "none" ? { watermark: null, copyLine: out.copyLine } : out;
}
