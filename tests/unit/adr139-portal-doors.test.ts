/**
 * ADR-139 (owner 2026-11-28 "I do not see log in for clients"): both sign-in pages always show the other door (not only
 * in the demo), and the customer portal speaks plain words (no "SKU", no "catalogue", no "two-step" jargon on the
 * customer's screens; no route loading.tsx, ADR-043).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OtherDoor } from "@/ui/other-door";

(globalThis as unknown as { React: typeof React }).React = React;
const root = path.resolve(__dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
function files(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) files(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

describe("the two doors", () => {
  it("the customer door links to the customer sign-in, the staff door to the staff sign-in", () => {
    const customer = renderToStaticMarkup(createElement(OtherDoor, { to: "portal" }));
    expect(customer).toContain('href="/portal/sign-in"');
    expect(customer).toContain("Are you a customer?");
    const staff = renderToStaticMarkup(createElement(OtherDoor, { to: "staff" }));
    expect(staff).toContain('href="/sign-in"');
    expect(staff).toContain("Staff sign-in");
  });

  it("the staff sign-in page always shows the customer door (outside the demo-only panel)", () => {
    const page = read("src/app/(auth)/sign-in/page.tsx");
    expect(page).toMatch(/<SignInForm notice=\{notice\} \/>\s*\{\/\*[^*]*\*\/\}\s*<OtherDoor to="portal" \/>/);
    expect(read("src/app/(portal)/portal/(public)/sign-in/page.tsx")).toContain('<OtherDoor to="staff" />');
  });

  it("a refused sign-in keeps the typed email on both pages", () => {
    expect(read("src/app/(auth)/sign-in/form.tsx")).toContain("defaultValue={state?.email}");
    expect(read("src/app/(portal)/portal/(public)/sign-in/form.tsx")).toContain("defaultValue={state?.email ?? email ?? undefined}");
  });
});

describe("plain words in the customer portal", () => {
  const portal = files(path.join(root, "src/app/(portal)"));
  it.each(portal.map((p) => [path.relative(root, p)]))("%s shows no SKU, catalogue or two-step jargon", (rel) => {
    const code = read(rel)
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && !/^import /.test(l))
      .join("\n");
    // What a person reads: JSX text between tags, and quoted sentences (strings with a space).
    const texts = [...code.matchAll(/>([^<>{}]+)</g), ...code.matchAll(/"([^"\n]* [^"\n]*)"/g), ...code.matchAll(/`([^`\n]* [^`\n]*)`/g)].map((m) => m[1]).filter((t) => !/^[\w\s:[\]/.&_-]*$/.test(t) || /\s\w+\s/.test(t));
    for (const t of texts) {
      expect(t, rel).not.toMatch(/\bSKU\b/);
      expect(t, rel).not.toMatch(/\b[Cc]atalogue\b/);
      expect(t, rel).not.toMatch(/[Tt]wo-step sign-in/);
    }
  });

  it("no route loading.tsx in the portal (ADR-043)", () => {
    expect(portal.some((p) => p.endsWith("loading.tsx"))).toBe(false);
  });
});
