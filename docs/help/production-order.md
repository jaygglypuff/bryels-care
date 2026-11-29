---
key: production.production_order
title: Make a product with a production order
version: 7
updated_at: 2026-11-29
sop: Not yet mapped. The QA document controller enters the SOP number in the SOP register (docs/training-plan.md §4)
---

A production order says what to make, how many and by when. You follow it on one page. Its status is always one of: **To approve**, **Approved**, **In progress**, **Quality check**, **Done**. An order can also end as **Failed** or **Cancelled**.

## What the statuses mean

- **To approve**: written down and waiting in **To approve** for the site manager or the owner.
- **Approved**: the materials are set aside. Under it you may see **Getting materials** or **Materials ready**.
- **In progress**: someone is making it. Under it you see the step, for example **Weigh**, **Mix and pour**, or **Curing until Fri 28 Nov**.
- **Quality check**: made and in the hold area. QA checks it. **On hold** means QA said "not yet".
- **Done**: QA passed it. It is ready to sell.
- **Failed**: QA failed every batch. **Cancelled**: stopped before it was made.
- **Ended with 1 of 2 batches made**: the order ended early with what was made (see below).

## Find your work

1. Operators: tap **Batches** in the bottom bar. Owners and planners: open **Make → Production orders**.
2. Each card shows the product, how many pieces (for example "247 bars · 2 batches"), the status and one big button.
3. A red **Late** tag means the needed-by date has passed and the order is not done.
4. Owners and planners can press **Board** to see the orders in five columns, one per status.
5. **Who makes it:** on an order, the planner or site manager chooses a person under **Who makes it**, or leaves **Anyone at the site**. The person gets a notification.
6. **My work** shows your own orders first, then the ones nobody has taken. Press **Everyone's** to see the rest. Your **Home** shows **Your next task** with one big button.

## Create the order

1. Press **New production order**.
2. Choose **What to make**. Type **How many bars?** (or pieces).
3. The screen says how many one batch makes and the largest batch the mixer takes. Then it offers:
   - **Split into 2 batches** (the usual), for example "2 batches of 1,000 bars".
   - **Make it one batch**. Only if it fits in the largest batch. If not, the button is grey and says why.
   - When the order fits in one batch, you see only **Make it one batch** (no second choice that says the same).
   - **Choose sizes**, for example 1,500 and 500. Each one must fit in the largest batch, and together they must make the number you typed.
4. You never type the ingredient amounts. They are worked out from the size of each batch.
5. Choose **Needed by** if the products are needed by a date, and the **Start date**.
6. Only if you need them, open **More details**: batch size in kg, number of batches (these replace the choice above), finish date, production line, notes.
7. Press **Create order**. It now waits in **To approve**.

## Make for a customer order

1. Open the customer order (**Sales**). If a line is short, the card **Not enough stock: it needs making** shows how many pieces are missing.
2. Press **Make for this order**. The product, the missing pieces and the delivery date are filled in for you.
3. Check the numbers and press **Create order**. The production order is linked to the customer order.
4. People who can only look at customer orders do not see this button.

## Approve

1. A manager opens the order and presses **Approve**.
2. Approving sets the materials aside and creates the batch. You do not create batches yourself. The recipe in use on that day is kept for this order: a later recipe change does not change it.
3. If materials are missing, nothing changes and the message says which material and how much is missing. Receive the stock, then press **Approve** again.
4. The person who created the order cannot approve it. Another person who can approve must do it.
5. A product can be made only when both its recipe and its steps are approved. Until then it is not in the **What to make** list: it is under **Not ready to make yet**, with who approves it next (for example "This product's steps are waiting for approval by Nina (QA) — it can be made after that.").

## Make it: always press the big button

1. The big button on the order always shows the next step: **Get materials**, **Start**, **Weigh**, the name of the next step, **Curing finished**, **Finish** or **Check quality**.
2. While a batch cures, there is no button. The order says until which day it cures.
3. If you may not do the next step, the order tells you who can.
4. An order with more than one batch shows one row per batch, each with its own button.

## Wrappers and boxes are whole pieces

A smaller batch than the recipe takes whole wrappers and boxes: 15 bars take 15 wrappers and 1 box, never 0.625 box. The number is rounded up.

## End the order with what was made

Sometimes the other batches of an order will not be made, for example the customer took fewer, or a material ran out.

1. The site manager or the owner opens the order, then **End the order with what was made**.
2. Write why, for example "Customer took fewer bars", and press **End the order now**, then **Yes, continue**.
3. The batches that were not started will not be made. The materials set aside for them are free again.
4. The order shows **Ended with 1 of 2 batches made**, with the reason, who and when. The batch that was made goes on to the QA check as usual.
5. A batch that is being made must be finished first. An order with nothing made is cancelled instead (**Cancel this order**).

## Daily log: what happened today

1. Open the order. On the **Today** tab fill in **What happened?**, **Good pieces made** and the **Rejects** by type.
2. Press **Save to daily log**. You can add more entries during the day.
3. Made a mistake? Open the **Daily log** tab, press **Correct this entry**, fix the numbers and say why. The old entry stays visible and no longer counts.
4. The reject types come from the setting **Reject types for the daily log**. The owner can change the list.
5. **Make → Today** shows everything written today for all orders of your site.

## Rejects summary

1. Open **Make → Rejects** to see good pieces and rejects per product and day, and the reject rate by type.
2. The **Daily log** and **Batches** tabs of an order show the same numbers for that order.

## Planning tools

The production plan is a tab of **Make** (**Production plan**); the list of all batch records is under **Make → Batch records**. You do not need them for daily work.

## Older batches and paper copies

1. Old links to the work order screens and the batch board open the production orders. Old links to "Stage materials" open the batch record.
2. Paper backup: the paper weighing sheet and the batch traveler print from the batch record (under **⋯ More**).
3. To stop an order before it is made, open it and press **Cancel order**. Say why. Materials set aside for it become free again.
