import { fmtMoney } from "@/lib/qty";
import { html } from "../html";
import { definitionAt, notes, parties, recordedFrame, signatures, table, totals } from "./frame";
import { PURCHASE_ORDER_DATASETS, purchaseOrderDataSchema, purchaseOrderRendererV1 } from "./purchase-order-v1";
import type { FrozenDataset, Renderer } from "./types";

/** A frozen amount ("5000.00") in the one money format ("₱5,000.00"); text that is not a plain number stays as is. */
export function moneyText(v: string, currency: string): string {
  return /^-?\d+(\.\d+)?$/.test(v.trim()) ? fmtMoney(v.trim(), { currency }) : v;
}

/**
 * Purchase order v2 (ADR-147): the purchase_order/v1 dataset in the shared print frame, marked SUPPLIER COPY. Amounts
 * in the one money format (v1 printed "5000.00"), a totals block, and "Prepared by / Approved by / Supplier conforme"
 * with role titles only (never personal names, docs/permissions-matrix.md §7).
 */
export const purchaseOrderRendererV2: Renderer = {
  id: "purchase_order",
  version: 2,
  frame: true,
  kinds: ["purchase_order"],
  datasets: PURCHASE_ORDER_DATASETS,
  title: "Purchase order (print frame, supplier copy)",
  defaultDefinition: (kind, dataset) => definitionAt(purchaseOrderRendererV1.defaultDefinition(kind, dataset), 2),
  validateData(dataset, data) {
    if (!(PURCHASE_ORDER_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Purchase order renderer v2 does not support dataset ${dataset}.`);
    purchaseOrderDataSchema.parse(data);
  },
  render(def, input: FrozenDataset) {
    const d = purchaseOrderDataSchema.parse(input.data);
    const cur = d.po.currency;
    const content = html`${d.po.urgentText ? html`<p class="pf-mark">Urgent: ${d.po.urgentText}</p>` : ""}
${parties([
  { label: "Supplier", name: d.supplier.name, lines: [d.supplier.address, d.supplier.contact ? `Attention: ${d.supplier.contact}` : null, [d.supplier.email, d.supplier.phone].filter(Boolean).join(" · ") || null, `Supplier code ${d.supplier.code}`] },
  { label: "Deliver to", name: d.shipTo.siteName, lines: [d.shipTo.warehouse, d.po.expectedDateText ? `Expected ${d.po.expectedDateText}` : null] },
  { label: "Terms", lines: [d.po.paymentTermsText ? `Payment ${d.po.paymentTermsText}` : null, `Currency ${cur}`, d.po.supplierReference ? `Your reference ${d.po.supplierReference}` : null, d.po.promisedDateText ? `You promised ${d.po.promisedDateText}` : null] },
])}
${table(
  [{ head: "#", width: "7mm" }, { head: "Material" }, { head: "Your part no." }, { head: "Quantity", num: true }, { head: "Unit price", num: true }, { head: "Amount", num: true }, { head: "Needed by" }],
  d.lines.map((l) => [l.lineNo, html`<strong>${l.materialName}</strong><br /><span class="muted">${l.materialCode}</span>`, l.supplierPartNumber ?? "—", l.qtyText, moneyText(l.unitPriceText, cur), moneyText(l.amountText, cur), l.expectedText ?? "—"]),
  { testId: "po-lines" },
)}
${totals([
  { label: "Subtotal", value: moneyText(d.totals.subtotalText, cur) },
  { label: "Tax (as quoted)", value: moneyText(d.totals.taxText, cur) },
  { label: `Total (${cur})`, value: moneyText(d.totals.totalText, cur), grand: true },
])}
${notes([d.notes ? `Notes: ${d.notes}` : null, d.termsText])}
${signatures([{ role: `Prepared by (${d.preparedByTitle})` }, ...d.approvals.map((a) => ({ role: `Approved by (${a.title})`, date: a.whenText })), { role: "Supplier conforme" }])}`;
    return {
      ...recordedFrame(def, input.meta, { title: "Purchase order", number: d.po.poNumber, idRows: [["Date", d.po.orderDateText], ["Revision note", d.po.revisionText]], copy: "supplier", notices: ["Tax amounts are as quoted by the supplier; tax rules are set by the company's accountant."] }, content),
      pageCount: null,
    };
  },
};
