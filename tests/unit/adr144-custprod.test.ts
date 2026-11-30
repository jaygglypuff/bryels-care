/**
 * ADR-144 pure rules: the one server-side check of an order line's choices (resolveLineChoices), the words of the
 * choices (choicesWords, the same on order, pick list, delivery receipt and production order), "Only for …" words,
 * the built-in sales check step, and the form helpers shared by the staff form and the portal (extraOf, wordsOf).
 */
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { choicesWords } from "@/lib/choices-words";
import { onlyForWords, resolveLineChoices, salesCheckStepForTest, type OfferedChoiceGroup } from "./adr144-imports";
import { extraOf, wordsOf } from "@/ui/line-choices";
import { PERMISSIONS, ROLE_BUNDLES } from "@/lib/permissions";
import { sensitivityOf } from "@/lib/auth/sensitivity";

const SCENT = "0190d3a0-0000-7000-8000-000000000001";
const LABEL = "0190d3a0-0000-7000-8000-000000000002";
const LAV = "0190d3a0-0000-7000-8000-000000000011";
const CAL = "0190d3a0-0000-7000-8000-000000000012";
const groups: OfferedChoiceGroup[] = [
  { id: SCENT, name: "Scent", kind: "pick_one", required: true, maxLength: null, values: [{ id: LAV, label: "Lavender", extraAmount: "0.00" }, { id: CAL, label: "Calamansi", extraAmount: "5.00" }] },
  { id: LABEL, name: "Text on the label", kind: "text", required: false, maxLength: 12, values: [] },
];

describe("resolveLineChoices", () => {
  it("no groups and no input: no choices", () => {
    expect(resolveLineChoices(undefined, undefined)).toEqual({ ok: true, value: { choices: null, extra: new Decimal(0), key: null } });
  });
  it("a required group must be chosen; the error names it", () => {
    const r = resolveLineChoices(groups, {});
    expect(r).toEqual({ ok: false, errors: { [`choices.${SCENT}`]: "Choose the scent." } });
  });
  it("an unknown group or option is refused", () => {
    expect(resolveLineChoices(groups, { [SCENT]: LAV, "0190d3a0-0000-7000-8000-0000000000ff": "x" }).ok).toBe(false);
    expect(resolveLineChoices(groups, { [SCENT]: "0190d3a0-0000-7000-8000-0000000000fe" }).ok).toBe(false);
  });
  it("typed text is tidied and limited; the extras add up in decimals; the key ignores order and case", () => {
    const r = resolveLineChoices(groups, { [LABEL]: "  For\tIsla  ", [SCENT]: CAL });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.choices).toEqual([
      { groupId: SCENT, group: "Scent", kind: "pick_one", valueId: CAL, value: "Calamansi", extraAmount: "5.00" },
      { groupId: LABEL, group: "Text on the label", kind: "text", valueId: null, value: "For Isla", extraAmount: "0.00" },
    ]);
    expect(r.value.extra.toFixed(2)).toBe("5.00");
    const again = resolveLineChoices(groups, { [SCENT]: CAL, [LABEL]: "for isla" });
    expect(again.ok && again.value.key).toBe(r.value.key);
    const long = resolveLineChoices(groups, { [SCENT]: LAV, [LABEL]: "For Isla Spa Supplies" });
    expect(long).toEqual({ ok: false, errors: { [`choices.${LABEL}`]: "At most 12 letters (now 21)." } });
  });
});

describe("words", () => {
  it("choicesWords: the same words everywhere, typed text in quotes", () => {
    expect(choicesWords([{ group: "Scent", kind: "pick_one", value: "Lavender" }, { group: "Label", kind: "text", value: "For Isla Spa" }])).toBe("Scent: Lavender · Label: 'For Isla Spa'");
    expect(choicesWords(null)).toBe("");
  });
  it("onlyForWords", () => {
    expect(onlyForWords([])).toBe("Only for: nobody yet");
    expect(onlyForWords(["Isla Spa Supplies"])).toBe("Only for Isla Spa Supplies");
    expect(onlyForWords(["A", "B"])).toBe("Only for A and B");
    expect(onlyForWords(["A", "B", "C"])).toBe("Only for 3 customers");
  });
  it("form helpers: the estimate adds the extras, the summary matches the server words", () => {
    expect(extraOf(groups, { [SCENT]: CAL }).toFixed(2)).toBe("5.00");
    expect(wordsOf(groups, { [SCENT]: CAL, [LABEL]: "For Isla" })).toBe("Scent: Calamansi · Text on the label: 'For Isla'");
  });
});

describe("permissions and the sales check", () => {
  it("sales.product_customer.admin is catalogued as S and held by sales and the owner only", () => {
    expect(PERMISSIONS).toContain("sales.product_customer.admin");
    expect(sensitivityOf("sales.product_customer.admin")).toBe("S");
    const holders = Object.entries(ROLE_BUNDLES).filter(([, b]) => b.permissions.includes("sales.product_customer.admin" as never)).map(([r]) => r).sort();
    expect(holders).toEqual(["owner_director", "sales_cs"]);
  });
  it("the built-in step: site manager or owner, the order approve permission", () => {
    const s = salesCheckStepForTest(2);
    expect(s).toMatchObject({ step: 2, label: "Sales check of the customer's choices", roleCodes: ["site_manager", "owner_director"], permission: "sales.sales_order.approve", requiredCount: 1 });
  });
});
