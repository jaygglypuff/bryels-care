# Print standard: one frame for every printed document (ADR-147)

Owner (2026-12-03): "The paperworks that can be printed are too ugly and not conforming with standards." The owner
delegated the design. This page is the standard every printed document follows; the audit that measured the old
documents against it is `docs/print/audit.md`. Plain help for staff: `docs/help/printing.md`.

Readers: the owner and QA (what a printed page looks like and what QA or the accountant must still decide) and
engineers (which shared part does it). Rules are numbered S-1 … S-11; the audit refers to them.

## 1. One print system (S-1)

| Part | What it is | Code |
|---|---|---|
| Rules and stylesheet | Paper size, margins, running texts, marking rules, document control, GMP entry rules, the one stylesheet (`.pf …`) | `src/lib/print/frame.ts` (pure, used by both layers) |
| Office documents | React parts: `PrintDocument` (the frame), `Parties`, `Facts`, `PrintTable`, `Totals`, `Signatures`, `Notes`, `GmpRules` | `src/ui/print.tsx` |
| Recorded documents | The same parts as HTML text for the numbered, checksummed renderers (ADR-026) | `src/modules/documents/renderers/frame.ts` |
| Settings | Company block, paper size, copy notice, GMP form codes | `src/modules/documents/print-settings.ts`, keys `documents.company.*`, `documents.print.*` |

A unit test renders the React frame and the text frame for the same document and checks they produce the same parts
(`tests/unit/print/frame.test.ts`); a guard test fails when a print route does not use the frame
(`tests/unit/print/routes-use-frame.test.ts`); `tests/e2e/print.cjs` prints every document to PDF and checks it.

Recorded documents keep their old layout when they were recorded before the frame: their checksum proves the printed
page is the recorded one, so the old renderer versions stay registered, unchanged (golden test
`tests/unit/print/recorded-checksums.test.ts`). New documents use the frame versions (purchase order v2, pick list v2,
packing list v2, delivery receipt v3, dispensing sheet v2, traveler v2, BMR v3, paper page v2) once QA approves a
template version on them ("Use the newest layout" on the template page; the demo uses them already).

## 2. The frame (S-2)

Every page of every document, top to bottom:

| # | Part | Content | Rule |
|---|---|---|---|
| 1 | Running header (every page, page margin) | Left: company name. Right: document title and number. | `@page` margin boxes |
| 2 | Company block (first page) | Logo, registered name, address, "TIN …", phone · e-mail | From settings; empty values are left out, never invented |
| 3 | Title block (first page, right) | Title in capitals, number, date, other identity rows (due date, valid until …), QR code of the number | QR: the plain number for office documents (the Scan screen finds it), `BC:DOC:DOC-…` for recorded documents |
| 4 | Marking line | Copy word and copy notice, DRAFT, REPRINT n (§5) | `frameMarking` |
| 5 | Watermark | DRAFT, VOID, CANCELLED, SUPERSEDED across the page, light grey | `frameMarking` |
| 6 | Parties and facts | "Bill to", "Ship to", "Supplier", "References" blocks; a grid of labelled facts | `Parties`, `Facts` |
| 7 | Lines | A table with repeating header, whole rows, numbers right-aligned | `PrintTable` |
| 8 | Totals | A block under the amount column: subtotal, tax, total (double rule), paid, balance | `Totals` |
| 9 | Notes | Terms, customer notes, statutory wording from settings | `Notes` |
| 10 | Signatures | "Prepared by / Checked by / Approved by" (per document), each with name, signature and date lines | `Signatures` |
| 11 | Footer (last page) | Printed (or recorded) at and by; document control (GMP); notices; QR | frame |
| 12 | Running footer (every page, page margin) | Left: document control (GMP) or printed-by line. Centre: copy line or watermark word. Right: **Page x of y** | `@page` margin boxes |

## 3. Paper and page (S-3)

- Paper: **A4** by default; **US Letter** with the setting `documents.print.paper_size` (site value over organisation
  value). Labels always print at the label's size. Recorded documents freeze the size when recorded.
- Margins: 18 mm top and bottom, 14 mm left and right; the running header and footer sit inside these.
- "Page x of y" on every page, from `@page` margin boxes (Chrome and Edge 131 or newer).
- Landscape only where the table needs it: dispensing sheet, reports.

## 4. Typography and layout (S-4)

| Item | Rule |
|---|---|
| Font | Inter (fallback Helvetica / Arial), black on white. Body 9.5 pt, tables 9 pt, column heads 7.5 pt capitals, title 15 pt bold capitals. Nothing on an A4 document is smaller than 7.5 pt. |
| Tables | Header row repeats on every page, a row never splits across pages, rules between rows, numbers right-aligned with tabular figures. |
| Money | `fmtMoney`: `₱1,234.56` (another currency keeps its code, `USD 1,234.56`), from decimal strings, never a float. |
| Quantities | Always with the unit: `48 pcs`, `17.821 kg`, `1,200 mL` (`fmtQty`, `fmtMass`). |
| Dates | Month in words: `03 Dec 2026`, `03 Dec 2026, 14:07`. Never `2026-12-03` or an ISO time stamp. |
| Totals | A separate block aligned under the amount column; the grand total bold with a double rule. |
| Sections | Section heading with a rule; long documents break pages between parts, never inside a signature block. |
| No developer text | No template ids, checksums, ISO times or status codes in the readable text. The checksum stays in the record (document page), not on paper. |

## 5. Marking rules (S-7, S-8)

| Situation | Watermark | Marking line (under the title and in the bottom margin) |
|---|---|---|
| Not approved or not issued yet (draft, waiting for approval) | DRAFT | "DRAFT — not approved, do not use" |
| Approved or issued | — | — |
| Voided | VOID | — |
| Cancelled | CANCELLED | — |
| Replaced by a newer revision | SUPERSEDED | — |
| Reprint of a recorded document | — | "REPRINT n" |
| Copy for someone (customer, supplier, driver, file) | — | "CUSTOMER COPY" … |
| Money document (invoice, statement, credit note, their portal copies) | — | the copy notice, default **"COPY — not an official receipt"** |

The official BIR invoice or receipt is issued by the accountant's system (A-FIN-28). The copy notice wording is the
setting `documents.print.copy_notice` (approval needed); the accountant gives the exact words (A-PRINT-03). This system
never prints an "Official receipt" or claims a BIR registration.

## 6. GMP records (S-6)

Production and QA records (BMR, paper batch record pages, dispensing / weighing sheet, traveler, packing list, count
sheet) follow good-documentation practice in the style of ISO 22716 (cosmetics GMP). The **format** is built in; the
**content** (which checks, limits and words) is QA's configuration.

| Rule | How it prints |
|---|---|
| Controlled form | Every page's footer: "Form ⟨code⟩ · Version ⟨v⟩ · Effective ⟨date⟩" from `documents.print.form_controls` (QA, approval needed). Without a code: "Form code not set — QA to assign". |
| Page x of y | Every page; the batch, product and lot in the running header. |
| Entries in ink | The box "How to fill in this record" on the first page: blue or black ink, no pencil, no correction fluid. |
| Corrections | One line through, still readable, initials, date and reason (same box). Electronic corrections print as "was → now" with who and when (BMR part 6). |
| No blank spaces | Empty boxes get "N/A"; unused space is lined through (same box); write-in tables have ruled rows. |
| Signatures | "Done by / Checked by / Approved by" with name, signature and date for each step; QA release on its own block. |
| Controlled copy | "Controlled record: …" and "Printed copies are uncontrolled unless signed" in the footer (template text). |

QA confirms these words and the form codes (A-PRINT-05, A-PRINT-06). Regulatory content (FDA Philippines, ASEAN
Cosmetic Directive) is never written into code.

## 7. Browsers (S-9)

- **Chrome first** (Windows, Android, Chromebook), **Edge** the same engine. In the print window: Paper A4 (or the set
  size), Margins **Default**, Scale **100 %** (labels: "Actual size"), "Background graphics" on. Because the pages
  have their own header and footer, Chrome does not add the page address and date; if an old Chrome still shows them,
  untick "Headers and footers".
- **Safari** (Mac, iPad): prints the document and the first-page header; it does not print the running header, footer
  or page numbers (no `@page` margin boxes). Use Chrome for records that need "Page x of y".
- Print-only rules live in the print stylesheet: no app menu, buttons, links or hints on paper (`.pf-bar`, `.no-print`
  hidden); the grey screen background and the sheet shadow are screen only.
- **Never a blank page (S-10):** when there is nothing to print yet (a pick list not recorded), the printed page says
  so in words instead of coming out empty.

## 8. Labels (S-11)

| Rule | Value |
|---|---|
| Size | The label template's media size (for example 100 × 50 mm); `@page` is the label size, one label per page, margin 0. |
| Smallest text | 6 pt for any readable text, 5 pt only for the trace reference; name, lot and expiry are the biggest. |
| Lot and expiry | On every lot, box and piece label, bold, next to each other, never cut off. |
| Barcode | QR (or Code 128) with a quiet zone of at least 4 modules (QR) / 10 modules (Code 128) inside the label. |
| Long text | Storage conditions wrap to a second line instead of being cut off with "…". |
| Regulatory content | The consumer pack label (product name, net content, ingredients, manufacturer, batch, expiry, FDA notification) follows the ASEAN Cosmetic Directive and FDA Philippines rules. This system prints internal lot, box, shelf and piece labels; the consumer label artwork and its words are QA's and regulatory's (A-PRINT-08). |

Label v3 applies the minimum sizes and the wrapping (A-PRINT-07); v1 and v2 stay for labels printed with them.

## 9. Documents and their parts

| Document | Route | Signatures | Marking | Renderer |
|---|---|---|---|---|
| Quotation | `/print/quotation/[id]` | Prepared by · Conforme (customer) | DRAFT until sent | React frame |
| Order confirmation | `/print/order-confirmation/[id]` | Prepared by · Conforme (customer) | — | React frame |
| Invoice (billing copy) | `/print/invoice/[id]` | Prepared by · Approved by | copy notice; VOID | React frame |
| Statement of account | `/print/statement/[customerId]` | — | copy notice | React frame |
| Credit note | `/print/credit-note/[id]` | Prepared by · Approved by · Received by | copy notice; DRAFT; VOID | React frame |
| Return receipt | `/print/return-receipt/[returnId]` | Received by · Checked by · Customer | — | React frame |
| Complaint acknowledgement | `/print/complaint-acknowledgement/[complaintId]` | Received by | — | React frame |
| Stock count sheet | `/print/count-sheet/[id]` (the old `/inventory/counts/[id]/sheet` redirects) | Counted by · Checked by | GMP form control | React frame |
| Report | `/print/reports/[code]` | — | — | React frame (landscape) |
| Portal copies | `/portal/documents/[kind]/[id]` | — | CUSTOMER COPY + copy notice | React frame |
| Purchase order | `/print/purchase-order/[id]` | Prepared by · Approved by · Supplier conforme | SUPPLIER COPY; DRAFT | `purchase_order` v2 |
| Pick list | `/print/pick-list/[pickId]` | Picked by · Checked by | — | `pick_list` v2 |
| Packing list | `/print/documents/[id]` | Packed by · Checked by | GMP form control | `boxing_note` v2 |
| Delivery receipt | `/print/delivery-receipt/[shipmentId]` | Released by · Delivered by · Received by | copy word per copy | `delivery_receipt` v3 |
| Dispensing (weighing) sheet | `/print/dispensing-sheet/[batchId]` | Weighed by · Checked by per line | GMP | `dispensing_sheet` v2 |
| Traveler | `/print/traveler/[batchId]` | per step | GMP | `traveler` v2 |
| BMR | `/print/bmr/[batchId]` | per part, QA release | GMP; CONTROLLED COPY | `bmr` v3 |
| Paper batch record pages | batch page "Print the paper record" | per step | GMP | `bmr_paper_page` v2 |
| Labels | `/print/labels/[jobId]` and label screens | — | REPRINT n | `label` v3 |
| Receiving labels | `/print/labels/receipt/[grId]?jobs=…` | — | REPRINT n | `label` v3 |

The lot page's "Print label" (`/print/lot-label/[lotId]`) and the box label link (`/print/box-label/[containerId]`) open
the label request; what they print is a label job. `/print/lot-label/receipt/[grId]` asks for printer and copies only.

Not built yet (each needs its process owner first; when built it uses this frame): goods receipt report, supplier
return note, QA release / certificate of analysis, take-out sheet, product request summary.

## 10. Settings

| Key | Default | Who | Approval |
|---|---|---|---|
| `documents.company.name` | organisation name | owner | — |
| `documents.company.address` | empty | owner | — |
| `documents.company.tin` | empty | owner with the accountant | yes |
| `documents.company.contact` | empty | owner | — |
| `documents.print.paper_size` | A4 | owner or IT | — |
| `documents.print.copy_notice` | "COPY — not an official receipt" | owner with the accountant | yes |
| `documents.print.form_controls` | none (prints "Form code not set — QA to assign") | QA | yes |

Every change is a settings change with its audit entry (governance service). The lite demo sets fictional values.

## 11. How to add a printed document

1. Office document: a page under `src/app/print/<name>/` that checks the permission on the server, loads through the
   module service, reads `printSettings(ctx, siteId)` and renders `<PrintDocument>` with the shared parts.
2. Recorded document: a renderer with `frame: true` built with `renderers/frame.ts`, registered first for its kind.
3. Add it to the manifest of `tests/e2e/print.cjs` and to §9.
