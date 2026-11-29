/**
 * QA round 6, making and quality (ADR-141): the pure rules behind the fixes.
 *  P-01 packaging counted in pieces is taken in whole pieces (15.003 wrappers → 15, 0.625 box → 1);
 *  P-09 a weight typed in grams in a kg box is named ("Did you type grams?");
 *  P-13 percentages on QA's review have at most 2 decimals.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { isWholePieceLine, wholePackagingPieces } from "@/modules/production/packaging-pieces";
import { gramsInKgHint, pctText, productionOrdersSentence } from "@/modules/production/qa6-words";

describe("P-01 packaging in whole pieces", () => {
  it("drops the rest of the batch-size rounding, then rounds up", () => {
    expect(wholePackagingPieces("15.003").toString()).toBe("15");
    expect(wholePackagingPieces("0.625").toString()).toBe("1");
    expect(wholePackagingPieces("120").toString()).toBe("120");
    expect(wholePackagingPieces("4.01").toString()).toBe("5");
    expect(wholePackagingPieces("95.999").toString()).toBe("96");
  });
  it("never turns a needed piece into nothing", () => {
    expect(wholePackagingPieces("0.001").toString()).toBe("1");
    expect(wholePackagingPieces(new Decimal("0.004")).gt(0)).toBe(true);
  });
  it("applies to packaging counted in pieces that grows with the batch, not to ingredients, fixed lines or grams", () => {
    expect(isWholePieceLine({ materialKind: "packaging", baseUom: "pcs", scaling: "proportional" })).toBe(true);
    expect(isWholePieceLine({ materialKind: "packaging", baseUom: "pcs", scaling: "fixed" })).toBe(false);
    expect(isWholePieceLine({ materialKind: "packaging", baseUom: "g", scaling: "proportional" })).toBe(false);
    expect(isWholePieceLine({ materialKind: "raw_material", baseUom: "pcs", scaling: "proportional" })).toBe(false);
  });
});

describe("P-09 grams typed in a kg box", () => {
  it("names the mistake when the number ÷ 1000 is inside the range", () => {
    expect(gramsInKgHint({ typed: "1053", unit: "kg", minKg: "1.043", maxKg: "1.064" })).toBe("Did you type grams? This box is in kg: 1053 g = 1.053 kg.");
  });
  it("says nothing when it is not a grams mistake or the box is in grams", () => {
    expect(gramsInKgHint({ typed: "1200", unit: "kg", minKg: "1.043", maxKg: "1.064" })).toBeNull();
    expect(gramsInKgHint({ typed: "1.2", unit: "kg", minKg: "1.043", maxKg: "1.064" })).toBeNull();
    expect(gramsInKgHint({ typed: "1053", unit: "g", minKg: "1043", maxKg: "1064" })).toBeNull();
    expect(gramsInKgHint({ typed: "abc", unit: "kg", minKg: "1", maxKg: "2" })).toBeNull();
  });
});

describe("P-13 percentages", () => {
  it("at most 2 decimals, no trailing zeros", () => {
    expect(pctText("0.833333")).toBe("0.83");
    expect(pctText("1.000000")).toBe("1");
    expect(pctText("100")).toBe("100");
    expect(pctText("2.5")).toBe("2.5");
  });
});

describe("P-04 no browser pop-ups on the making and quality screens (ADR-083)", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const f = path.join(dir, n);
      return statSync(f).isDirectory() ? walk(f) : [f];
    });
  it("no window.confirm in production or quality pages", () => {
    const root = path.resolve(__dirname, "../../src/app/(app)");
    const files = [...walk(path.join(root, "production")), ...walk(path.join(root, "quality"))].filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
    const offenders = files.filter((f) => /window\.confirm\(/.test(readFileSync(f, "utf8"))).map((f) => path.relative(root, f));
    expect(offenders).toEqual([]);
  });
});

describe("P-10 the planner's Home line", () => {
  it("one order is, two orders are", () => {
    expect(productionOrdersSentence(1, "approved_not_started")).toBe("1 production order is approved but not started.");
    expect(productionOrdersSentence(2, "approved_not_started")).toBe("2 production orders are approved but not started.");
    expect(productionOrdersSentence(1, "wait_for_approval")).toBe("1 production order waits for approval.");
    expect(productionOrdersSentence(3, "wait_for_approval")).toBe("3 production orders wait for approval.");
  });
});
