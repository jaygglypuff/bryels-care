---
key: production.materials_list
title: Get the materials for a batch (Materials list)
version: 5
updated_at: 2026-11-29
sop: Not yet mapped. The QA document controller enters the SOP number in the SOP register (docs/training-plan.md §4)
---

The Materials list shows every ingredient of the batch: how much, which lot to use first and where it is. You bring each item to the mixing area and tap **Taken**.

## Take the materials

1. Open the order and tap **Get materials**.
2. The list is grouped by place in the warehouse (Raw materials, Packaging, and so on). Wrappers, labels and boxes are on the list too ("for wrapping, not weighed"): take them now; they are used at the wrap step. If the wrappers come from two shelves, take both: the wrap step records all of them.
3. Each line shows the name and how much (the same number as on Weigh), the shelf, and the lot's last 4 numbers with how much is in it. Take that lot: it is the one to use first.
4. Tap **Taken** on the line. The line turns green and shows your name.
5. If you brought everything, tap **All taken** at the bottom.
6. Tapped by mistake? Tap **Taken** again to undo it. You can undo until the list is complete.
7. No wrappers on the list? The screen says so (the product has no packaging set up per piece). Take the wrappers or labels you need; at the wrap step you tap the one you took.
8. A batch made without a production order (older batches) uses the same list. Its lots are not set aside, so the list shows only what to take.

Wrappers and boxes are whole pieces: a small batch takes 15 wrappers and 1 box, never part of a box.

After weighing, a weighed ingredient shows **Weighed 452 g** under **Weighed**. There is nothing more to take for it.

## When the list is complete

1. When every line is taken, the screen says **Materials ready**.
2. Tap the green button, for example **Next: Check the area is clean**, to do the Start check.

## Container almost empty

1. Open **More details** on the line and tap **Use a second lot for …**. Take this container and the next lot to use (the line says which one and where).
2. Tap **Taken**. At Weigh you weigh from both lots.

## A line shows a red warning

1. "On QA hold", "Waiting for QA" or "Expired" means the lot cannot be used. The **Taken** button is off.
2. Ask QA to choose another lot. Never take a lot that is on hold.

## Not needed

1. Under **More details**, tap **Not needed** only when the item is already in the mixing room. Say why.
2. "Not needed" does not skip the weighing. You still weigh the ingredient on the Weigh screen.

## Settings your site may use

The administrator sets these under **Set-up → People, rules and settings → Settings** (group Production).

- **Materials list asks to scan each lot**: the button says **Scan**. Scan the label on the container; a wrong lot is refused. (This replaces the older "Get materials by scanning" screen. Old links to it open the batch record.)
- **Materials list moves stock to the production area**: each tick also moves the lot in the stock records. Only the storekeeper can tick then.
