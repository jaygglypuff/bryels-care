import { html } from "../html";
import { bmrDataSchema } from "./bmr-data";
import { BMR_DATASETS, bmrDefinitionErrors } from "./bmr-v1";
import { bmrBodyCss, bmrParts, bmrRunningHeader, defaultBmrDefinitionV2 } from "./bmr-v2";
import { definitionAt, gmpRules, recordedFrame } from "./frame";
import type { FrozenDataset, Renderer } from "./types";

/**
 * BMR v3 (ADR-147): the seven parts of BMR v2 (ADR-112) inside the shared print frame: company block and QR in the
 * frame header, QA's controlled form line ("Form … · Version … · Effective …") at the foot of every page, the product,
 * batch and lot in the running header, the "How to fill in this record" box on the first page, and the state word
 * (CONTROLLED COPY …) on the marking line instead of across the weighing table. The parts, their words and the
 * signature blocks are v2's, unchanged; v2 stays registered for BMRs printed with it.
 */
export const bmrRendererV3: Renderer = {
  id: "bmr",
  version: 3,
  frame: true,
  kinds: ["bmr"],
  datasets: BMR_DATASETS,
  title: "Batch Manufacturing Record (seven parts in the print frame)",
  defaultDefinition: () => definitionAt(defaultBmrDefinitionV2(), 3),
  validateDefinition: (def) => bmrDefinitionErrors(def),
  validateData(dataset, data) {
    if (!(BMR_DATASETS as readonly string[]).includes(dataset)) throw new Error(`BMR renderer v3 does not support dataset ${dataset}.`);
    bmrDataSchema.parse(data);
  },
  render(def, input: FrozenDataset) {
    const d = bmrDataSchema.parse(input.data);
    const meta = input.meta;
    const lot = d.batch.lotNumber ?? d.outputYield.outputLot ?? null;
    const content = html`${gmpRules()}<div class="bmr2" data-renderer="bmr-v3" aria-label="Batch Manufacturing Record ${d.batch.number}">${bmrParts(def, d, meta, false)}</div>`;
    const extra = `\n${bmrBodyCss(def.page.margin_mm, null)}
.pf .bmr2 { font-size: 9.5pt; }
.pf .bmr2 h2:first-of-type { margin-top: 3mm; }`;
    return {
      ...recordedFrame(
        def,
        meta,
        {
          title: "Batch manufacturing record",
          number: d.batch.number,
          idRows: [
            ["Product", d.batch.productName],
            ["Lot", lot],
          ],
          gmp: true,
          runningRight: bmrRunningHeader(d),
          notices: [`Controlled record: ${d.controlledRecord === "paper" ? "the signed paper copy (electronic sign-offs are attestations pending QA validation)." : "this electronic record."}`, d.notice],
        },
        content,
        extra,
      ),
      pageCount: null,
    };
  },
};
