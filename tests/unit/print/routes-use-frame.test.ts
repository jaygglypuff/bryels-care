/**
 * ADR-147 guard: every print route uses the shared print frame, so no document goes back to ad-hoc styles.
 * - Office documents render `PrintDocument` / `PrintNothingYet` from `@/ui/print`.
 * - Recorded documents render `RecordedDocument` (their renderer's newest version is a frame renderer, checked below).
 * - Label pages render `LabelSheet` at the label's own size (S-11).
 * - Old URLs redirect. A page that only asks something before printing is listed in FORM_PAGES with the reason.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderersForKind, supportedKinds } from "@/modules/documents/renderers/registry";

const root = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
function files(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(path.join(root, dir))) {
    const p = path.join(dir, f);
    if (statSync(path.join(root, p)).isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}

const FORM_PAGES: Record<string, string> = {
  "src/app/print/lot-label/receipt/[grId]/page.tsx": "asks for the label printer and copies; printing happens on /print/labels/receipt",
};

const printPages = files("src/app/print").filter((f) => f.endsWith("page.tsx"));
const portalDoc = "src/app/(portal)/portal/(signed-in)/documents/[kind]/[id]/page.tsx";

describe("every print route uses the print frame (ADR-147)", () => {
  it("finds the print routes", () => {
    expect(printPages.length).toBeGreaterThan(20);
  });

  for (const p of [...printPages, portalDoc]) {
    it(p, () => {
      if (FORM_PAGES[p]) return;
      const s = read(p);
      const frame = /from "@\/ui\/print"/.test(s) && /<(PrintDocument|PrintNothingYet)\b/.test(s);
      const recorded = /recorded-document"/.test(s) && /<RecordedDocument\b/.test(s);
      const sheetPrint = /from "\.\.\/dispensing-sheet\/sheet-print"|from "\.\/\.\.\/sheet-print"|SheetPrint/.test(s);
      const label = /<LabelSheet\b/.test(s);
      const redirects = /\bredirect\(/.test(s) && !/return\s*\(?\s*</.test(s);
      expect(frame || recorded || sheetPrint || label || redirects, `${p} must render the print frame, a recorded document, a label sheet or redirect`).toBe(true);
    });
  }

  it("office print pages carry no page-level <style> of their own (the frame has the stylesheet)", () => {
    for (const p of [...printPages, portalDoc]) {
      const s = read(p);
      if (!/<PrintDocument\b/.test(s)) continue;
      expect(s, p).not.toMatch(/<style>/);
      expect(s, p).not.toMatch(/@page/);
    }
  });

  it("there is one Print button (src/ui/print-button.tsx); print routes do not define their own", () => {
    const own = files("src/app/print").filter((f) => /print-button\.tsx$/.test(f));
    expect(own).toEqual([]);
    for (const p of files("src/app/print").filter((f) => f.endsWith(".tsx"))) {
      if (p.startsWith("src/app/print/labels/")) continue; // label pages print automatically (print-bits.tsx, ADR-099)
      expect(read(p), p).not.toContain("window.print");
    }
  });

  it("recorded print routes never print a blank sheet when there is nothing to print", () => {
    for (const p of ["src/app/print/pick-list/[pickId]/page.tsx", "src/app/print/delivery-receipt/[shipmentId]/page.tsx", "src/app/print/purchase-order/[id]/page.tsx", "src/app/print/documents/[id]/page.tsx", "src/app/print/dispensing-sheet/sheet-print.tsx", "src/app/print/bmr/[batchId]/page.tsx"]) {
      expect(read(p), p).toContain("<NotPrintableSheet");
    }
  });
});

describe("the newest layout of every recorded document kind is a frame layout", () => {
  for (const kind of supportedKinds().filter((k) => k !== "label" && k !== "test_page")) {
    it(kind, () => {
      const newest = new Map<string, number>();
      for (const r of renderersForKind(kind)) newest.set(r.id, Math.max(newest.get(r.id) ?? 0, r.version));
      for (const [id, version] of newest) {
        const r = renderersForKind(kind).find((x) => x.id === id && x.version === version)!;
        expect(r.frame, `${id} v${version}`).toBe(true);
        // Registered first for its id, so new templates and "Use newest layout" get it.
        expect(renderersForKind(kind).find((x) => x.id === id)).toBe(r);
      }
    });
  }
  it("labels: v3 (minimum sizes) is first", () => {
    expect(renderersForKind("label")[0].version).toBe(3);
  });
});
