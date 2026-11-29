# UI rule book: the one way to do each thing (ADR-143)

Owner (2026-11-29): "there are still inconsistencies in UI and UX, need a flawless and easy to understand steps and
usage." This page is the single list of rules every screen follows. It sits on top of `docs/ux-system.md` (tokens,
frame, components; ADR-136) and the grade-5 words of ADR-088. When this page and an older section disagree, this page
wins. The audit that measured the app against these rules is `docs/qa/ui-audit.md`.

Readers: business owners (what people will see) and engineers (which shared part to use). Every rule names the shared
part in `src/ui` that does it, so a page follows the rule by using the part, not by copying its look.

Tests that guard the rules: `tests/unit/ui-rules-adr143.test.ts` (see the last column).

## 1. Words

| # | Rule | Shared part | Guard |
|---|---|---|---|
| R1 | **One word per status.** Every status chip and every status word on a screen comes from one table, `src/ui/status-words.ts`, read through `StatusChip` (`src/ui/status.tsx`) or `statusWord(kind, status)`. The same stored status says the same word on every page (e.g. `submitted` = "Waiting for approval"; `cancelled` = "Cancelled"; `partially_*` = "Partly …"). A kind may have its own word only where the same code means something else (listed in the table with a comment). | `StatusChip`, `statusWord` | unit: no status word tables outside the registry; every module status has a word |
| R2 | **Glossary words** (owner delegated, 2026-11-29): "production order", "customer order", "purchase order", "batch", "lot", "shelf", "QA waiting area". Not: work order, sales order, PO (in sentences), job, bin/location (in sentences), quarantine (in sentences). Lot status words: **OK to use**, **Waiting for QA check**, **Stopped by QA**, **Not OK – don't use**, **Expired**, **Recalled**. | `docs/help/words.md` | review |
| R3 | **Deliveries** in menus: "Deliveries in" (receiving: deliveries from suppliers) and "Deliveries out" (to customers). Never a bare "Deliveries". | `nav.ts` | unit: nav titles |
| R4 | **The same verb for the same action**: **Save** (keep it, nothing is sent), **Send for approval** (ask someone's OK), **Approve**, **Say no** (refuse; it stops), **Send back** (back to the writer to change, with what to change), **Cancel …** (stop a record; it is kept on record), **Save to the books** (finance post), **Save to stock** (stock post). Not: Submit, Submit for approval, Send for an OK, Reject, Send back to draft, Not OK (as a button). | button labels | unit: no banned verbs on buttons |
| R5 | **No developer text** on screens: no `snake_case` codes, enum names, ids (uuid), "PHP 1,234", raw ISO dates in sentences, "Draft" where the person sees a different state. Codes people use (order numbers, lot numbers, product codes) stay. | `statusWord`, `fmtDate` | audit walker `tests/e2e/ui-audit.cjs` |

## 2. Numbers and dates

| # | Rule | Shared part | Guard |
|---|---|---|---|
| R6 | **Money** is `₱1,234.56` everywhere on screens: the peso sign, commas, two decimals, from a decimal string (never through a float). Big tiles may show whole pesos (`₱12,500`) with `fmtMoney(v, { whole: true })`. Other currencies: `USD 1,234.56`. | `fmtMoney` in `src/lib/qty.ts` | unit: no own peso formatters, `fmtMoney` decimal-exact |
| R7 | **Quantities**: `fmtQty(v, unit)` (commas, fixed decimals per unit), grams as g/kg with `fmtMass`, pieces whole. | `fmtQty`, `fmtMass` | review |
| R8 | **Dates**: `05 Nov 2026` (`fmtDate`), `05 Nov 2026, 14:07` (`fmtDateTime`), `11 Nov` in tight places (`fmtDayMonth`), in sentences `plainDate`. Never `2026-11-05` on screen. | `src/lib/qty.ts`, `src/lib/plain-date.ts` | audit walker |
| R9 | **Date entry**: one field, `DateInput` (`src/ui/core.tsx`). It shows the picked day in words under the box ("Thu 3 Dec 2026"), so the browser's own order (month/day) never confuses. | `DateInput` | unit: no raw `type="date"` outside `DateInput` |

## 3. Page frame and names

| # | Rule | Shared part | Guard |
|---|---|---|---|
| R10 | **One name per page**: the menu word, the page title (H1) and the breadcrumb say the same thing. A record page's H1 is the record's number (or its name when it has no number). | `nav.ts` labels, `PageHeader`, `RecordHeader`, `crumbsFor` | unit `nav-titles`; audit walker |
| R11 | **Short sidebar per role**: each area shows its main pages; rare pages are folded under **More** inside the area (opens by itself when the open page is inside it). No page twice in one person's menu. | `shell.tsx` `tree`, `nav.ts` `buildNav` | unit: no duplicates per role |
| R12 | **Help** in the sidebar foot and the account menu opens the help for the person's job (`/help` picks the role guide; Sales and Finance have their own). The "?" in the top bar opens the help of the screen. | `/help`, `ROLE_GUIDES` | unit: every role has a guide |
| R13 | **Page header**: title, one meta line, then the actions on the right: **one** green (primary) button, the others outlined, rare ones in **⋯ More**. | `PageHeader`, `MoreMenu` | audit walker (green buttons per header) |
| R14 | **Not found**: a missing page or record says so in plain words ("We can't find this page") with a button back to a real list and Home, inside the app frame. Never the bare framework 404. | `NotFoundPanel` (`src/ui/not-found.tsx`) | unit: root and app not-found exist |
| R15 | **Sticky parts never cover content**: the table header sticks under the top bar only where the page scrolls (from 1024 px); on tablets and phones it scrolls with the table. | `DataTable` | audit walker (tablet overlap) |

## 4. Lists and records

| # | Rule | Shared part | Guard |
|---|---|---|---|
| R16 | **Plain lists** use `DataTable` (+ `TableFooter`, `MobileRow` on phones), one `ListToolbar` (status tabs with counts, search, filters, the one New button). Empty: `EmptyState` with what to do; loading: the frame's progress line; error: the segment `error.tsx` with Try again. | `src/ui/kit.tsx`, `EmptyState`, `SegmentError` | review |
| R17 | **Record page template**: back link (phone), kind · site, the number + status chip, the name, one meta line, the progress strip, **one "Next step" line** with the one green button, then details, then **History**. Actions in the header (⋯ More for rare ones). | `RecordHeader` (`src/ui/record.tsx`) | review |

## 5. Forms

| # | Rule | Shared part | Guard |
|---|---|---|---|
| R18 | Label above the box, hint under the box, error under the box in red (replacing the hint). | `Field` | review |
| R19 | A field's error is shown **once**, at the field. The message above the button is shown only when it says something the fields do not (P-12). | `ActionForm`, `FormMessage` | unit: `formMessageShown` |
| R20 | **Never a browser pop-up** (`window.confirm`, `alert`, `prompt`): ask on the page with "Yes, continue / Back". | `ActionForm confirm`, `useOnPageConfirm` (`src/ui/form.tsx`) | unit: no `window.confirm` |
| R21 | Destructive actions are confirmed on the page and say what stays on record; posted records are corrected by reversal (CLAUDE.md). | `useOnPageConfirm({ danger: true })` | review |

## 6. Screens

| # | Rule |
|---|---|
| R22 | Works at 390 px (phone), 820 px (tablet) and 1440 px (desktop) with no sideways scroll of the page; touch targets ≥ 44 px on touch screens. |
| R23 | Every page has loading, empty, error, success and permission-denied states from the shared parts (`EmptyState`, `SegmentError`, `forbidden.tsx`). |

## How to add a status

1. Add the state to the module's state machine (server).
2. Add the word, colour and icon in `src/ui/status-words.ts` under its kind (reuse the common word when the meaning is the same).
3. Use `<StatusChip kind="…" status={…} />` on the page. The unit test fails if a module status has no word.
