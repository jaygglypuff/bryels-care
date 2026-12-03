import { plural } from "@/lib/plural";
import { html } from "../html";
import { DELIVERY_RECEIPT_DATASETS, deliveryReceiptDataSchema } from "./delivery-receipt-v1";
import { deliveryReceiptRendererV2 } from "./delivery-receipt-v2";
import { assertFulfilmentSafe } from "./fulfilment-shared";
import { type FrameInput, bottomLeftOf, companyOf, definitionAt, facts, frameBody, frameCss, notes, parties, recordedLine, recordedMarking, sizeOf, signatures, table } from "./frame";
import type { FrozenDataset, Renderer } from "./types";

const COPY: Record<string, "customer" | "driver" | "file"> = { customer: "customer", driver: "driver", file: "file" };

/**
 * Delivery receipt v3 (ADR-147): the delivery_receipt/v1 dataset in the shared print frame, one page per copy
 * (customer, driver, file) with the copy word under the title, the product name first, a total row, and "Released by /
 * Delivered by / Received by" with name, signature and date lines. An acknowledgment recorded on the phone fills the
 * receiver's name and time and shows the captured image; the state word (ACKNOWLEDGED …) is on the marking line, never
 * across the receipt. No prices and no box or lot barcodes (A-RPT-15).
 */
export const deliveryReceiptRendererV3: Renderer = {
  id: "delivery_receipt",
  version: 3,
  frame: true,
  kinds: ["delivery_receipt"],
  datasets: DELIVERY_RECEIPT_DATASETS,
  title: "Delivery receipt (print frame, one page per copy)",
  defaultDefinition: (kind, dataset) => definitionAt(deliveryReceiptRendererV2.defaultDefinition(kind, dataset), 3),
  validateData(dataset, data) {
    if (!(DELIVERY_RECEIPT_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Delivery receipt renderer v3 does not support dataset ${dataset}.`);
    deliveryReceiptDataSchema.parse(data);
    assertFulfilmentSafe(data);
  },
  render(def, input: FrozenDataset) {
    const d = deliveryReceiptDataSchema.parse(input.data);
    const m = input.meta;
    const r = d.dr;
    const a = d.acknowledgment;
    const company = { ...companyOf(m), address: companyOf(m).address ?? d.company.shipFrom };
    const frameFor = (copy: string): FrameInput => {
      const marking = recordedMarking(m, def, { copy: COPY[copy.toLowerCase()] ?? null, draft: !r.drNumber });
      return {
        title: def.header?.title ?? "Delivery receipt",
        number: r.drNumber ?? "Draft",
        idRows: [
          ["Dispatched", r.dispatchedText],
          ["Customer order", r.orderNumber],
          ["Document", m.documentNumber],
        ],
        company,
        showLogo: def.header?.show_logo !== false,
        marking: { watermark: marking.watermark, copyLine: [COPY[copy.toLowerCase()] ? null : `${copy.toUpperCase()} COPY`, marking.copyLine].filter(Boolean).join(" · ") || null },
        qrPayload: def.footer?.show_qr === false ? null : `BC:DOC:${m.documentNumber}`,
        bottomLeft: bottomLeftOf(m, false),
        footLines: [recordedLine(m), m.reprintNo > 0 ? `Reprint ${m.reprintNo} of ${m.reprintOfNumber ?? m.documentNumber}` : null, def.footer?.uncontrolled_copy_text ?? null],
        size: sizeOf(m, def),
        orientation: def.page.orientation,
        testId: "dr-copy",
      };
    };
    const content = html`${parties([
      { label: "Deliver to", name: d.customer.name, lines: [d.customer.shipTo, d.customer.contact ? `Contact: ${d.customer.contact}` : null, `Customer code ${d.customer.code}`] },
      { label: "Transport", lines: [r.carrier ? `Carrier: ${r.carrier}` : null, r.driverName ? `Driver: ${r.driverName}` : null, r.vehiclePlate ? `Plate: ${r.vehiclePlate}` : null, r.trackingNumber ? `Tracking: ${r.trackingNumber}` : null] },
    ])}
${facts([
  ["Shipment", r.shipmentNumber],
  ["Customer order", r.orderNumber],
  ["Your PO", r.customerPo],
  ["Packages · weight", [r.packagesText, r.grossWeightText].filter(Boolean).join(" · ") || null],
])}
${d.overShipmentText ? notes([`More than ordered, approved: ${d.overShipmentText}`]) : ""}
${table(
  [{ head: "Product" }, { head: "Lot" }, { head: "Expiry" }, { head: "Boxes" }, { head: "Shipped", num: true }, { head: "Ordered", num: true }, { head: "Still to come", num: true }],
  [
    ...d.lines.map((l) => [html`<strong data-testid="dr-product">${l.productName}</strong><br /><span class="muted">${l.sku}</span>`, l.lotNumber, l.expiresText ?? "—", l.boxesText, html`${l.shippedText}${l.overShipment ? html`<br /><span class="muted">more than ordered</span>` : ""}`, l.orderedText, l.remainingText]),
    ["Total", "", "", plural(d.totals.boxes, "box"), d.totals.unitsText, "", ""],
  ],
  { testId: "dr-lines", subRows: new Set([d.lines.length]) },
)}
${notes([d.remarks ? `Remarks: ${d.remarks}` : null, d.statutoryText])}
${a
  ? html`<div class="pf-notes" data-testid="received-by"><p><strong>Received by ${a.receivedByName}</strong>${a.receivedByPosition ? ` · ${a.receivedByPosition}` : ""} · ${a.receivedAtText} · ${a.kindText}</p>${a.remarks ? html`<p>Remarks: ${a.remarks}</p>` : ""}${a.imageDataUri ? html`<img class="dr-ack" alt="Acknowledgment image" src="${a.imageDataUri}" />` : ""}${a.imageNote ? html`<p class="muted">${a.imageNote}</p>` : ""}<p class="muted">Acknowledgment captured as evidence of receipt; it is not an electronic signature.</p></div>`
  : ""}
${signatures([{ role: "Released by (warehouse)" }, { role: "Delivered by (driver)", name: r.driverName }, { role: "Received in good order by", name: a?.receivedByName ?? null, date: a?.receivedAtText ?? null }])}
<p class="muted">Write short, damaged or refused boxes in the remarks before signing.</p>`;
    const pages = d.copies.map((c, i) => html`${i > 0 ? html`<div class="pf-breaks"></div>` : ""}${frameBody(frameFor(c), content)}`);
    const first = frameFor(d.copies[0]);
    const extra = `\n.dr-ack { width: 60mm; max-height: 40mm; object-fit: contain; border: 0.25mm solid #111; display: block; margin: 1mm 0; }
.pf-sheet + .pf-breaks { height: 0; }
@media screen { .pf-breaks { height: 12mm; } }`;
    return { css: frameCss({ ...first, marking: { watermark: first.marking.watermark, copyLine: null } }, extra), body: html`<div data-testid="document">${pages}</div>`, pageCount: d.copies.length };
  },
};
