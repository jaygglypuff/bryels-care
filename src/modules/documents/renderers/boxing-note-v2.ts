import { html } from "../html";
import { BOXING_NOTE_DATASETS, boxingNoteDataSchema, boxingNoteRendererV1, type BoxingNoteData } from "./boxing-note-v1";
import { assertFulfilmentSafe } from "./fulfilment-shared";
import { definitionAt, facts, notes, recordedFrame, sectionTitle, signatures, table } from "./frame";
import type { FrozenDataset, Renderer } from "./types";

const TITLE: Record<BoxingNoteData["variant"], string> = { batch: "Boxing note", order: "Packing list", repack: "Packing list (repack)" };

/**
 * Boxing note / packing list v2 (ADR-147): the boxing_note/v1 dataset in the shared print frame, with the QA form
 * control on every page (it is a production record), boxes and totals tables, and "Packed by / Checked by" with the
 * names recorded. No prices and no box or lot barcodes (A-RPT-15).
 */
export const boxingNoteRendererV2: Renderer = {
  id: "boxing_note",
  version: 2,
  frame: true,
  kinds: ["boxing_note"],
  datasets: BOXING_NOTE_DATASETS,
  title: "Boxing note / packing list (print frame)",
  defaultDefinition: (kind, dataset) => definitionAt(boxingNoteRendererV1.defaultDefinition(kind, dataset), 2),
  validateData(dataset, data) {
    if (!(BOXING_NOTE_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Boxing note renderer v2 does not support dataset ${dataset}.`);
    boxingNoteDataSchema.parse(data);
    assertFulfilmentSafe(data);
  },
  render(def, input: FrozenDataset) {
    const d = boxingNoteDataSchema.parse(input.data);
    const on = new Set(def.sections.filter((s) => s.enabled).map((s) => s.id));
    const p = d.pack;
    const content = html`${on.has("identity")
      ? facts([
          [d.variant === "order" ? "Order and shipment" : d.variant === "batch" ? "Batch" : "Source", p.sourceText],
          ["Customer", p.customerText],
          ["Product", p.productText],
          ["Lots", p.lotText],
          ["Packed", `${p.packedOn} · ${p.packedBy}`],
          ["Checked", p.checkedBy ? `${p.checkedAt ?? ""} · ${p.checkedBy}` : "Not checked yet"],
          ["Boxes", `${p.configText}${p.defaultConfigUsed ? " (usual box)" : ""}`],
          ["Status", p.statusText],
        ])
      : ""}
${notes([d.replaces ? `Replaces ${d.replaces} (made again after a repack; the earlier one is superseded).` : null, p.shippingMarks ? `Shipping marks: ${p.shippingMarks}` : null])}
${on.has("boxes")
  ? html`${sectionTitle("Boxes")}${table(
      [{ head: "#", width: "8mm" }, { head: "Box" }, { head: "Product code" }, { head: "Lot" }, { head: "Expiry" }, { head: "Quantity", num: true }, { head: "Status" }, { head: "Shelf" }, ...(on.has("lineage") ? [{ head: "Came from" }] : [])],
      d.boxes.map((b) => [b.boxNo, html`<strong>${b.boxNumber}</strong>${b.kind !== "box" ? html`<br /><span class="muted">${b.kind}</span>` : ""}`, b.sku, b.lotNumber, b.expiresText, html`${b.qtyText}${b.partial ? html`<br /><span class="muted">part box</span>` : ""}`, b.statusText, b.locationText ?? "—", ...(on.has("lineage") ? [b.lineageText ?? "—"] : [])]),
      { testId: "boxes" },
    )}`
  : ""}
${on.has("totals")
  ? html`${sectionTitle("Totals")}${table(
      [{ head: "Product code" }, { head: "Lot" }, { head: "Boxes", num: true }, { head: "Units", num: true }],
      [...d.totals.bySkuLot.map((r) => [r.sku, r.lotNumber, r.boxes, r.unitsText]), ["Total", "", d.totals.boxes, d.totals.unitsText]],
      { testId: "totals", subRows: new Set([d.totals.bySkuLot.length]) },
    )}${notes([d.totals.expectedText ? `Expected from the lot: ${d.totals.expectedText} · difference: ${d.totals.differenceText ?? "0"}` : null, `Units per box: ${p.unitsPerBox}`])}`
  : ""}
${on.has("lineage") && d.lineage.length
  ? html`${sectionTitle("Repack: where each box came from")}${table(
      [{ head: "From box" }, { head: "To box" }, { head: "Lot" }, { head: "Quantity", num: true }, { head: "When" }],
      d.lineage.map((l) => [l.fromBox, l.toBox, l.lotNumber, l.qtyText, l.atText]),
      { testId: "lineage" },
    )}`
  : ""}
${on.has("signatures") ? signatures([{ role: "Packed by", name: p.packedBy, date: p.packedOn }, { role: "Checked by", name: p.checkedBy, date: p.checkedAt }]) : ""}`;
    return { ...recordedFrame(def, input.meta, { title: TITLE[d.variant], number: p.packNumber, idRows: [["Packed", p.packedOn]], gmp: true }, content), pageCount: null };
  },
};
