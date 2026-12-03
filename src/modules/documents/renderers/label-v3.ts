import { html } from "../html";
import type { TemplateDefinition } from "../schemas";
import { LABEL_DATASETS, labelDataSchema } from "./label-v1";
import { labelGeometry, labelV2CssParts, oneLabel, type LabelLook } from "./label-v2";
import type { Renderer } from "./types";

/** Smallest readable text on a label (S-11); only the trace reference may be 5 pt. */
export const LABEL_MIN_PT = 6;
export const LABEL_TRACE_PT = 5;

/** v2's geometry with every readable size raised to at least 6 pt; the row count is recomputed for the bigger rows. */
export function labelGeometryV3(w: number, h: number): ReturnType<typeof labelGeometry> {
  const g = labelGeometry(w, h);
  const rowSize = Math.max(LABEL_MIN_PT, g.rowSize);
  const idSize = Math.max(LABEL_MIN_PT + 1, g.idSize);
  const pt = 0.3528;
  const used = 1.15 * pt * (g.nameSize * 2 + idSize * 2) + 1;
  const rows = Math.max(0, Math.floor((g.top - used) / (rowSize * 1.18 * pt)));
  return { ...g, rowSize, idSize, rows };
}

const V3_LOOK: LabelLook = { geometry: labelGeometryV3, wrapStorage: true };

function v3Css(w: number, h: number): string {
  const g = labelGeometryV3(w, h);
  const { page, face, print } = labelV2CssParts(w, h);
  // Overrides after v2's rules: minimum sizes, lot and expiry bold, storage wraps to a second line.
  const v3 = `.lbl-cap { font-size: ${LABEL_MIN_PT}pt; }
.lbl-key { font-size: ${g.idSize}pt; font-weight: 800; }
.lbl-key .k { font-size: ${LABEL_MIN_PT}pt; }
.lbl-grid { font-size: ${g.rowSize}pt; }
.lbl-grid dd.wrap { white-space: normal; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.lbl-status small { font-size: ${LABEL_MIN_PT}pt; }
.lbl-foot { font-size: ${LABEL_TRACE_PT}pt; }`;
  return `\n${page}\n${face}\n${v3}\n${print}`;
}

/**
 * Label renderer v3 (ADR-147, S-11). Same datasets, fields and layout as v2 (name first, QR with quiet zone inside the
 * label, status bar and trace line on their own rows) with the print standard's minimum sizes: nothing readable under
 * 6 pt (only the trace reference is 5 pt), lot and expiry bold, and storage conditions wrapping to a second line
 * instead of being cut off with "…". v1 and v2 stay registered for labels printed with them.
 */
export const labelRendererV3: Renderer = {
  id: "label",
  version: 3,
  kinds: ["label"],
  datasets: LABEL_DATASETS,
  title: "Label v3 (readable minimum sizes, storage wraps)",
  defaultDefinition(_kind, dataset = "label/material/v1"): TemplateDefinition {
    return {
      schema_version: "document_template/v1",
      renderer: { id: "label", version: 3 },
      dataset,
      page: { size: "label", orientation: "portrait", margin_mm: { top: 0, right: 0, bottom: 0, left: 0 } },
      sections: [],
      options: { watermarks: "default" },
    };
  },
  validateData(dataset, data) {
    if (!(LABEL_DATASETS as readonly string[]).includes(dataset)) throw new Error(`Label renderer v3 does not support dataset ${dataset}.`);
    labelDataSchema.parse(data);
  },
  render(_definition, input) {
    const d = labelDataSchema.parse(input.data);
    const pages = Array.from({ length: d.copies }, (_, i) => oneLabel(d, input.meta, i + 1, V3_LOOK));
    return { css: v3Css(d.label.mediaWidthMm, d.label.mediaHeightMm), body: html`<div class="lbl-sheet">${pages}</div>`, pageCount: d.copies };
  },
};
