/**
 * QA6 W-01: a server component may not hand a function to a client component ("Functions cannot be passed
 * directly to Client Components"). The shared ActionForm accepts a render function for field errors; in a
 * server page that crashes the whole page, so such a form must live in a "use client" file.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Index just after the `>` that closes the JSX opening tag starting at `from` (braces skipped); -1 for `/>`. */
function endOfOpeningTag(src: string, from: number): number {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0 && src[i - 1] !== "=") return src[i - 1] === "/" ? -1 : i + 1;
  }
  return -1;
}

/** Client components of the design system that take a render function as children. */
const RENDER_FN_COMPONENTS = ["ActionForm"];

function offenders(files: string[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (/^\s*["']use client["']/.test(src)) continue;
    for (const name of RENDER_FN_COMPONENTS) {
      const re = new RegExp(`<${name}\\b`, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const end = endOfOpeningTag(src, m.index + name.length + 1);
        if (end < 0) continue;
        if (/^\s*\{\s*(\(|[A-Za-z_$][\w$]*\s*=>)/.test(src.slice(end, end + 80))) {
          out.push(`${path.relative(ROOT, f)}:${src.slice(0, m.index).split("\n").length}`);
        }
      }
    }
  }
  return out;
}

describe("server pages pass no functions to client components (W-01)", () => {
  it("no server file gives ActionForm a render function", () => {
    const files = walk(path.join(ROOT, "src/app")).filter((f) => f.endsWith(".tsx"));
    expect(offenders(files)).toEqual([]);
  });
});
