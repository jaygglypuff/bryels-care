import { html } from "../html";
import { assertFulfilmentSafe } from "./fulfilment-shared";
import { definitionAt, facts, notes, recordedFrame, sectionTitle, signatures, table } from "./frame";
import { PICK_LIST_DATASETS, pickListDataSchema, pickListRendererV1 } from "./pick-list-v1";
import type { FrozenDataset, Renderer } from "./types";

/**
 * Pick list v2 (ADR-147): the pick_list/v1 dataset in the shared print frame. One section per shelf, the product name
 * first, the use-first order, blank ruled boxes for what was picked and why short, "Picked by / Checked by". Never
 * prices and never box or lot barcodes (A-RPT-15): the picker scans the physical label.
 */
export const pickListRendererV2: Renderer = {
  id: "pick_list",
  version: 2,
  frame: true,
  kinds: ["pick_list"],
  datasets: PICK_LIST_DATASETS,
  title: "Pick list (print frame)",
  defaultDefinition: (kind, dataset) => definitionAt(pickListRendererV1.defaultDefinition(kind, dataset), 2),
  validateData(dataset, data) {
    if (!(PICK_LIST_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Pick list renderer v2 does not support dataset ${dataset}.`);
    pickListDataSchema.parse(data);
    assertFulfilmentSafe(data);
  },
  render(def, input: FrozenDataset) {
    const d = pickListDataSchema.parse(input.data);
    const p = d.pick;
    const on = new Set(def.sections.filter((s) => s.enabled).map((s) => s.id));
    const handwritten = def.sections.find((s) => s.id === "rows")?.handwritten_lines !== false;
    const content = html`${on.has("identity")
      ? facts([
          ["Customer order", p.orderNumber],
          ["Shipment", p.shipmentNumber],
          ["Customer", p.customerText],
          ["Deliver by", p.requestedDeliveryText],
          ["Picker", p.pickerText],
          ["Made", p.createdText],
          ["Rule", p.ruleText],
        ])
      : ""}
${on.has("rows")
  ? html`${d.groups.map(
      (g) => html`${sectionTitle(`Shelf ${g.locationCode} · ${g.locationName}`)}${table(
        [{ head: "Product" }, { head: "Lot" }, { head: "Expiry" }, { head: "Use order", num: true }, { head: "Box" }, { head: "To pick", num: true }, { head: "Picked", num: true, width: "20mm" }, ...(handwritten ? [{ head: "Why short", width: "28mm" }] : [])],
        g.rows.map((r) => [
          html`<strong>${r.productName}</strong><br /><span class="muted">${r.sku}</span>`,
          html`${r.lotNumber}${r.blocked ? html`<br /><strong>${r.statusText}</strong>` : ""}`,
          r.expiresText,
          r.fefoRank,
          r.boxText,
          r.qtyText,
          r.pickedText ?? "",
          ...(handwritten ? [""] : []),
        ]),
        { ruled: handwritten, testId: "rows" },
      )}`,
    )}${notes([`Lines: ${d.totals.linesText} · to pick: ${d.totals.unitsText}`])}`
  : ""}
${notes(d.notes)}
${on.has("signatures") ? signatures([{ role: "Picked by" }, { role: "Checked by" }]) : ""}`;
    return { ...recordedFrame(def, input.meta, { title: "Pick list", number: p.pickNumber, idRows: [["Order", p.orderNumber]] }, content), pageCount: null };
  },
};
