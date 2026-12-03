import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { D, fmtDate, fmtDateTime, fmtMoney } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getCreditNote } from "@/modules/finance";
import { EmptyState } from "@/ui/core";
import { Parties, PrintDocument, PrintTable, Signatures, Totals, PrintNothingYet } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Credit note" };

/** Printable credit note (US-6-11; browser print per ADR-026, frame per ADR-147). Its statutory treatment is the accountant's. */
export default async function CreditNotePrint({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("finance.credit_note.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Printing a credit note needs the credit note view permission.</EmptyState>
      </main>
    );
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d: Awaited<ReturnType<typeof getCreditNote>>;
  try {
    d = await getCreditNote(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const c = d.creditNote;
  if (!c.creditNoteNumber) {
    return (
      <PrintNothingYet title="Not issued yet" back={{ href: "/dashboard", label: "Back" }}>
        A credit note can be printed once it is issued.
      </PrintNothingYet>
    );
  }
  const ps = await printSettings(ctx, c.siteId);
  const money = (v: string | null | undefined) => fmtMoney(v, { currency: c.currency });
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  const state = c.status === "voided" ? "void" : c.status === "cancelled" ? "cancelled" : ["draft", "submitted"].includes(c.status) ? "draft" : "issued";
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Credit note"
      number={c.creditNoteNumber}
      idRows={[
        ["Date", fmtDate(c.issueDate)],
        ["Against invoice", d.invoice.invoiceNumber],
      ]}
      marking={frameMarking({ state, money: true, copyNotice: ps.copyNotice })}
      qr={documentQr(c.creditNoteNumber)}
      bottomLeft={printed}
      footLines={[printed, "Credit note issued by the operational system; its statutory treatment is confirmed by the company's accountant."]}
      back={{ href: `/finance/credit-notes/${c.id}`, label: `Back to ${c.creditNoteNumber}` }}
      testId="credit-note-print"
    >
      <Parties
        blocks={[
          { label: "Customer", name: d.customer.name, lines: [d.customer.address] },
          { label: "References", lines: [`Invoice ${d.invoice.invoiceNumber ?? "—"}`, d.customerReturn ? `Customer return ${d.customerReturn.number}` : null] },
        ]}
      />
      <PrintTable cols={[{ head: "Reason" }, { head: "Amount", num: true }]} rows={[[`${d.reasonLabel}: ${c.reason}`, money(D(c.amount).minus(c.taxAmount).toString())]]} />
      <Totals
        rows={[
          ...(D(c.taxAmount).gt(0) ? [{ label: "Tax share", value: money(c.taxAmount) }] : []),
          { label: `Total credited (${c.currency})`, value: money(c.amount), grand: true },
        ]}
      />
      <Signatures items={[{ role: "Prepared by" }, { role: "Approved by" }, { role: "Received by (customer)" }]} />
    </PrintDocument>
  );
}
