---
key: inventory.receive
title: Receive a delivery
version: 8
updated_at: 2026-11-28
sop: SOP to be mapped by the warehouse lead (US-9-08)
---

Use this screen when a supplier delivery arrives. New lots wait for the QA check before anyone uses them.

## Which delivery is it?

1. If the supplier sent goods for a purchase order, tap that order (supplier name and PO number).
2. If nobody made a purchase order (an urgent buy), tap **No purchase order (urgent buy)**. Purchasing makes the PO later from the receipt.

## Delivery

1. Type the **Number on the supplier's paper** (delivery receipt or invoice) exactly as printed.
2. No purchase order? Type or pick the **Supplier** and choose **Why no purchase order?**.

## Each item

1. Type **How much came?** and check the unit next to it. It starts at the unit the item is usually bought in (for example **kg** for oils). For an order it is filled in with what is still to come: change it if less came.
2. If the amount looks strange (for example 50 g of an oil that comes in 25 kg sacks), the page asks before saving: tap **Yes** if it is right, or **Change to 50 kg**. Then tap the save button again.
3. Copy the **Supplier's code on the sack** and the **Expiry date** from the label on the sack, drum or box. Do not guess dates. Wrappers, bottles, caps and boxes often have no expiry date: leave it empty (unless your company asks for it).
4. If the item has storage rules, tick **I checked the storage**.
5. An ordered item did not come? Tick **Not in this delivery**.
6. One ordered item came as two supplier lots (for example 120 kg + 80 kg of palm oil with two lot numbers)? Tap **Another lot of this item** on that item. A second card opens for the same order line: type its amount, lot number and expiry. Each lot gets its own label. Do not use **Add an item not on the order** for this.
7. Check the **Brand** printed on the containers. The form suggests the usual brand; change it if a different brand arrived.

## More details (only when needed)

- **Made on**, **Retest date** and **Containers** (one label per container).
- **Put it in**: the place is chosen for you. New lots go to the QA area; the line under each item says which section they are stored in after the QA check (for example Raw materials or Packaging).
- **Problem with the delivery?**: less than ordered, more than ordered, damaged, wrong item or papers missing. More than ordered and wrong items are kept as not finished; purchasing approves them first. Less than ordered, damaged or a wrong item on an order: purchasing decides what happens on **Delivery problems**; QA checks the lot after that decision.

## Save and print labels

1. Press **Save and print labels** once. The receipt gets a GR number and each item becomes a lot waiting for QA.
2. The labels page opens and the print window opens by itself. The page shows each label exactly as it prints (for example "Coconut Oil · 4 labels, all like this"). One label for each sack or container (1 when you did not type containers).
3. In the print window pick the label printer and **Actual size**. Print. Then tap **Yes, they printed** and stick one label on every sack or carton. Leave the goods in the **QA waiting area**. Packaging labels say **PACKAGING**.
4. Labels came out wrong? Tap **No, print again**. Items that already had labels are named and not printed again; for a lost label open the lot and print it again with a reason.
5. If label printing is not set up yet, the page says so: ask the administrator (**Set-up › People, rules and settings › Labels and printouts**). See [Labels](labels.md).
6. When QA releases a lot, you get a message such as "Coconut Oil lot L-2610-00024 is ready — put it on A-01", and the lot appears in **Put away**.
- Urgent buy with no purchase order: purchasing opens the receipt and taps **Create PO from this receipt**. Nothing is received twice.
