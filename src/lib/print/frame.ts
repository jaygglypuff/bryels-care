/**
 * ADR-147: the ONE print frame (docs/print/standard.md). Pure and isomorphic: no database, no React, no server
 * imports, so the same rules and the same stylesheet serve
 *   - the office documents (React pages through `src/ui/print.tsx`), and
 *   - the recorded documents (string renderers through `src/modules/documents/renderers/frame.ts`).
 * Both markup layers use the class names styled here; a unit test renders both and compares them.
 *
 * What this file decides (tested in tests/unit/print/frame.test.ts):
 *   - the page box: paper size (A4 / Letter, a setting), margins, and the margin boxes that print the company, the
 *     document title and number, the document control or the printed-by line, the marking and "Page x of y" on every
 *     page (Chrome 131+, Edge 131+; Safari prints the first-page header and no page numbers, see the standard §7);
 *   - the marking rules: DRAFT for anything not approved or issued, VOID / CANCELLED / SUPERSEDED, REPRINT n, and the
 *     copy notice on money documents ("COPY — not an official receipt", accountant-validated wording);
 *   - the document-control line of GMP records (form code, version, effective date; set by QA, never invented here).
 */

export type PaperSize = "A4" | "Letter";
export type Orientation = "portrait" | "landscape";

/** The company block, from the settings `documents.company.*` (site value over organisation value). */
export type CompanyBlock = {
  name: string;
  address: string | null;
  /** Taxpayer identification number as the accountant gives it (format not checked here). */
  tin: string | null;
  /** Phone · e-mail · website, one line. */
  contact: string | null;
};

/** Controlled-form identity of a GMP record (setting `documents.print.form_controls`, QA). */
export type DocControl = { code: string; version: string; effective: string | null };

/** Where a document is in its life, as far as printing cares. */
export type PrintState = "draft" | "approved" | "issued" | "void" | "cancelled" | "superseded";

export type MarkingInput = {
  state: PrintState;
  /** Whose copy this is, printed as the copy word ("CUSTOMER COPY"). */
  copy?: "customer" | "supplier" | "driver" | "file" | null;
  /** Money documents (invoice, statement, credit note and their portal copies) carry the copy notice. */
  money?: boolean;
  /** The configured copy notice (`documents.print.copy_notice`); the default is used when empty. */
  copyNotice?: string | null;
  reprintNo?: number;
};

export type Marking = {
  /** Big diagonal word behind the content, or null. */
  watermark: string | null;
  /** The line under the title and in the bottom-centre margin box, or null. */
  copyLine: string | null;
};

export const DEFAULT_COPY_NOTICE = "COPY — not an official receipt";

const COPY_WORD: Record<NonNullable<MarkingInput["copy"]>, string> = { customer: "CUSTOMER COPY", supplier: "SUPPLIER COPY", driver: "DRIVER COPY", file: "FILE COPY" };

/**
 * The marking rules (standard §5). A document that is not approved or issued always says DRAFT; a void, cancelled or
 * superseded one says so across the page; a money document always carries the copy notice, because the official BIR
 * invoice or receipt is the accountant's (A-FIN-28, A-PRINT-03).
 */
export function frameMarking(i: MarkingInput): Marking {
  const watermark = i.state === "draft" ? "DRAFT" : i.state === "void" ? "VOID" : i.state === "cancelled" ? "CANCELLED" : i.state === "superseded" ? "SUPERSEDED" : null;
  const parts: string[] = [];
  if (i.copy) parts.push(COPY_WORD[i.copy]);
  if (i.money) parts.push((i.copyNotice ?? "").trim() || DEFAULT_COPY_NOTICE);
  if (i.state === "draft") parts.push("DRAFT — not approved, do not use");
  if (i.reprintNo && i.reprintNo > 0) parts.push(`REPRINT ${i.reprintNo}`);
  return { watermark, copyLine: parts.length ? parts.join(" · ") : null };
}

/** "Form BC-QA-F-012 · Version 03 · Effective 01 Dec 2026"; a GMP record without a form code says so plainly. */
export function docControlLine(dc: DocControl | null | undefined, gmp: boolean): string | null {
  if (dc && dc.code.trim()) return [`Form ${dc.code.trim()}`, dc.version.trim() ? `Version ${dc.version.trim()}` : null, dc.effective ? `Effective ${dc.effective}` : null].filter(Boolean).join(" · ");
  return gmp ? "Form code not set — QA to assign" : null;
}

/** "Printed 03 Dec 2026, 14:45 by Ana Villanueva" (the time is already in words, `fmtDateTime`). */
export function printedLine(whenText: string, byName: string | null | undefined): string {
  return `Printed ${whenText}${byName ? ` by ${byName}` : ""}`;
}

/** The company's second line: address. Third line: TIN · contact. Empty parts are left out, never invented. */
export function companyLines(c: CompanyBlock): string[] {
  return [c.address, [c.tin ? `TIN ${c.tin}` : null, c.contact].filter(Boolean).join(" · ") || null].filter((x): x is string => !!x);
}

/** Margins in millimetres (standard §3). The margin boxes live inside these. */
export const PAGE_MARGIN_MM = { top: 18, right: 14, bottom: 18, left: 14 } as const;

/** Escapes text for a CSS string literal (used in @page margin boxes). Same rule as the renderers' `cssString`. */
export function cssText(v: string): string {
  const body = String(v)
    .replace(/[\\"]/g, (c) => "\\" + c)
    .replace(/[\r\n\u2028\u2029]/g, " ")
    .replace(/[<>]/g, "");
  return '"' + body + '"';
}

export const PRINT_FONT = `Inter, "Helvetica Neue", Arial, sans-serif`;
export const PRINT_MONO = `ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace`;

export type RunningText = {
  /** Top left: the company name. */
  topLeft: string;
  /** Top right: the document title and number ("Invoice INV-2026-000001"). */
  topRight: string;
  /** Bottom left: the document control (GMP) or the printed-by line. */
  bottomLeft: string;
  /** Bottom centre: the copy line or the watermark word. */
  bottomCenter?: string | null;
};

/**
 * The page box: paper size, margins, and the running texts in the margin boxes on every page. Having margin boxes
 * also stops Chrome from printing its own header and footer (the page address and the date).
 */
export function pageCss(o: { size: PaperSize; orientation?: Orientation; running: RunningText }): string {
  const m = PAGE_MARGIN_MM;
  const size = o.size === "Letter" ? "letter" : "A4";
  const r = o.running;
  const small = `font: 400 7.5pt/1.2 ${PRINT_FONT}; color: #333;`;
  return `@page { size: ${size} ${o.orientation ?? "portrait"}; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  @top-left { content: ${cssText(r.topLeft)}; font: 600 8pt/1.2 ${PRINT_FONT}; color: #111; vertical-align: bottom; padding-bottom: 3mm; }
  @top-right { content: ${cssText(r.topRight)}; font: 600 8pt/1.2 ${PRINT_FONT}; color: #111; vertical-align: bottom; padding-bottom: 3mm; }
  @bottom-left { content: ${cssText(r.bottomLeft)}; ${small} vertical-align: top; padding-top: 3mm; }
  @bottom-center { content: ${cssText(r.bottomCenter ?? "")}; font: 700 7.5pt/1.2 ${PRINT_FONT}; color: #111; vertical-align: top; padding-top: 3mm; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 700 8pt/1.2 ${PRINT_FONT}; color: #111; vertical-align: top; padding-top: 3mm; }
}`;
}

/** Width of the writing area in mm (screen preview of the sheet). */
export function sheetWidthMm(size: PaperSize, orientation: Orientation = "portrait"): number {
  const [w, h] = size === "Letter" ? [215.9, 279.4] : [210, 297];
  return orientation === "landscape" ? h : w;
}

/** The GMP good-documentation rules printed on every GMP record (standard §6, ISO 22716 style; QA confirms). */
export const GMP_ENTRY_RULES = [
  "Write in blue or black ink. No pencil, no correction fluid or tape.",
  "Correct a mistake with one line through it so it can still be read, then write your initials, the date and the reason.",
  "Fill every box. Write N/A in a box that does not apply, and draw a line through any empty space.",
  "Sign and date each entry when you do the work, not later.",
] as const;

/**
 * The shared stylesheet (standard §4). Scoped under `.pf` so app styles and recorded documents never collide; the
 * screen preview shows a sheet of paper on grey, print shows only the sheet. `.pf-legacy` adds the classes of the
 * recorded documents' bodies (`idgrid`, `table.grid`, `sign`, `note`, `badge`) so they look the same inside the frame.
 */
export const PRINT_FRAME_CSS = `
.pf-root { background: #e9e7e1; min-height: 100vh; padding: 16px 0 32px; }
.pf-root.pf-embedded { background: transparent; min-height: 0; padding: 0; }
.pf-bar { max-width: 210mm; margin: 0 auto 12px; padding: 0 12px; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between; font: 400 14px/1.4 ${PRINT_FONT}; color: #222; }
.pf-bar .pf-hint { flex-basis: 100%; font-size: 13px; color: #444; }
.pf { color: #111; background: #fff; font: 400 9.5pt/1.4 ${PRINT_FONT}; position: relative; box-sizing: border-box; text-align: left; }
.pf *, .pf *::before, .pf *::after { box-sizing: border-box; }
.pf-sheet { margin: 0 auto; padding: ${PAGE_MARGIN_MM.top}mm ${PAGE_MARGIN_MM.right}mm ${PAGE_MARGIN_MM.bottom}mm ${PAGE_MARGIN_MM.left}mm; box-shadow: 0 2px 12px rgba(0,0,0,.12); max-width: 100%; overflow-x: auto; }
.pf-content { position: relative; z-index: 1; }
.pf-head { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6mm; align-items: start; padding-bottom: 3mm; border-bottom: 0.6mm solid #111; }
.pf-co { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3mm; align-items: start; min-width: 0; }
.pf-logo svg, .pf-logo img { display: block; width: 34mm; height: auto; }
.pf-co-name { font: 700 11pt/1.25 ${PRINT_FONT}; }
.pf-co-line { font-size: 8.5pt; line-height: 1.35; color: #222; overflow-wrap: anywhere; }
.pf-id { display: grid; grid-template-columns: auto auto; gap: 0 4mm; align-items: start; text-align: right; }
.pf-title { font: 800 15pt/1.15 ${PRINT_FONT}; letter-spacing: .03em; text-transform: uppercase; margin: 0 0 1.5mm; }
.pf-idrows { margin: 0; display: grid; grid-template-columns: auto auto; gap: .4mm 3mm; font-size: 9pt; }
.pf-idrows dt { color: #444; font-weight: 600; text-align: right; }
.pf-idrows dd { margin: 0; font-weight: 700; text-align: right; white-space: nowrap; }
.pf-qr svg { width: 20mm; height: 20mm; display: block; }
.pf-mark { margin: 2.5mm 0 0; padding: 1.2mm 2.5mm; border: 0.4mm solid #111; font: 800 9pt/1.3 ${PRINT_FONT}; letter-spacing: .04em; text-transform: uppercase; text-align: center; }
.pf-status { display: inline-block; border: 0.3mm solid #111; padding: 0 1.5mm; font-weight: 700; font-size: 8.5pt; }
.pf-wm { position: absolute; top: 38%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font: 900 72pt/1 ${PRINT_FONT}; color: rgba(0,0,0,.08); white-space: nowrap; pointer-events: none; z-index: 0; letter-spacing: .08em; }
.pf-parties { display: grid; grid-template-columns: repeat(auto-fit, minmax(48mm, 1fr)); gap: 4mm 6mm; margin: 4mm 0; padding-bottom: 3mm; border-bottom: 0.25mm solid #999; }
.pf-party h2, .pf-label { font: 700 7.5pt/1.2 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .06em; color: #444; margin: 0 0 1mm; }
.pf-party .pf-name { font-weight: 700; font-size: 10pt; }
.pf-party p { margin: 0; overflow-wrap: anywhere; }
.pf-facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2mm 5mm; margin: 3mm 0; }
.pf-facts dt { font: 700 7.5pt/1.2 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .05em; color: #444; }
.pf-facts dd { margin: .3mm 0 0; font-weight: 600; overflow-wrap: anywhere; }
.pf-sec { font: 700 10.5pt/1.3 ${PRINT_FONT}; margin: 5mm 0 1.5mm; padding-bottom: .8mm; border-bottom: 0.3mm solid #111; break-after: avoid; page-break-after: avoid; }
.pf-table { width: 100%; border-collapse: collapse; margin: 2mm 0; font-size: 9pt; display: table; }
.pf-table thead { display: table-header-group; }
.pf-table tbody { display: table-row-group; }
.pf-table tr { display: table-row; break-inside: avoid; page-break-inside: avoid; }
.pf-table th, .pf-table td { display: table-cell; padding: 1.5mm 2mm; vertical-align: top; text-align: left; border-bottom: 0.25mm solid #bbb; overflow-wrap: anywhere; }
.pf-table th { font: 700 7.5pt/1.25 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .05em; color: #222; border-top: 0.4mm solid #111; border-bottom: 0.4mm solid #111; background: #f1f1ee; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pf-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pf-table .muted, .pf .muted { color: #555; font-size: 8pt; }
.pf-table.ruled td { border: 0.25mm solid #333; height: 8mm; }
.pf-table.ruled th { border: 0.25mm solid #333; }
.pf-table tr.pf-sub td { font-weight: 700; background: #f7f7f5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pf-totals { margin: 2mm 0 0 auto; width: 80mm; max-width: 100%; border-collapse: collapse; font-size: 9.5pt; break-inside: avoid; page-break-inside: avoid; }
.pf-totals th { text-align: left; font-weight: 600; padding: 1mm 2mm; color: #222; }
.pf-totals td { text-align: right; padding: 1mm 2mm; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pf-totals tr.grand th, .pf-totals tr.grand td { font-weight: 800; font-size: 11pt; border-top: 0.5mm solid #111; border-bottom: 0.5mm double #111; padding-top: 1.5mm; }
.pf-notes { margin: 4mm 0 0; font-size: 8.5pt; color: #222; break-inside: avoid; }
.pf-notes p { margin: 0 0 1mm; }
.pf-signs { display: grid; grid-template-columns: repeat(auto-fit, minmax(45mm, 1fr)); gap: 6mm; margin: 8mm 0 0; break-inside: avoid; page-break-inside: avoid; }
.pf-sign h3 { font: 700 7.5pt/1.2 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .06em; color: #444; margin: 0 0 7mm; }
.pf-sign .line { border-bottom: 0.3mm solid #111; min-height: 6mm; padding: 0 0 .5mm; font-weight: 600; }
.pf-sign .cap { font-size: 7.5pt; color: #444; margin: .6mm 0 3mm; }
.pf-gmp { margin: 3mm 0; padding: 2mm 3mm; border: 0.3mm solid #111; font-size: 8pt; break-inside: avoid; }
.pf-gmp ul { margin: .5mm 0 0; padding-left: 4.5mm; }
.pf-foot { margin-top: 6mm; padding-top: 2mm; border-top: 0.3mm solid #111; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4mm; font-size: 7.5pt; color: #333; break-inside: avoid; }
.pf-foot p { margin: 0 0 .6mm; }
.pf-foot .pf-qr svg { width: 16mm; height: 16mm; }
.pf-empty { padding: 20mm 6mm; text-align: center; font: 600 12pt/1.4 ${PRINT_FONT}; }
.pf-breaks { break-before: page; page-break-before: always; }
.pf-legacy .idgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2mm 5mm; margin: 3mm 0; }
.pf-legacy .idgrid dt { font: 700 7.5pt/1.2 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .05em; color: #444; }
.pf-legacy .idgrid dd { margin: .3mm 0 0; font-weight: 600; overflow-wrap: anywhere; }
.pf-legacy h2.sec { font: 700 10.5pt/1.3 ${PRINT_FONT}; margin: 5mm 0 1.5mm; padding-bottom: .8mm; border-bottom: 0.3mm solid #111; break-after: avoid; }
.pf-legacy table.grid { width: 100%; border-collapse: collapse; font-size: 9pt; display: table; margin: 2mm 0; }
.pf-legacy table.grid thead { display: table-header-group; }
.pf-legacy table.grid tr { display: table-row; break-inside: avoid; page-break-inside: avoid; }
.pf-legacy table.grid th, .pf-legacy table.grid td { display: table-cell; border: 0.25mm solid #555; padding: 1.4mm 2mm; vertical-align: top; text-align: left; }
.pf-legacy table.grid th { font: 700 7.5pt/1.25 ${PRINT_FONT}; text-transform: uppercase; letter-spacing: .05em; background: #f1f1ee; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pf-legacy table.grid td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pf-legacy table.grid td.blank { min-width: 18mm; height: 8mm; }
.pf-legacy table.grid tr.group td { background: #f7f7f5; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pf-legacy .badge { display: inline-block; border: 0.3mm solid #111; padding: 0 1.5mm; font: 700 8pt/1.4 ${PRINT_FONT}; }
.pf-legacy .badge.inv { background: #111; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pf-legacy .note { font-size: 8.5pt; margin: 1.5mm 0; }
.pf-legacy .keep { break-inside: avoid; }
@media print {
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  .pf-root { background: #fff; padding: 0; min-height: 0; }
  .pf-bar, .no-print { display: none !important; }
  :has([data-print-frame]) { background: #fff !important; padding-top: 0 !important; margin-top: 0 !important; max-width: none !important; box-shadow: none !important; border: none !important; }
  .pf-sheet { padding: 0; box-shadow: none; width: auto !important; max-width: none; overflow: visible; }
  .pf-wm { position: fixed; top: 50%; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;
