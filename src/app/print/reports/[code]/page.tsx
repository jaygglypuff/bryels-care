import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { printCell } from "@/lib/print/cells";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { printSettings } from "@/modules/documents";
import { type ReportOutput, printReport } from "@/modules/reports";
import { EmptyState } from "@/ui/core";
import { Facts, Notes, PrintDocument, PrintTable, SectionTitle } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Report" };

/**
 * Printable report (ADR-026: browser print / "Save as PDF"; frame, ADR-147, landscape). Treated as an export: needs
 * analytics.report.export plus the module export permission and is audited (analytics.report.printed).
 */
export default async function ReportPrintPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireContext();
  const { code } = await params;
  const sp = await searchParams;
  const raw: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s) raw[k] = s;
  }
  let out: ReportOutput;
  try {
    out = await printReport(ctx, code, raw);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    if (e instanceof DomainError)
      return (
        <main className="mx-auto max-w-xl p-6">
          <EmptyState title="This report cannot be printed">{e.message}</EmptyState>
        </main>
      );
    throw e;
  }
  const ps = await printSettings(ctx, null);
  const printed = printedLine(out.generatedAtText, out.generatedBy);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      orientation="landscape"
      title={out.title}
      number={out.code}
      idRows={[["Rows", out.rowCount.toLocaleString("en-PH")]]}
      marking={frameMarking({ state: "issued" })}
      bottomLeft={printed}
      footLines={[printed, `Data freshness: ${out.freshness}`]}
      back={{ href: `/reports/${out.code}`, label: "Back to the report" }}
      testId="report-print"
    >
      <Facts items={[...out.filters, ["Value", `${out.valueLabel} (from posted records)`]]} />
      {out.truncated && <Notes lines={[`Only the first ${out.cap.toLocaleString("en-PH")} rows are included. Narrow the filters for the rest.`]} />}
      {out.rows.length === 0 ? (
        <Notes lines={["No rows match these filters."]} />
      ) : (
        <PrintTable testId="report-rows" cols={out.columns.map((c) => ({ head: c.header, num: c.numeric }))} rows={out.rows.map((r) => out.columns.map((c) => printCell(r[c.key], c)))} />
      )}
      {out.summary.length > 0 && (
        <>
          <SectionTitle>Summary</SectionTitle>
          <Facts items={out.summary} />
        </>
      )}
      <SectionTitle>Notes</SectionTitle>
      <Notes lines={out.footnotes.map((f, i) => `${i + 1}. ${f}`)} />
    </PrintDocument>
  );
}
