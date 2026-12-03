import { html, type SafeHtml } from "../html";
import { assertNoLotPayload, type BatchIdentity } from "./batch-sheet-shared";
import { DISPENSING_SHEET_DATASETS, dispensingSheetDataSchema, dispensingSheetRendererV1 } from "./dispensing-sheet-v1";
import { definitionAt, facts, gmpRules, notes, recordedFrame, sectionTitle, signatures, table } from "./frame";
import { TRAVELER_DATASETS, travelerDataSchema, travelerRendererV1 } from "./traveler-v1";
import type { FrozenDataset, Renderer } from "./types";

/**
 * Dispensing (weighing) sheet v2 and batch traveler v2 (ADR-147): the batch sheets in the shared print frame as GMP
 * records: QA's form control on every page, the batch, product and lot in the running header, the "How to fill in
 * this record" box, ruled write-in columns and signature blocks. Lot barcodes are still never printed (US-3-08 AC1).
 */

function batchFacts(b: BatchIdentity): SafeHtml {
  return facts([
    ["Product", `${b.productName} (${b.productSku})`],
    ["Batch size", b.sizeText],
    ["Planned start", b.plannedStart],
    ["Production order", b.workOrderNumber],
    ["Recipe", b.formulaLabel],
    ["Steps", b.routingLabel],
    ["Line and site", [b.lineText, b.siteText].filter(Boolean).join(" · ")],
    ["Batch state", b.batchStatus],
  ]);
}

const running = (b: BatchIdentity, title: string) => `${title} · ${b.productName} · Batch ${b.batchNumber}`;

export const dispensingSheetRendererV2: Renderer = {
  id: "dispensing_sheet",
  version: 2,
  frame: true,
  kinds: ["dispensing_sheet"],
  datasets: DISPENSING_SHEET_DATASETS,
  title: "Dispensing (weighing) sheet (print frame, GMP)",
  defaultDefinition: (kind, dataset) => definitionAt(dispensingSheetRendererV1.defaultDefinition(kind, dataset), 2),
  validateData(dataset, data) {
    if (!(DISPENSING_SHEET_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Dispensing sheet renderer v2 does not support dataset ${dataset}.`);
    dispensingSheetDataSchema.parse(data);
    assertNoLotPayload(data);
  },
  render(def, input: FrozenDataset) {
    const d = dispensingSheetDataSchema.parse(input.data);
    const on = new Set(def.sections.filter((s) => s.enabled).map((s) => s.id));
    const hand = def.sections.find((s) => s.id === "ingredients")?.handwritten_lines !== false;
    const content = html`${on.has("identity") ? batchFacts(d.batch) : ""}
${gmpRules()}
${on.has("ingredients")
  ? html`${sectionTitle("Ingredients to weigh")}${table(
      [
        { head: "#", width: "7mm" },
        { head: "Ingredient" },
        { head: "Phase" },
        { head: "Target", num: true },
        { head: "Allowed range", num: true },
        { head: "Lot to use · where · expiry" },
        ...(hand ? [{ head: "Lot used", width: "24mm" }, { head: "Actual", width: "20mm" }, { head: "Scale", width: "14mm" }, { head: "Weighed by", width: "22mm" }, { head: "Checked by", width: "22mm" }] : []),
      ],
      [
        ...d.lines.map((l) => [
          l.lineNo,
          html`<strong>${l.materialName}</strong><br /><span class="muted">${l.materialCode}${l.inciName ? html` · ${l.inciName}` : ""}</span>`,
          l.phase ?? "—",
          l.targetText,
          html`${l.rangeText}<br /><span class="muted">± ${l.toleranceText}</span>`,
          l.expectedLots.length ? html`${l.expectedLots.map((x) => html`<div>${x.lotNumber} · ${x.where} · ${x.qtyText} · expires ${x.expiresText}${x.kind === "reserved" ? " (set aside, not at the weighing area)" : ""}</div>`)}` : "No lot at the weighing area or set aside",
          ...(hand ? ["", "", "", "", l.requiresChecker ? html`<span class="muted">needed</span>` : ""] : []),
        ]),
        ["", html`<strong>Total (theoretical)</strong>`, "", d.totalText, "", "", ...(hand ? ["", "", "", "", ""] : [])],
      ],
      { ruled: hand, testId: "ingredients", subRows: new Set([d.lines.length]) },
    )}`
  : ""}
${on.has("scales")
  ? html`${sectionTitle("Scales")}${d.scales.length ? table([{ head: "Scale" }, { head: "Name" }, { head: "State when printed" }], d.scales.map((s) => [s.code, s.name, s.statusText])) : notes(["No scale is registered at this site."])}`
  : ""}
${on.has("notes") ? notes(d.notes) : ""}
${on.has("signatures") ? signatures([{ role: "Weighed by (operator)" }, { role: "Checked by (second person)" }, { role: "Reviewed by (QA)" }]) : ""}`;
    return {
      ...recordedFrame(def, input.meta, { title: "Dispensing sheet", number: d.batch.batchNumber, idRows: [["Product", d.batch.productName]], gmp: true, orientation: def.page.orientation, runningRight: running(d.batch, "Dispensing sheet") }, content),
      pageCount: null,
    };
  },
};

export const travelerRendererV2: Renderer = {
  id: "traveler",
  version: 2,
  frame: true,
  kinds: ["traveler"],
  datasets: TRAVELER_DATASETS,
  title: "Batch traveler (print frame, GMP)",
  defaultDefinition: (kind, dataset) => definitionAt(travelerRendererV1.defaultDefinition(kind, dataset), 2),
  validateData(dataset, data) {
    if (!(TRAVELER_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Traveler renderer v2 does not support dataset ${dataset}.`);
    travelerDataSchema.parse(data);
    assertNoLotPayload(data);
  },
  render(def, input: FrozenDataset) {
    const d = travelerDataSchema.parse(input.data);
    const on = new Set(def.sections.filter((s) => s.enabled).map((s) => s.id));
    const hand = def.sections.find((s) => s.id === "steps")?.handwritten_lines !== false;
    const content = html`${on.has("identity") ? batchFacts(d.batch) : ""}
${notes([d.stagingText ? `Materials are at: ${d.stagingText}` : null])}
${gmpRules()}
${on.has("steps")
  ? html`${sectionTitle("Steps")}${table(
      [{ head: "Step", width: "10mm" }, { head: "What to do" }, { head: "Area" }, { head: "Settings" }, { head: "Recorded" }, ...(hand ? [{ head: "Done by", width: "22mm" }, { head: "Checked by", width: "22mm" }, { head: "Time", width: "16mm" }] : [])],
      d.steps.map((s) => [s.stepNo, html`<strong>${s.name}</strong><br /><span class="muted">${s.kindWord}</span>`, s.area ?? "—", s.parametersText ?? "—", s.doneText ?? "—", ...(hand ? ["", s.requiresChecker ? html`<span class="muted">needed</span>` : "", ""] : [])]),
      { ruled: hand, testId: "steps" },
    )}`
  : ""}
${on.has("materials")
  ? html`${sectionTitle("Materials")}${table(
      [{ head: "Ingredient" }, { head: "Target", num: true }, { head: "At the weighing area", num: true }, { head: "Lots" }],
      d.materials.map((x) => [html`<strong>${x.materialName}</strong><br /><span class="muted">${x.materialCode}</span>`, x.targetText, x.stagedText, x.lotsText]),
      { testId: "materials" },
    )}`
  : ""}
${on.has("signatures") ? signatures([{ role: "Production supervisor" }, { role: "QA" }]) : ""}`;
    return {
      ...recordedFrame(def, input.meta, { title: "Batch traveler", number: d.batch.batchNumber, idRows: [["Product", d.batch.productName]], gmp: true, runningRight: running(d.batch, "Batch traveler") }, content),
      pageCount: null,
    };
  },
};
