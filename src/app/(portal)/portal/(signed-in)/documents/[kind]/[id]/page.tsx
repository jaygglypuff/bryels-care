import { notFound } from "next/navigation";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { fmtDateTime } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getPortalDocument, requirePortalContext } from "@/modules/portal";
import { Facts, Notes, PrintDocument, PrintTable, Totals } from "@/ui/print";

export const metadata = { title: "Document", referrer: "no-referrer" };

/** Money documents carry the copy notice (the official invoice is the accountant's, A-PORTAL-04, A-PRINT-03). */
const MONEY_KINDS = new Set(["invoice", "statement", "credit_note"]);

/**
 * A customer copy of one document (allow-listed view from src/modules/portal/documents.ts), printable with the
 * browser (ADR-026) in the shared frame (ADR-147), marked "CUSTOMER COPY". Unknown kinds, foreign ids and missing
 * capability are all 404.
 */
export default async function PortalDocumentPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const ctx = await requirePortalContext();
  const { kind, id } = await params;
  let d: Awaited<ReturnType<typeof getPortalDocument>>;
  try {
    d = await getPortalDocument(ctx, decodeURIComponent(kind), decodeURIComponent(id));
  } catch (e) {
    if (e instanceof DomainError && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  const ps = await printSettings({ organizationId: ctx.organizationId }, null);
  const printed = printedLine(fmtDateTime(new Date()), null);
  return (
    <PrintDocument
      embedded
      company={ps.company}
      paperSize={ps.paperSize}
      title={d.kindLabel}
      number={d.number}
      idRows={[["Status", d.statusLabel]]}
      marking={frameMarking({ state: "issued", copy: "customer", money: MONEY_KINDS.has(d.kind), copyNotice: ps.copyNotice })}
      qr={d.number && d.number !== "—" && d.number !== "SOA" ? documentQr(d.number) : null}
      bottomLeft={printed}
      footLines={[printed, "A copy for your records. Questions about it? Contact your Bryel's Care sales contact."]}
      back={{ href: "/portal/documents", label: "All documents" }}
      testId="portal-document"
    >
      <Facts items={d.facts} />
      {d.rows.length === 0 ? <Notes lines={["No lines."]} /> : <PrintTable cols={d.columns.map((c) => ({ head: c.header, num: c.numeric }))} rows={d.rows} />}
      {d.totals.length > 0 && <Totals rows={d.totals.map(([k, v], i) => ({ label: k, value: v, grand: i === d.totals.length - 1 }))} />}
      <Notes lines={d.notes} />
    </PrintDocument>
  );
}
