import type { ReactNode } from "react";
import Link from "next/link";
import { type CompanyBlock, type Marking, type Orientation, type PaperSize, GMP_ENTRY_RULES, PRINT_FRAME_CSS, companyLines, pageCss, sheetWidthMm } from "@/lib/print/frame";
import { Logo } from "./brand";
import { PrintButton } from "./print-button";

/**
 * ADR-147: the print frame for the office documents (React server components). Same parts and class names as the
 * recorded documents' text frame (`src/modules/documents/renderers/frame.ts`); the rules and the stylesheet are
 * `src/lib/print/frame.ts`. Every print page renders `<PrintDocument>` (guard test `routes-use-frame`).
 */

export type PrintDocumentProps = {
  company: CompanyBlock;
  paperSize: PaperSize;
  orientation?: Orientation;
  title: string;
  number: string;
  idRows?: [string, string | null | undefined][];
  marking: Marking;
  /** QR of the document number (`documentQr` of the documents module). */
  qr?: { payload: string; svg: string } | null;
  /** Bottom-left on every page: document control (GMP) or the printed-by line. */
  bottomLeft: string;
  footLines?: (ReactNode | null | undefined | false)[];
  back: { href: string; label: string };
  /** Extra screen-only actions next to Print. */
  actions?: ReactNode;
  testId?: string;
  showLogo?: boolean;
  /** Inside another page frame (the customer portal): no grey page behind the sheet. */
  embedded?: boolean;
  children: ReactNode;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export function PrintDocument(p: PrintDocumentProps) {
  const css = `${pageCss({ size: p.paperSize, orientation: p.orientation, running: { topLeft: p.company.name, topRight: `${cap(p.title)} ${p.number}`, bottomLeft: p.bottomLeft, bottomCenter: p.marking.copyLine ?? p.marking.watermark } })}\n${PRINT_FRAME_CSS}`;
  const lines = companyLines(p.company);
  const rows = (p.idRows ?? []).filter(([, v]) => v !== null && v !== undefined && v !== "");
  const w = sheetWidthMm(p.paperSize, p.orientation);
  return (
    <div className={p.embedded ? "pf-root pf-embedded" : "pf-root"}>
      <style>{css}</style>
      <div className="pf-bar no-print" style={{ maxWidth: `${w}mm` }}>
        <Link href={p.back.href} className="inline-flex min-h-[44px] items-center text-[14px] text-primary-text hover:underline">
          ← {p.back.label}
        </Link>
        <span className="flex flex-wrap gap-2">
          {p.actions}
          <PrintButton />
        </span>
        <p className="pf-hint">
          In the print window choose paper {p.paperSize === "Letter" ? "Letter" : "A4"}, margins Default and scale 100 %. To keep a file, choose “Save as PDF”.
        </p>
      </div>
      <div className="pf pf-sheet" data-print-frame="" data-testid={p.testId ?? "document"} data-document-number={p.number} style={{ width: `${w}mm` }}>
        {p.marking.watermark && (
          <div className="pf-wm" aria-hidden>
            {p.marking.watermark}
          </div>
        )}
        <div className="pf-content">
          <header className="pf-head">
            <div className="pf-co">
              {p.showLogo === false ? <div /> : <div className="pf-logo"><Logo tagline /></div>}
              <div>
                <div className="pf-co-name">{p.company.name}</div>
                {lines.map((l) => (
                  <div key={l} className="pf-co-line">{l}</div>
                ))}
              </div>
            </div>
            <div className="pf-id">
              <div>
                <h1 className="pf-title">{p.title}</h1>
                <dl className="pf-idrows">
                  <dt>No.</dt>
                  <dd>{p.number}</dd>
                  {rows.map(([k, v]) => (
                    <IdRow key={k} k={k} v={v as string} />
                  ))}
                </dl>
              </div>
              {p.qr && <div className="pf-qr" data-payload={p.qr.payload} dangerouslySetInnerHTML={{ __html: p.qr.svg }} />}
            </div>
          </header>
          {p.marking.copyLine && <p className="pf-mark" data-testid="print-marking">{p.marking.copyLine}</p>}
          {p.children}
          <footer className="pf-foot">
            <div>
              {(p.footLines ?? []).filter((l) => l !== null && l !== undefined && l !== false).map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

function IdRow({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

export type PartyBlock = { label: string; name?: string | null; lines: (ReactNode | null | undefined)[] };

export function Parties({ blocks }: { blocks: PartyBlock[] }) {
  return (
    <section className="pf-parties">
      {blocks.map((b) => (
        <div key={b.label} className="pf-party">
          <h2>{b.label}</h2>
          {b.name && <p className="pf-name">{b.name}</p>}
          {b.lines.filter(Boolean).map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      ))}
    </section>
  );
}

export function Facts({ items }: { items: [string, ReactNode | null | undefined][] }) {
  return (
    <dl className="pf-facts" data-testid="identity">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Col = { head: string; num?: boolean; width?: string };

export function PrintTable({ cols, rows, ruled, testId, subRows }: { cols: Col[]; rows: ReactNode[][]; ruled?: boolean; testId?: string; subRows?: Set<number> }) {
  return (
    <table className={`pf-table${ruled ? " ruled" : ""}`} data-testid={testId}>
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c.head} className={c.num ? "num" : undefined} style={c.width ? { width: c.width } : undefined}>
              {c.head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={subRows?.has(i) ? "pf-sub" : undefined}>
            {r.map((v, j) => (
              <td key={j} className={cols[j]?.num ? "num" : undefined}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="pf-sec">{children}</h2>;
}

export type TotalRow = { label: string; value: string; grand?: boolean };

export function Totals({ rows }: { rows: TotalRow[] }) {
  return (
    <table className="pf-totals" data-testid="totals">
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={r.grand ? "grand" : undefined}>
            <th>{r.label}</th>
            <td>{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export type SignItem = { role: string; name?: string | null; date?: string | null };

/** "Prepared by / Checked by / Approved by": name, signature and date lines (names printed when known). */
export function Signatures({ items }: { items: SignItem[] }) {
  return (
    <section className="pf-signs" data-testid="signatures">
      {items.map((s) => (
        <div key={s.role} className="pf-sign">
          <h3>{s.role}</h3>
          <div className="line">{s.name ?? ""}</div>
          <div className="cap">Name</div>
          <div className="line" />
          <div className="cap">Signature</div>
          <div className="line">{s.date ?? ""}</div>
          <div className="cap">Date</div>
        </div>
      ))}
    </section>
  );
}

export function GmpRules() {
  return (
    <div className="pf-gmp" data-testid="gmp-rules">
      <strong>How to fill in this record</strong>
      <ul>
        {GMP_ENTRY_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

export function Notes({ lines }: { lines: (ReactNode | null | undefined | false)[] }) {
  const l = lines.filter((x) => x !== null && x !== undefined && x !== false && x !== "");
  if (!l.length) return null;
  return (
    <div className="pf-notes" data-testid="notes">
      {l.map((x, i) => (
        <p key={i}>{x}</p>
      ))}
    </div>
  );
}

/** A print page with nothing to print yet: says so on screen and on paper (never a blank sheet, S-10). */
export function PrintNothingYet({ title, children, back }: { title: string; children: ReactNode; back: { href: string; label: string } }) {
  return (
    <main className="pf-root">
      <style>{PRINT_FRAME_CSS}</style>
      <div className="pf-bar no-print">
        <Link href={back.href} className="inline-flex min-h-[44px] items-center text-[14px] text-primary-text hover:underline">
          ← {back.label}
        </Link>
      </div>
      <div className="pf pf-sheet" data-print-frame="" data-testid="print-nothing" style={{ width: "210mm" }}>
        <div className="pf-empty">
          <p>{title}</p>
          <p className="muted">{children}</p>
        </div>
      </div>
    </main>
  );
}
