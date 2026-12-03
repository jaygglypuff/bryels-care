# Print audit: every printable document, before the print standard (2026-12-03)

Owner (2026-12-03): "The paperworks that can be printed are too ugly and not conforming with standards. It looks simple
and unformatted." The owner delegated the design decisions. This page lists what prints today, what is wrong with each
and which rule of the new standard (`docs/print/standard.md`, ADR-147) it breaks. It was written **before** any change.

How it was measured: the lite demo (own database `bryels_doc_dev`, production build on port 3732), after the full
demo storyline (`tests/e2e/demo-rehearsal.cjs`) had made the purchase orders, batches, BMRs, labels, pick list,
delivery receipt, invoice and portal copies. Each document was printed to PDF with Chrome (Playwright `page.pdf`, A4
and US Letter; labels at their own size) by `tests/e2e/print.cjs` in `MODE=before`. Renders of the 8 most-used
documents: `docs/qa/print-shots/before-*.png`. Documents the lite demo has no record for (quotation, credit note,
customer return, complaint, stock count) were audited from the code; they use the same page pattern as the invoice.

Readers: the owner (column "What is wrong", in plain words) and engineers (file and standard rule).

## 1. What prints today

There are three different print systems and no shared one:

| Family | How it prints | Files |
|---|---|---|
| **A. Office documents** (React pages) | A page per document with its own Tailwind classes, its own `@page` line and a company block copied into each file as a demo constant | `src/app/print/{quotation,order-confirmation,invoice,statement,credit-note,return-receipt,complaint-acknowledgement,reports}`, `src/app/(app)/inventory/counts/[id]/sheet`, portal `src/app/(portal)/portal/(signed-in)/documents/[kind]/[id]` |
| **B. Recorded documents** (numbered, checksummed renderers, ADR-026) | HTML strings from code renderers, three separate copies of almost the same stylesheet | `src/modules/documents/renderers/{fulfilment-shared,batch-sheet-shared}.ts` (PO, pick list, packing list, delivery receipt, dispensing sheet, traveler), `bmr-v1/v2`, `bmr-paper-page-v1` (+ `src/modules/production/paper-pack-html.ts`) |
| **C. Labels** | Label renderers v1/v2 at the label's size | `src/modules/documents/renderers/label-v1.ts`, `label-v2.ts`, routes `src/app/print/labels/**` |

## 2. Findings that apply to many documents

| # | What is wrong | Where | Standard rule broken |
|---|---|---|---|
| X-01 | No shared print look. Every office document repeats its own header, table and footer styles; the recorded documents have three near-identical stylesheets. A change in one place never reaches the others, so documents drift apart. | families A and B | S-1 one frame |
| X-02 | The company block is a **demo constant written into five files** ("Lot 7 Sampaguita Road … (demo address)"). No TIN, no e-mail, not taken from settings, so a real company could not print its own address without a code change. Recorded documents print only the organisation name and a site line. | quotation, order confirmation, invoice, statement, credit note; all of B | S-2 company block from settings |
| X-03 | **No "Page x of y"** on any office document (A), so a page that falls out of a two-page invoice or statement cannot be put back. | all of A | S-3 page x of y |
| X-04 | **Browser header and footer** (the page address and the print date and time) print in the margins of the office documents when Chrome's "Headers and footers" box is on (the default on many computers): the pages set a margin but no margin content. | all of A | S-9 no browser text |
| X-05 | **No document control on GMP records**: the BMR, dispensing sheet, traveler and paper pages show a template code ("BMR-STD v1", "Template DR-STD v2 · checksum 471c9cc8") instead of a controlled form code, version and effective date. | BMR, dispensing sheet, traveler, paper pages | S-6 GMP form control |
| X-06 | **Developer text in footers**: raw ISO time stamps ("Source rev 2026-12-03T06:43:19.802Z"), "checksum", template ids. People cannot read these; auditors ask what they mean. | all of B | S-4 dates in words; ADR-143 R5 |
| X-07 | **Money not in one format**: the purchase order prints "5000.00" (no peso sign, no thousands separator); the portal copies print "PHP 8,880.00" instead of "₱8,880.00". | purchase order, portal invoice and statement | S-4 money; ADR-143 R6 |
| X-08 | **A blank sheet** comes out when nothing is recorded yet: the pick list, dispensing sheet and traveler print pages hide everything on paper when no document was recorded, so "Print" gives an empty A4 page with no hint. | pick list, dispensing sheet, traveler (`before-pick-list.png`) | S-10 never a blank page |
| X-09 | **No signature blocks** where the process needs a named person: quotation and order confirmation have no "Conforme / accepted by"; the credit note, return receipt and count sheet have no "Prepared by / Checked by / Approved by"; the purchase order prints role titles above a line with no place for the name, signature and date. | quotation, order confirmation, credit note, return receipt, count sheet, PO | S-5 signature block |
| X-10 | **No barcode or QR of the document number** on office documents, so a printed invoice or order confirmation cannot be scanned back to its record (recorded documents have one). | all of A | S-2 frame QR |
| X-11 | **Status marking inconsistent**: the invoice and credit note show a faint grey "VOIDED"; the BMR shows a pale red diagonal word over the text; quotations and order confirmations show nothing; drafts are never marked "DRAFT". | all | S-7 marking rules |
| X-12 | **Copies are not marked as copies**: the staff-printed invoice says "Billing invoice" with a long sentence at the bottom; the portal copy has a sentence too; neither says plainly "COPY — not an official receipt". The official BIR invoice/receipt stays the accountant's (A-FIN-28). | invoice, statement, credit note, portal copies | S-8 copy marking |
| X-13 | **Paper size fixed to A4** in code on office documents; US Letter (common on office printers in the Philippines) cannot be chosen and A4 layouts are shrunk by the browser. | all of A | S-3 paper size setting |
| X-14 | **Totals inside the line table** (a table footer row) instead of a totals block aligned under the amount column; subtotal, tax and total are not separated from the lines. | quotation, order confirmation, invoice, credit note, PO | S-4 totals block |
| X-15 | Tables **not set to keep rows whole** on the statement, credit note and complaint page, and headers do not repeat on the count sheet sections. | statement, credit note, count sheet | S-4 tables |
| X-16 | **Screen look in print**: the portal copy prints the rounded white card, its shadow and the grey page background; the count sheet prints inside the app page. | portal copies, count sheet | S-9 print-only CSS |

## 3. Document by document

| # | Document | Route / renderer | What is wrong (besides the cross-cutting items) | Standard |
|---|---|---|---|---|
| D-01 | Quotation (price offer) | `/print/quotation/[id]` | X-01..04, X-09, X-10, X-13, X-14. Validity is a line in the header, not a clear "Valid until"; no terms block; no place for the customer to accept. | S-1..S-5 |
| D-02 | Customer order confirmation | `/print/order-confirmation/[id]` | X-01..04, X-09, X-10, X-14. "Date" is the print day, not the order date (same field name, different meaning). | S-1..S-5 |
| D-03 | Pick list | `/print/pick-list/[pickId]`, `pick_list` v1 | X-05/X-06 (template code, ISO time), **X-08 blank sheet when not recorded**. | S-2, S-10 |
| D-04 | Packing list (boxing note) | `/print/documents/[id]`, `boxing_note` v1 | X-06; no "Packed by / Checked by" signature lines. | S-5 |
| D-05 | Delivery receipt | `/print/delivery-receipt/[shipmentId]`, `delivery_receipt` v2 | X-06; the acknowledgement watermark ("ACKNOWLEDGED 03 Dec 2026, 14:43") is a big diagonal text over the receipt and the received-by block; three copies print but the copy word is small; no "Released by / Delivered by / Received by" row with name, signature and date for the driver copy. | S-5, S-7 |
| D-06 | Invoice (billing copy) | `/print/invoice/[id]` | X-01..04, X-10, X-12, X-13, X-14. Company TIN missing (the customer's TIN prints, ours does not). | S-2, S-8 |
| D-07 | Statement of account | `/print/statement/[customerId]` | X-01..04, X-12, X-13, X-15. | S-1..S-4, S-8 |
| D-08 | Credit note | `/print/credit-note/[id]` | X-01..04, X-09, X-12, X-14, X-15. | S-1..S-5, S-8 |
| D-09 | Purchase order | `/print/purchase-order/[id]`, `purchase_order` v1 | **X-07 amounts "5000.00"**, X-06, X-09 (approver line without name/date place). | S-4, S-5 |
| D-10 | Goods receipt (receiving report) | — | **Not built**: receiving prints labels only; there is no receiving report with received by / checked by. | gap (§5) |
| D-11 | Supplier return | — | **Not built**: no printable return note for the supplier. | gap (§5) |
| D-12 | Labels: lot, box, piece, shelf, packaging | `/print/labels/[jobId]`, `label` v2 | Printed at the right size (100 × 50 mm piece label, `before-label-job.png`). Text down to **4.5 pt** (caption on small labels, trace line); storage text **cut off with "…"** ("Store below 30 °C, awa…"); status words are codes in capitals (QUARANTINE / RELEASED). Consumer label regulatory content (ASEAN Cosmetic Directive / FDA Philippines) is not this system's label and is not checked. | S-11 labels |
| D-13 | Batch manufacturing record (BMR) | `/print/bmr/[batchId]`, `bmr` v2 | The best document today (seven parts, page x of y, headers repeat, rows whole). Missing: X-05 form code / version / effective date; the "good documentation" rules (ink, single-line corrections with initials and date, no blank spaces left unlined) are not printed; company address missing; X-06 checksum text; the pale red diagonal "CONTROLLED COPY" runs across the weighing table. | S-6 |
| D-14 | Paper batch record pack | batch page "Print the paper record", `bmr_paper_page` v1 | Says what to do with no internet; has Yes / No / N/A boxes. Missing: X-05 form control and the GMP entry rules on every page. | S-6 |
| D-15 | Weighing record (dispensing sheet) | `/print/dispensing-sheet/[batchId]`, `dispensing_sheet` v1 | X-05, X-06, **X-08 blank sheet** when not generated. | S-6, S-10 |
| D-16 | Batch traveler | `/print/traveler/[batchId]`, `traveler` v1 | X-05, X-06, **X-08 blank sheet** when not generated. | S-6, S-10 |
| D-17 | QA release / certificate of analysis | — | **Not built**: QA's release is on screen and in BMR part 7; a CoA needs QA's form and rules (ADR-139 open item). | gap (§5) |
| D-18 | Stock count sheet | `/inventory/counts/[id]/sheet` | Prints inside the app page (X-16); no company block, no page x of y, no "Counted by / Checked by" (X-09); header does not repeat per page (X-15). | S-1, S-5 |
| D-19 | Take-out sheet | — | **Not built** (take-outs are screen records, ADR-138). | gap (§5) |
| D-20 | Product request summary | — | **Not built** (ADR-145 is screen and portal only). | gap (§5) |
| D-21 | Customer return receipt | `/print/return-receipt/[returnId]` | X-01..04, X-09 (no received by / checked by), X-13. | S-1..S-5 |
| D-22 | Complaint acknowledgement | `/print/complaint-acknowledgement/[complaintId]` | X-01..04, X-13; status word is in a plain line. | S-1..S-4 |
| D-23 | Reports (any report, "Print") | `/print/reports/[code]` | X-03, X-04, X-13; **ISO dates** in cells (2028-07-25), **status codes** ("released", "quarantine"), quantities without separators (21384.764). | S-4, ADR-143 R5/R8 |
| D-24 | Portal copy: invoice, statement, delivery receipt | `/portal/documents/[kind]/[id]` | X-07 "PHP 8,880.00", X-12 (copy marking is a sentence), X-16 (card, shadow and grey background print), X-03, X-04. | S-1, S-4, S-8, S-9 |

## 4. What already conforms (kept)

- Recorded documents are numbered, checksummed and re-rendered from the frozen data (ADR-026); labels and the BMR
  print at the right size; the BMR and fulfilment documents already repeat table headers and keep rows whole.
- Pick, packing and delivery documents never print prices or box/lot barcodes (A-RPT-15).
- Server-side permission checks exist on every print route (each route calls `requireContext` and `ctx.can(...)`, and
  the services scope by site).

## 5. Gaps that are not a re-style (not built in this change)

D-10 goods receipt report, D-11 supplier return note, D-17 QA release / CoA, D-19 take-out sheet, D-20 product request
summary. Each needs the owning process to say what the paper is for (and, for the CoA, QA's form and limits). They are
listed in `docs/print/standard.md` §9 as next steps; when built they use the shared frame like every other document.
