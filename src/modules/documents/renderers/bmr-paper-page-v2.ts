import { html } from "../html";
import { bmrPaperPageDataSchema } from "./bmr-data";
import { BMR_PAPER_DATASETS, bmrPaperPageRendererV1, defaultBmrPaperPageDefinition } from "./bmr-paper-page-v1";
import { definitionAt, facts, gmpRules, notes, recordedFrame, sectionTitle, signatures, table } from "./frame";
import type { Renderer } from "./types";

const box = html`<span class="pp-box"></span>`;

/**
 * Paper batch record page v2 (ADR-147, ADR-134): the bmr_paper_page/v1 dataset in the shared print frame as a GMP
 * record: QA's form control and "Page x of y" on every page, the "How to fill in this record" box, ruled write-in
 * tables (weighing, readings, finish counts), Yes / No / N/A boxes, ruled note lines and the sign-off block with the
 * transcription check (a different person reviews what was typed in, A-PAPER-02).
 */
export const bmrPaperPageRendererV2: Renderer = {
  id: "bmr_paper_page",
  version: 2,
  frame: true,
  kinds: ["bmr"],
  datasets: BMR_PAPER_DATASETS,
  title: "BMR paper record page (print frame, GMP)",
  defaultDefinition: () => definitionAt(defaultBmrPaperPageDefinition(), 2),
  validateDefinition: (def) => bmrPaperPageRendererV1.validateDefinition?.(def) ?? [],
  validateData(dataset, data) {
    if (!(BMR_PAPER_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Paper page renderer v2 does not support dataset ${dataset}.`);
    bmrPaperPageDataSchema.parse(data);
  },
  render(def, input) {
    const d = bmrPaperPageDataSchema.parse(input.data);
    const p = d.page;
    const on = new Set(def.sections.filter((s) => s.enabled).map((s) => s.id));
    const off = new Set(def.sections.filter((s) => !s.enabled).map((s) => s.id));
    const weighings = !off.has("weighings") && p.weighings?.length ? p.weighings : null;
    const finishCounts = !off.has("finish_counts") && p.finishCounts?.length ? p.finishCounts : null;
    const content = html`${facts([
      ["Product", `${d.batch.productName} (${d.batch.productCode})`],
      ["Recipe and steps", `${d.batch.formulaLabel}${d.batch.routingLabel ? ` · ${d.batch.routingLabel}` : ""}`],
      ["Batch size", d.batch.batchSizeText],
      ["Step", `${p.stepNo}. ${p.stepName} (${p.kindLabel})`],
    ])}
${notes([p.instruction, p.workInstruction ? `Work instruction ${p.workInstruction}` : null])}
${p.outageNote ? html`<p class="pf-mark">${p.outageNote}</p>` : ""}
${gmpRules()}
${weighings
  ? html`${sectionTitle("Weighing")}${table(
      [{ head: "#", width: "7mm" }, { head: "Ingredient" }, { head: "Target", num: true }, { head: "Allowed range", num: true }, { head: "Lot number", width: "26mm" }, { head: "Weight", width: "18mm" }, { head: "Time", width: "13mm" }, { head: "Done by", width: "18mm" }, { head: "Checked by", width: "18mm" }],
      weighings.map((w) => [
        w.lineNo,
        html`<strong>${w.materialName}</strong> <span class="muted">${w.materialCode}</span>${w.howText ? html`<br /><strong>${w.howText}</strong>` : ""}${w.noteText ? html`<br /><span class="muted">${w.noteText}</span>` : ""}${w.lotHint ? html`<br /><span class="muted">Planned lot ${w.lotHint}</span>` : ""}`,
        w.targetText,
        html`${w.rangeText}<br /><span class="muted">${w.toleranceText}</span>${w.readingText ? html`<br />${w.readingText}: ______` : ""}`,
        "",
        w.amountUnit ? html`<span class="muted">${w.amountUnit}</span>` : "",
        "",
        "",
        w.needsCheck ? "" : html`<span class="muted">no check needed</span>`,
      ]),
      { ruled: true, testId: "paper-weighings" },
    )}${table([{ head: "Scale used (code on the scale)" }], [[""]], { ruled: true })}`
  : ""}
${on.has("parameters")
  ? html`${sectionTitle("Readings")}${table(
      [{ head: "Reading" }, { head: "Limits" }, { head: "Actual", width: "28mm" }, { head: "Time", width: "16mm" }, { head: "Initials", width: "20mm" }],
      p.parameters.length ? p.parameters.map((x) => [html`${x.name}${x.uom ? html` <span class="muted">(${x.uom})</span>` : ""}`, x.limits, "", "", ""]) : [0, 1, 2].map(() => ["", "", "", "", ""]),
      { ruled: true },
    )}`
  : ""}
${on.has("checklist") && p.checklist.length
  ? html`${sectionTitle("Checklist")}${table(
      [{ head: "#", width: "8mm" }, { head: "Check" }, { head: "Answer (tick one)", width: "48mm" }, { head: "Initials", width: "18mm" }],
      p.checklist.map((c) => [c.itemNo, c.text, html`Yes ${box} No ${box} N/A ${box}`, ""]),
      { ruled: true },
    )}`
  : ""}
${finishCounts
  ? html`${sectionTitle("Finish counts")}${table(
      [{ head: "Count" }, { head: "Number", width: "26mm" }, { head: "Time", width: "16mm" }, { head: "Counted by", width: "22mm" }, { head: "Checked by", width: "22mm" }],
      finishCounts.map((c) => [html`${c.label}${c.uom ? html` <span class="muted">(${c.uom})</span>` : ""}`, "", "", "", ""]),
      { ruled: true, testId: "paper-finish-counts" },
    )}`
  : ""}
${on.has("notes") ? html`${sectionTitle("Notes")}${table([{ head: "Write problems, changes and anything unusual here. Draw a line through what is left empty." }], [[""], [""], [""], [""]], { ruled: true })}` : ""}
${on.has("signatures") ? signatures([{ role: "Conducted by" }, { role: "Checked by" }, { role: "Typed into the system by" }, { role: "Typing checked by (other person)" }]) : ""}`;
    const extra = `\n.pp-box { display: inline-block; width: 3.4mm; height: 3.4mm; border: 0.3mm solid #111; margin: 0 2mm 0 1mm; vertical-align: -0.6mm; }`;
    return {
      ...recordedFrame(
        def,
        input.meta,
        {
          title: "Paper batch record",
          number: p.reference,
          idRows: [
            ["Batch", d.batch.number],
            ["Issued", p.issuedAt],
          ],
          gmp: true,
          runningRight: `Batch ${d.batch.number} · ${p.reference}`,
          notices: [`Issued ${p.issuedAt} by ${p.issuedBy} · site ${d.batch.siteCode}.`, d.notice],
        },
        content,
        extra,
      ),
      pageCount: null,
    };
  },
};
