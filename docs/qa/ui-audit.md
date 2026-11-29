# UI consistency audit (ADR-136 phase 2, ADR-143) — 2026-11-29

Owner: "there are still inconsistencies in UI and UX, need a flawless and easy to understand steps and usage."
An earlier audit was lost in a container restart; this is a fresh one. The rules it measures against are in
`docs/ui/rules.md` (R1–R23).

## How it was done

1. **Walk every menu page per role** on a fresh lite demo (database `bryels_ui_dev`, production build on port 3711):
   `BASE=http://localhost:3711 node tests/e2e/ui-audit.cjs` signs in as the owner, sales, finance, warehouse
   (`warehouse.nfd`), production operator (`operator.nfd`) and QA (`qa.nfd`), opens every entry of the person's own
   sidebar at 1440 px (desktop), 820 px (tablet) and 390 px (phone) — 132 menu entries, 402 page loads — and records
   the menu word, H1, breadcrumb, sideways scroll, a table header covering a row, developer text (`snake_case`, ids,
   "PHP 1,234"), ISO dates, green buttons in the page header and error pages. `RECORDS=1` then opens the first record of
   every list, `/help`, a wrong address and two missing records at 1440 and 390 px (122 more loads).
2. **Read the shared parts and grep the code** for the rules a browser walk cannot see (status word tables, money
   formatters, date fields, browser pop-ups, button verbs, not-found pages).

Menu sizes found: owner 60 entries, warehouse 27, finance 15, QA 14, sales 11, operator 5.

## Findings

Severity: **High** = a person can misread what happened or cannot go on; **Medium** = the same thing looks or reads
two ways; **Low** = polish. "Fix" is the planned fix; the status column is filled in by the fixing commits.

| ID | Page(s) | Problem | Rule | Sev | Fix | Status |
|---|---|---|---|---|---|---|
| U-01 | Every list and record page with a status | The same stored status reads differently by page: a released lot is "Released" (default chip: trace, batch records, Home), "Ready to use" (Stock) and "OK to use" (QA); `draft` is "Draft", "Not finished", "Being written", "Being prepared", "Draft – not sent for approval", "Draft – not in the books yet"; `cancelled` is "Cancelled" or "Cancelled (kept on record)"; `closed` is "Done", "Closed" or "Finished"; part states are "Part delivered", "Partly sent out", "Part paid". About 40 chip components each kept their own word table. | R1 | High | One table `src/ui/status-words.ts` read by `StatusChip kind=…`; the chip components become thin wrappers | Fixed (3675f02) |
| U-02 | Production orders (list, order page) | A new production order's chip says "To approve" while every other record waiting for an OK says "Waiting for approval". | R1 | Medium | `production_order.draft` = "Waiting for approval" in the one table | Fixed (3675f02) |
| U-03 | Customer orders, Production orders, Taken out at 820 px; Taken out at 390 px | The table header sticks 56 px down **inside** the table box and covers the first row (the box scrolls sideways below 1024 px, so the header sticks to the box, not the page). | R15 | High | `DataTable` header sticky only from 1024 px | Fixed (a2a10d2) |
| U-04 | Any wrong address (`/this-page-does-not-exist`) | The bare framework page "404 · This page could not be found", no frame, no words, no way back. | R14 | High | Root `not-found.tsx` and an in-frame `(app)/not-found.tsx` with plain words, "Go to Home" | Fixed (a2a10d2) |
| U-05 | Missing order, customer, purchase order, portal order/document | Five different not-found looks and words ("Order not found · Back to sales orders" says "sales orders"; "Customer not found"; the purchase order page answers HTTP 200 with its own box). | R14, R2 | Medium | One `NotFoundPanel` (`src/ui/not-found.tsx`) used by every not-found page | Partly: the five not-found pages and the root use `NotFoundPanel` (a2a10d2); about 30 record pages still show their own "… not found" box (plain words and a back button, HTTP 200) — next pass |
| U-06 | Label layouts (send for OK), Documents (void), Working without signal (remove from queue), sales forms hook | Browser pop-ups (`window.confirm`): blocked in the installed app and on some phones, so the button did nothing. | R20 | High | `useOnPageConfirm` / in-page "Yes / Back" | Fixed (a2a10d2) |
| U-07 | 48 forms (orders, bills, payments, receiving, plans, QA, maintenance…) | 70 raw date boxes; each shows the browser's own order (12/03/2026), which many people read as 12 March; no shared part. | R9 | Medium | One `DateInput` with the picked day in words under the box | Fixed (1a45709) |
| U-08 | Purchase order wizard, buying pages, Homes, Reports, payments list, reorder, payment messages, customer portal | About ten own money formatters, most through floating point (`toNumber()`); the customer portal shows "PHP 51,600.00" while staff screens show "₱51,600.00". | R6 | Medium | `fmtMoney(v, { currency, whole })` exact on the decimal string; local helpers call it | Fixed (a2a10d2, 1a45709); printed documents (`customer-copies`, `invoice-copies`, portal document datasets) keep "PHP 1234.00" (paper layouts, QA/accountant sign-off) |
| U-09 | Help (sidebar foot, account menu) as Sales or Finance | Opens "Site manager – your day in 5 steps": steps about planning and approving that are not their job. | R12 | High | Role guides "Sales – your day in 5 steps" and "Finance – your day in 5 steps"; the "?" fallback too | Fixed (1a45709) |
| U-10 | Sidebar (owner 60 entries, warehouse 27) | Every rare screen is listed open; the owner's menu is two screens tall. | R11 | Medium | Rare pages folded under "More (n)" inside each area; opens by itself when the open page is inside | Fixed (1a45709): owner sidebar 60 → 28 entries shown + "More (n)" per area |
| U-11 | Sell › "Deliveries", Buy & stock › "Deliveries received" / "Deliveries coming" | "Deliveries" alone does not say in or out. | R3 | Medium | "Deliveries out" (to customers) and "Deliveries in" (received); "Deliveries coming" stays (not yet here) | Fixed (1a45709) |
| U-12 | Finance Home; operator Production orders | Menu "Home" opens a page titled "Money" (breadcrumb "Home"); the operator's "Production orders" opens "My work". | R10 | Low | Kept on purpose (Home is the person's start page; the operator's list is their own work) and written down as exceptions in R10 | Kept on purpose (written in R10) |
| U-13 | Customer returns, Stock counts, Taken out (warehouse); delivery-in record | Two green buttons in one page header. | R13 | Medium | One green; the other outlined | Not a problem: the walker counted the Help button's light-green hover class as a second primary (walker fixed, 9a2891c) |
| U-14 | Business overview (detailed); What each number means | Codes on screen: `batch_qa`, `delivery_coming`, `ready_to_put_away`, `sales_order_confirmed`, `count_open_box`; table and column names (`sales_order_state_transitions`, `created_at`). | R5 | Medium | Codes in words on the overview; the definitions page is the accountant's technical reference (kept, folded) | Fixed on the overview (9a2891c); the definitions page stays the accountant's technical reference |
| U-15 | Decide many lots at once; report pages (stock, customer orders) | ISO dates on screen ("2028-11-18"). | R8 | Low | `fmtDate` | Fixed (9a2891c) |
| U-16 | 17 record pages | The history section is called "What happened", "What happened (history)", "Timeline", "What happened to it", "What happened lately", "What happened to this order" or "History". | R17 | Low | "History" everywhere | Fixed (1a45709) |
| U-17 | Purchase order page, take-out page | No "Next step" line in the header (every other record page has one). | R17 | Low | Next step line from the existing state | Not fixed (next pass): needs the purchase order and take-out next-step rules in words |
| U-18 | Imports, units, inspection plans, boxing, how-to sheets, label layouts, To approve (7 kinds), numbering, recipes; quotes, price lists, orders, returns | Different verbs for the same action: "Submit for approval" / "Send for an OK" / "Send to QA for OK" / "Submit for checking"; "Reject" / "Not OK" / "Say no"; "Send back to draft" / "Send back to change" / "Send back". | R4 | Medium | Send for approval · Send for checking · Say no · Send back | Fixed (9a2891c) |
| U-19 | Every form with field errors (e.g. New production order, QA6 P-12) | A field's error shows twice: under the box and again above the button. | R19 | Low | `FormMessage` hides a message that only repeats a field error of the same form | Fixed (a2a10d2) |
| U-20 | ~60 list pages (finance, buying, QA, deliveries, labels, set-up) | Two list looks on a computer: the `DataTable` (columns, header, sort) on the reference pages and the stacked `PlainList` rows (no column headings) elsewhere. | R16 | Medium | `PlainList` draws the same table frame on a computer (column headings, 48 px rows, hover, count line) and keeps its phone rows | Fixed (a2a10d2): the frame and columns are shared; pages that want sortable columns still move to `DataTable` one by one |
| U-21 | Production order progress strip; order and quote strips | The first step is called "Draft" while the chip says "Waiting for approval" (production) — the person sees two names for one step. | R1, R5 | Low | Strip step word from the one table | Fixed (3675f02): the strip reads the module label, now "Waiting for approval" |

Not found as problems (checked): no page scrolls sideways at 390 px; no error page on any menu entry for the six
roles; no ids (uuid) on screen; the H1 equals the menu word on 130 of 132 entries (U-12 are the two others).

## Before / after

Screenshots: `docs/qa/ui-shots/` (before = `*-before.png`, after = `*-after.png`, phone 390 and desktop 1440, device
scale 2).
