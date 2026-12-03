import { aheadOrOwed } from "@/lib/statement-words";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { D, fmtDate, fmtDateTime, fmtMoney } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { AGING_BUCKETS, AGING_LABEL, customerStatement } from "@/modules/finance";
import { EmptyState } from "@/ui/core";
import { Notes, Parties, PrintDocument, PrintTable, SectionTitle, Totals } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Statement of account" };

/** Printable open-item statement of account (US-6-10 R-05; finance.invoice.export; frame per ADR-147). */
export default async function StatementPrint({ params, searchParams }: { params: Promise<{ customerId: string }>; searchParams: Promise<{ asOf?: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("finance.invoice.export"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Printing statements needs the invoice export permission.</EmptyState>
      </main>
    );
  const { customerId } = await params;
  const { asOf } = await searchParams;
  let st: Awaited<ReturnType<typeof customerStatement>>;
  try {
    st = await customerStatement(ctx, customerId, { asOf });
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const ps = await printSettings(ctx, null);
  const money = (v: string | null | undefined) => fmtMoney(v, { currency: st.currency });
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Statement of account"
      number={st.customer.code}
      idRows={[["As of", fmtDate(st.asOf)]]}
      marking={frameMarking({ state: "issued", money: true, copyNotice: ps.copyNotice })}
      qr={documentQr(st.customer.code)}
      bottomLeft={printed}
      footLines={[printed, "Open-item statement from the operational system; the accountant's books remain the record."]}
      back={{ href: `/finance/statements/${st.customer.id}?asOf=${st.asOf}`, label: "Back to the statement" }}
      testId="statement-print"
    >
      <Parties blocks={[{ label: "Customer", name: st.customer.name, lines: [st.customer.address, st.customer.contactName ? `Attention: ${st.customer.contactName}` : null] }]} />
      <SectionTitle>Open invoices</SectionTitle>
      <PrintTable
        testId="statement-lines"
        cols={[{ head: "Invoice" }, { head: "Date" }, { head: "Due" }, { head: "Total", num: true }, { head: "Paid or credited", num: true }, { head: "Still to pay", num: true }]}
        rows={
          st.items.length === 0
            ? [["No open invoices.", "", "", "", "", ""]]
            : st.items.map((i) => [i.invoiceNumber, fmtDate(i.issueDate), `${fmtDate(i.dueDate)}${i.daysOverdue ? ` (${i.daysOverdue} days late)` : ""}`, money(i.total), money(i.paid), money(i.open)])
        }
      />
      <SectionTitle>How old the open amounts are</SectionTitle>
      <PrintTable cols={AGING_BUCKETS.map((b) => ({ head: AGING_LABEL[b], num: true }))} rows={[AGING_BUCKETS.map((b) => money(st.buckets[b]))]} />
      <Totals
        rows={[
          { label: "Total open", value: money(st.totalOpen) },
          { label: "Payments on account", value: `− ${money(st.unappliedOnAccount)}` },
          // QA round 6 S-08: a customer who paid ahead reads "Paid ahead", never a negative balance due.
          { label: `${D(st.balanceDue).lt(0) ? "Paid ahead, kept for you" : "Balance due"} (${st.currency})`, value: money(aheadOrOwed(st.balanceDue).amount), grand: true },
        ]}
      />
      <Notes lines={["Please quote the invoice numbers with your payment. Questions about this statement: contact our accounts team."]} />
    </PrintDocument>
  );
}
