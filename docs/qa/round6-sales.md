# QA round 6: sales and money (findings)

Tested 2026-11-29 on the lite demo (`pnpm db:reset`, production build on port 3701) as ordinary people:
Mara (sales), Rosa (finance), Ana (owner), Dino (site manager), Lito (warehouse), at phone size (390 × 844)
and desktop (1440 × 900). The demo rehearsal (`tests/e2e/demo-rehearsal.cjs`) passed first, then the walk
went past it: a part payment, a credit (money back) with approval, a payment larger than what was still
owed, the customer statement, a customer return, three orders that wait for approval and the owner's
To approve with the side panel.

Scope: customers, customer orders, set-aside from the sales side, delivery receipts, customer returns (sales
side), invoices, payments, credits, statements, credit limits and the credit check, the staff side of the
customer portal, prices, and the sales/finance Home and To approve. Warehouse and buying (ADR-142) and
making/quality are not part of this round.

Severity: **blocker** = can do real harm or stops the work; **major** = wrong money or a person cannot finish
without help; **minor** = confusing words or layout.

The fixes are recorded as ADR-140 in `docs/decision-log.md` and the assumptions as A-QA6-SAL-xx in
`docs/PRD.md`. "Status" is filled in as each fix lands (open = found, not fixed yet).

| ID | Severity | Where | Status |
|---|---|---|---|
| S-31 | blocker | To approve, desktop side panel | fixed |
| S-01 | major | Credit check and customer page | fixed |
| S-02 | major (owner decides) | Set aside takes the online shop shelf | fixed (safe default; owner to confirm, A-QA6-SAL-02) |
| S-03 | major | Credits and big payments never reach To approve | fixed |
| S-04 | major | Machine codes and bare numbers in money errors | fixed |
| S-05 | major | A payment bigger than the invoice is refused | fixed |
| S-06 | minor | Part-paid invoice says "not paid yet" | fixed |
| S-07 | minor | Payment page says "draft" after it was saved to the books | fixed |
| S-08 | major | Statement says "They owe us ₱-1,120.00" | fixed (words; using the money is for the accountant, A-QA6-SAL-05) |
| S-09 | minor | Phone bar lights up Home on money pages | fixed |
| S-10 | minor | "Invoice issued in error (full void)" still asks the amount | fixed |
| S-11 | major (accountant) | No way to give money back on a paid invoice | not fixed: accountant decides (A-QA6-SAL-05); the paid invoice and the refusal now say why |
| S-12 | minor | "Other (explain) (explain)" in the return reasons | fixed |
| S-13 | minor | To approve row of a customer return says nothing about what came back | fixed |
| S-14 | minor | Board card of an approved order still shows the credit-check reason | fixed |
| S-15 | minor | Customer page shows "PHP 72.00" next to "₱" everywhere else | fixed |
| S-16 | minor | Finance reads "Questions? Ask finance." on the statements page | fixed |

---

## S-31 To approve acts on the next item, not the one the person tapped (blocker)

Steps (owner, desktop 1440 px, four items waiting: a customer return and three customer orders):
1. Tap **Show here** on the third row (order SO-26-00005). The right panel shows SO-26-00005.
2. Tap **Approve** in the panel, then **Yes, approve**.

What a person sees: SO-26-00005 is approved and leaves the list, and the right panel jumps to the oldest item,
the customer return RT-26-0001, **with "Approve customer return RT-26-0001 from Mara Santos? [Yes, approve]"
already open** and "Approved." under it. A second tap on the same spot (a double tap, or "did it work?")
approves the return, which nobody chose. The panel kept its open question while its item changed under it.
Below 1280 px the row vanishes with its message, so a phone user gets no "done" at all.

Fix: the panel and each decision form start fresh for each item (keyed by the item); a decision is announced
at the top of the list in a place that stays ("Approved: customer order SO-26-00005 …") and the next item is
shown closed, so one tap never decides a second thing. The server action keeps checking the item it was sent.

## S-01 The credit check counts paid orders and does not count unpaid invoices (major)

Steps: Isla Spa's lotion order SO-26-00002 is delivered, invoiced and paid in full. Open the customer page.

What a person sees: "Open orders worth ₱202,560.00" includes the ₱8,880 order that is already paid; the note
says "Unpaid invoices are not counted yet." Orders stay "Billed" forever (nothing moves them to "Closed"), so
every paid order keeps using up the customer's limit and a good payer is stopped more and more. An invoice
that is not paid is counted only through its order, at the order's value, not at what is still to pay.

Fix: what a customer owes us for the credit check = the value not yet billed of their open orders (confirmed
up to sent) **plus** what is still to pay on their invoices in the books (sent, part paid). Paid invoices and
fully billed orders no longer count. The customer page shows the two parts in words. No migration.

## S-02 Set aside takes stock from the online shop shelf (major, owner decides)

Steps: SHOP-01 "Online shop shelf" holds 41 soap bars kept for Shopee and samples (ADR-138). A customer order
for more soap than the finished goods bay holds is set aside.

What a person sees: the set-aside picks boxes from the online shop shelf like any other shelf, so the online
shop runs empty without anyone deciding it (also W-08 in the warehouse round).

Fix (safe default, owner to confirm, A-QA6-SAL-02): the online shop shelf is left out of set aside, of the free
stock a new order sees and of "Make for this order", unless the person ticks "Also use the online shop shelf"
when setting aside.

## S-03 Credits and big payments never reach To approve (major)

Steps: Rosa saves a ₱1,000 credit (money back) and taps **Send for approval**.

What a person sees: the credit says "Next: Ana (owner) approves the credit — they will see it in To approve."
Ana's To approve says "Nothing waits for your decision" and she has no message. The credit waits until
someone opens it by its link. Payments above the one-step amount (₱50,000) have the same gap.

Fix: credits and payments waiting for approval appear in To approve for the person whose step it is (same
rules as their own page: not the person who made or sent it, one person one step), with Approve / Send back
right there.

## S-04 Machine codes and bare numbers in money errors (major)

Steps: Rosa gives a credit of ₱4,000 on an invoice with ₱3,880 still to pay.

What a person sees, under the amount: "OVER_APPLICATION: the invoice has 3880.00 open (after other pending
credits); the credit cannot be larger." and the same sentence again below. On a payment: "INV-2026-000001 has
only 2880.00 open."

Fix: field messages drop the machine code like the main message does (every form); the money messages say
"₱3,880.00 is still to pay on this invoice …" with the peso sign and commas.

## S-05 A payment bigger than the invoice is refused (major)

Steps: Isla Spa owes ₱2,880 and sends ₱4,000. Rosa opens **Record a payment** from the invoice and types 4000.

What a person sees: the form copies 4000 into the invoice's box too, and saving says the invoice has only
2880.00 open. She has to work out 2,880 herself.

Fix: the form copies at most what is still to pay into the invoice's box and says the rest is kept on the
customer's account ("₱1,120.00 will be kept for later").

## S-06 Part-paid invoice says "not paid yet" (minor)

After a ₱5,000 payment on a ₱8,880 invoice: "Given to the customer on 29 Nov 2026 (printed) – not paid yet."

Fix: "– part paid: ₱3,880.00 still to pay."

## S-07 Payment page says "draft" after it was saved to the books (minor)

After saving a payment and saving it to the books in one go, the page still shows "Payment saved as a draft.
Next: send it for approval …" above "Saved to the books. Nothing more to do." A draft page also says "Next"
twice.

Fix: the "saved" note shows only while the payment is still a draft, once.

## S-08 Statement says "They owe us ₱-1,120.00" (major)

After the ₱4,000 payment on ₱2,880: the statement says "They owe us ₱-1,120.00"; the list says "Owes nothing
₱0.00".

Fix: "Paid ahead: we keep ₱1,120.00 for them" on the statement and "Paid ahead ₱1,120.00" in the list. Using
money paid ahead on a later invoice, or paying it back, is for the accountant (A-QA6-SAL-05).

## S-09 Phone bar lights up Home on money pages (minor)

Finance on a phone: on Payments, Record a payment, Statements and Credits the bottom bar marks **Home**.

Fix: "Money in" also covers payments, statements and credits; "Money out" covers bills and expense claims.

## S-10 "Invoice issued in error (full void)" still asks the amount (minor)

Choosing the full void leaves the amount empty and the browser says "Please fill out this field."

Fix: choosing it fills in what is still to pay and says so.

## S-11 No way to give money back on a paid invoice (major, for the accountant)

A customer return of goods that were already paid has no money step: "Give a credit" is not offered on a paid
invoice and the service refuses it. Refunds and credit to use later need the accountant's rules (tax on the
credit, refund or keep). Not built; the paid invoice now says why there is no credit button and who decides
(A-QA6-SAL-05).

## S-12 "Other (explain) (explain)" (minor)

New customer return, "Why did it come back?": the last choice reads "Other (explain) (explain)".

## S-13 Customer return row in To approve says nothing about what came back (minor)

"Return from Isla Spa Supplies RT-26-0001" only. Fix: add "4 pcs Aloe Hand Lotion 250 mL · Damaged in transit".

## S-14 Board card of an approved order keeps the credit-check reason (minor)

SO-26-00005 is approved and Confirmed, but its card still says "No credit limit set and the order is above
₱50,000". Fix: the reason shows only while the order waits for approval.

## S-15 "PHP 72.00" on the customer page (minor)

"What they can order" lists "PHP 72.00"; everything else says "₱72.00".

## S-16 "Questions? Ask finance." to finance (minor)

The empty statements page tells Rosa (finance) to ask finance. Fix: plain words for everyone.

## Screenshots

`docs/qa/round6-shots/sales/` (device scale 2, colours reduced): `s31-to-approve-before/after` (the side panel after
approving the item chosen with Show here), `s01-customer-money-before/after`, `s08-statement-before/after`, and after the
fixes only: `s02-shop-shelf-choice`, `s03-credit-in-to-approve`, `s04-credit-error`, `s05-overpay`, `s09-phone-bar`.
