---
key: inventory.count
title: Count stock
version: 4
updated_at: 2026-11-28
sop: SOP to be mapped by the warehouse lead (US-9-08)
---

Counting checks that the stock in the system matches what is on the shelf. While a count runs, nobody can move stock on its shelves.

## Start the count

1. The manager opens the count and taps **Start count**.
2. The page asks: "Start count? Nobody can move stock on these shelves until you finish." Tap **Yes, start the count**.

## Count shelf by shelf

1. Each shelf has its own box, for example **Shelf B-01: scan each sack and type how much**.
2. Scan the label of each sack, or type the lot number from the label (small letters and no dashes are fine).
3. Type how much is there and check the unit (**kg** or **g**, **L** or **mL**, **pcs**). You can also type "20 kg". The line under the box shows what will be saved.
4. If you count without seeing the expected amount, count what is there, not what you think should be there.
5. Found something without a label? Choose **No label (I found it here)** and say what it is. Do not invent a lot number.
6. The bar at the top shows how much is counted.

## Finish

1. When every shelf is done, scroll to the bottom and tap **Finish count**.
2. A sack that is not there: type 0 for it.

## Count again

- A line with a large difference must be counted again by a different person. Count it from the start and tap **Save the new count**. The page names who may do it (not the person who counted it first).

## Differences

- A site manager checks the **Differences** and gives a reason for each one.
- Large differences need a second OK (for example the owner). Only the person the approval rule names sees **Give second OK**; everyone else reads who gives it. Nobody approves a count they counted. The limits (how big a difference needs a second OK) are set by the owner in the approval rules.
- After approval the manager taps **Save to stock**. The shelves open again.
