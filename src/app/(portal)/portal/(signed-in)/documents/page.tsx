import { fmtDate } from "@/lib/qty";
import { listPortalDocuments, portalDocumentKinds, requirePortalContext, type PortalDocumentSummary } from "@/modules/portal";
import { EmptyState, PageHeader } from "@/ui/core";
import { CellMeta, DataTable, MobileRow, Tabs } from "@/ui/kit";
import { Chip } from "@/ui/status";

export const metadata = { title: "Documents" };

const EMPTY: Record<string, string> = {
  "": "Your papers show here: the delivery receipt when an order leaves our warehouse, the invoice after that, the statement of account once there is an invoice, and quotations our sales team sends you.",
  delivery_receipt: "A delivery receipt shows here when an order leaves our warehouse.",
  invoice: "An invoice shows here after a delivery, once Bryel's Care has made it.",
  statement: "The statement of account shows here once you have an invoice.",
  quotation: "Quotations show here when our sales team sends you one.",
};

/** The customer's own documents (US-8-02, ADR-139): delivery receipts, invoices, the statement of account, quotations. */
export default async function PortalDocumentsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const ctx = await requirePortalContext();
  const { kind } = await searchParams;
  const kinds = portalDocumentKinds();
  const active = kinds.some((k) => k.kind === kind) ? kind! : "";
  const all = await listPortalDocuments(ctx);
  const docs = active ? all.filter((d) => d.kind === active) : all;
  const count = (k: string) => all.filter((d) => d.kind === k).length;
  return (
    <>
      <PageHeader title="Documents" subtitle={`Papers of ${ctx.customerName}. Open one to read it, print it or save it as a PDF.`} />
      <Tabs
        label="Kinds of document"
        className="mb-4"
        active={active}
        items={[{ key: "", label: "All", href: "/portal/documents", count: all.length }, ...kinds.map((k) => ({ key: k.kind, label: k.label, href: `/portal/documents?kind=${k.kind}`, count: count(k.kind) }))]}
      />
      {docs.length === 0 ? (
        <EmptyState title="No documents yet">{EMPTY[active] ?? EMPTY[""]}</EmptyState>
      ) : (
        <DataTable<PortalDocumentSummary>
          rows={docs}
          label="Documents"
          rowKey={(d) => `${d.kind}:${d.id}`}
          rowHref={(d) => d.href}
          rowTestId="portal-document-row"
          minWidth={520}
          footer={`${docs.length} document${docs.length === 1 ? "" : "s"}`}
          columns={[
            { key: "title", header: "Document", primary: true, cell: (d) => <>{d.title}{d.reference && <CellMeta>{d.reference}</CellMeta>}</> },
            { key: "date", header: "Date", cell: (d) => fmtDate(d.date) },
            { key: "status", header: "Status", cell: (d) => (d.statusLabel ? <Chip tone={d.statusLabel === "To pay" || d.statusLabel === "Open" ? "warn" : "neu"}>{d.statusLabel}</Chip> : null) },
            { key: "amount", header: "Amount", align: "right", cell: (d) => d.amountText ?? "" },
          ]}
          mobile={(d) => (
            <MobileRow
              href={d.href}
              title={d.title}
              status={d.statusLabel ? <Chip tone={d.statusLabel === "To pay" || d.statusLabel === "Open" ? "warn" : "neu"}>{d.statusLabel}</Chip> : undefined}
              meta={[fmtDate(d.date), d.reference].filter(Boolean).join(" · ")}
              aside={d.amountText ?? undefined}
            />
          )}
        />
      )}
    </>
  );
}
