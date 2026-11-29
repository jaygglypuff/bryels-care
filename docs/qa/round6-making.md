# QA round 6: making and quality (findings)

Round 6, area **making and quality**: production orders, the plan, recipes and the ways of adding
(ADR-137), Get materials, weighing, steps and the batch record, the clean-area check (line
clearance), pieces made, "Made for" (ADR-138), QA stop/let go and the batch QA check, problem
reports, and the production and QA Home and To approve screens. Warehouse and buying (ADR-142) and
sales/money are out of scope.

The first attempt (ADR-141) was lost with its notes; this is a fresh walk. Known items from it were
checked again, not assumed.

**How it was tested.** Own database with the lite demo (`DEMO_SEED_VERSION` 2026-11-28.1), a
production build on port 3702, Playwright (Chromium) as Cora (planner), Dino (site manager), Rhea
(operator), Jun (checker), Nina (QA) and Ana (owner) at 390 × 844 (phone), 820 × 1180 (tablet) and
1440 × 900 (desktop). 13 menu pages × 5 people × 3 sizes had no error page, no console error, no
failed request and no sideways scrolling. Then flows by hand: a new production order for 15 bars
(a part batch), approve from To approve, Get materials, the clean-area check with a "No", weighing
with the last 4 numbers of the lot, the checker's list, a reading outside its range, QA's batch
review, the closed batch's close page, the batch record (BMR) preview and "Stop a lot".

Severity: **Blocker** stops the work; **Major** gives a wrong number or a wrong message, or a person
cannot finish without help; **Minor** words or layout.

| # | Sev | Where | What an ordinary person sees | Fix |
|---|---|---|---|---|
| P-01 | Major | Get materials, the batch, what is set aside | A production order for 15 bars (part of a 120-bar recipe) asks to take **15.003 wrappers** and **0.625 shipping box**. Nobody can take 0.625 of a box; the set-aside stock and the batch record carry the same broken numbers. | Packaging counted in pieces is rounded **up to whole pieces** per batch, after dropping the tiny rest of the batch-size rounding (15.003 → 15, 0.625 → 1). Same rule for the batch's list and for what the order sets aside. |
| P-02 | Major | QA › Batch · full QA review | Bottles, caps and boxes are listed under "Ingredients weighed" as "Needed 96.0 g (± 0 %) · weighed 0.0 g — OK". Pieces shown as grams; "weighed 0" marked OK. | Packaging gets its own list "Packaging (counted when packing)" in pieces; ingredients keep grams. Percentages are shown with at most 2 decimals (see P-13). |
| P-03 | Major | Batch › Close the batch, on a closed batch | A batch QA said OK to and that closed by itself shows "Batch has a QA decision — **Blocks closure** — Batch is already closed", "QA decision on record — **Blocks closure** — No QA decision matching the batch is on record" and "Pieces made checked — Not required for a **rejected** batch". QA reads that the decision is missing. | A closed batch is checked as the batch it was when it closed (OK to use or Not OK, from its last move to closed): the checks show the real decision and nothing "blocks" a closed batch. |
| P-04 | Major | QA › Stop a lot; Take out stopped stock; decide many lots; close / reopen a batch | "Stop it" opens a browser pop-up (ADR-083 says on the page). In an installed app or a browser that blocks pop-ups the button does nothing at all; on a phone the pop-up hides the page. | The same on-page "Yes, continue / Back" question as every other form (`useOnPageConfirm`). |
| P-05 | Major | Production order in progress | An order for 2 batches whose second batch will not be made (no materials, the customer took fewer) stays **In progress forever**: Cancel refuses once a batch started, nothing else ends it, and the materials for the second batch stay set aside. ("Unfinished lines" in the lost round.) | **End the order with what was made** (planner or manager, with a reason): batches not started are dropped, what was set aside for them goes back, the order becomes Made with "Ended with 1 of 2 batches: …". Batches that are being made must be finished first. State machine, audit, migration 0046 (who, when, why). |
| P-06 | Major | Clean-area check (step 1) | After a "No" the button says **"Save and report a problem"** but no problem report is made. The answer is "Item 1 answered "no": … Resolve it and answer again, or raise a deviation." | The button says **Save**. The message: "Not done yet: "Nothing from the last batch is left" is No. Fix it, then answer Yes. If you cannot fix it, tap Report a problem." The "No" and its note stay in the batch record. |
| P-07 | Minor | Making step with a reading | "Type the Oil temperature (°C) first." stays under the box after the person typed it. | The reminder hides once something is typed; the server still checks. |
| P-08 | Rule (QA) | Clean-area check | The demo items ("Nothing from the last batch is left", "Tables, pots and tools are clean") are fictional examples, and the rule "a No blocks the step until it is answered Yes again" is not confirmed by QA. Whether a "No" fixed on the spot may count as done, and whether a second person must check the clean area, are quality rules. | Not invented in code: kept as built (strict: No blocks; history kept), flagged **A-QA6-MK-01** for QA. |
| P-09 | Minor | Weigh, a line in kg | Typing grams in a kg box (1200 instead of 1.2) answers "Too much by 1,198.936 kg". | When the number ÷ 1000 is inside the range: "Did you type grams? This box is in kg: 1200 g = 1.2 kg." |
| P-10 | Minor | Planner Home | "Next: 1 production order **are** approved but not started." | "1 production order is approved but not started." |
| P-11 | Minor | New production order | "Needed by" before the start date is saved; the order is born Late. | Checked again: intended (an order already late can be written in); see Results. |
| P-12 | Minor | New production order | A wrong number shows its message twice (under the box and above the button). | The field message only. |
| P-13 | Minor | QA review | "Glycerin … (± 0.833333 %)". | At most 2 decimals ("± 0.83 %"). |
| P-14 | Minor | Batch record timeline | "Wrappers counted (MAT-0015): difference 0" for bottles, caps and boxes, with codes. | "Packaging counted: Lotion Bottle 250 mL, difference 0"; "Packaging taken: …". |
| P-15 | Minor | Production orders on a phone | Tapping the order number on a card does nothing; only the green button opens something. | The product name and number open the order. |
| P-16 | Rule (QA) | Weighing | The checker signs each weighing ("Looks right (all 5)") and then the same "Weigh the ingredients" step again. | Left as built (two sign-offs are a GMP decision); **A-QA6-MK-02** asks QA whether one check of all weighings may close the step. |
| P-17 | Minor | QA › Stop a lot | When QA stops a raw-material lot, the page does not say which batches already used it, including batches being made now. | The stop page lists "Used in batches" with their status (read only). |
| P-18 | Minor | Production order sent for approval | The badge says **Draft** while the page says "Waiting for approval" and the order is in To approve. | Badge "Waiting for approval". |
| P-19 | Minor | Close the batch | "controlled reopen", "co-approved", "Revisions and the snapshot never change", "SOP", "transcription". | Plain words. |
| P-20 | Major | Get materials, after weighing | Once the ingredients are weighed, Get materials moves Coconut Oil (weighed 452 g of 451.984 g) to **"Not set aside for this batch — Use the oldest usable lot"** and asks to "use **0.024 g**" of the lye, "0.02 g" of the extract and "0.004 g" of the colour: the crumbs left of what was set aside. The operator thinks something is still to take. | A line that is weighed says "Weighed 452 g" and no lot advice; the crumbs of what was set aside for a line that is weighed are not shown as something to take. |

Checked and fine: To approve inline Approve with the on-page "Yes, approve"; owner sees QA release
because the demo has the owner override on (ADR-073, flagged for QA in A-GOV-OWNER); the weigh card's
"OK from … to …" never shows wider than the server accepts; a reading outside its range asks for QA
or the site manager standing there; the checker can send a weighing back with a reason; QA "Stop a
lot" needs a second QA person to let it go; no sideways scrolling on any page tested.

Not in this round: P-39 (sign-in lockout, already fixed); sales/money; warehouse and buying.

## Results (ADR-141)

| # | Result | How it was checked |
|---|---|---|
| P-01 | **Fixed.** 15 bars take 15 wrappers and 1 box, on the batch and in what the order sets aside | unit `qa6-making`; integration `qa6-making-lite`; browser (phone) `p01-…-after.png` |
| P-02 | **Fixed.** "Packaging (counted when packing)" list in pieces | browser (desktop) `p02-…-after.png` |
| P-03 | **Fixed.** Closed batch: "QA said OK to use", nothing stops closing; closing twice refused | integration `qa6-making-lite`, `bmr-closure`; browser `p03-…-after.png` |
| P-04 | **Fixed.** On-page "Yes, continue / Back" (`useOnPageConfirm`) on Stop a lot, Take out stopped stock, many-lots decision, close, reopen, amend, void paper page | unit (no `window.confirm` under production and quality); browser: no pop-up, `p04-…-after.png` |
| P-05 | **Fixed.** "End the order with what was made" (site manager, owner), migration 0046 | integration `qa6-making` (with negatives) |
| P-06 | **Fixed** (words). "Save"; "… is No. Fix it, then answer Yes. If you cannot fix it, tap Report a problem." | integration `qa6-making-lite`, `batch-execution`; browser `p06-…-after.png` |
| P-07 | **Fixed.** The "type it first" hint hides once typed | code review (client only) |
| P-08 | **Not changed: QA rule.** Flagged A-QA6-MK-01 | — |
| P-09 | **Fixed.** "Did you type grams? This box is in kg: 1053 g = 1.053 kg." | unit; browser `p09-…-after.png` |
| P-10 | **Fixed.** "1 production order is approved …" | unit |
| P-11 | **Not a bug.** A late order can be written in on purpose (tested in `production-orders-v2`); it shows Late | — |
| P-12 | **Not fixed.** The field message and the form message both show; that is the platform's form pattern, left to the UI pass | — |
| P-13 | **Fixed.** "± 0.83 %" | unit; browser |
| P-14 | **Fixed** for new records ("Packaging counted: Lotion Bottle 250 mL"); older records keep the code (audit rows are never changed) | code review |
| P-15 | **Fixed.** Name, pieces and number open the order | browser |
| P-16 | **Not changed: QA rule.** Flagged A-QA6-MK-02 | — |
| P-17 | **Fixed.** "Batches that used it" on the stop page | integration `qa6-making-lite`; browser `p17-…-after.png` |
| P-18 | **Fixed.** Status "To approve" | unit `production-order-status`; browser |
| P-19 | **Fixed.** Plain words on the close page | browser `p03-…-after.png` |
| P-20 | **Fixed.** "Weighed 452 g" under Weighed; no "use 0.024 g" | integration `qa6-making-lite`; browser `p20-…-after.png` |
