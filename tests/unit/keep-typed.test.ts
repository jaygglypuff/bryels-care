/**
 * QA6 W-05: a form keeps what the person typed after a server error (React 19 resets a form after its action).
 * The browser check is tests/e2e/keep-typed.cjs; this test pins the rule and the markers it relies on.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { KEEP_TYPED_ERROR_SELECTOR, keepTypedOnReset } from "@/ui/form";

const ROOT = path.resolve(__dirname, "../..");

function fakeForm(attrs: Record<string, string>, matches: string[]) {
  return {
    getAttribute: (n: string) => attrs[n] ?? null,
    querySelector: (sel: string) => (sel.split(",").some((s) => matches.includes(s.trim())) ? ({} as Element) : null),
  } as unknown as HTMLFormElement;
}

describe("keep what was typed after a server error (W-05)", () => {
  it("cancels the reset when the form shows the server's error message", () => {
    expect(keepTypedOnReset(fakeForm({}, ["[data-form-error]"]))).toBe(true);
    expect(keepTypedOnReset(fakeForm({}, ['[role="alert"]']))).toBe(true);
  });
  it("cancels the reset when a field shows its error", () => {
    expect(keepTypedOnReset(fakeForm({}, ["[data-field-error]"]))).toBe(true);
  });
  it("lets a successful save reset the form", () => {
    expect(keepTypedOnReset(fakeForm({}, []))).toBe(false);
  });
  it("a form may opt out", () => {
    expect(keepTypedOnReset(fakeForm({ "data-keep-typed": "off" }, ["[data-form-error]"]))).toBe(false);
  });
  it("the error message and field errors carry the markers", () => {
    const form = readFileSync(path.join(ROOT, "src/ui/form.tsx"), "utf8");
    const core = readFileSync(path.join(ROOT, "src/ui/core.tsx"), "utf8");
    expect(form).toMatch(/data-form-error=\{state\.ok \? undefined : ""\}/);
    expect(core).toMatch(/data-field-error=""/);
    expect(KEEP_TYPED_ERROR_SELECTOR).toContain("[data-form-error]");
    expect(KEEP_TYPED_ERROR_SELECTOR).toContain("[data-field-error]");
    // The listener cancels the native reset event React fires through form.reset().
    expect(form).toMatch(/addEventListener\(\s*"reset"/);
  });
});
