import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { D, fmtDate, fmtDateTime, fmtMoney, fmtQty } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getInvoice } from "@/modules/finance";
import { EmptyState } from "@/ui/core";
import { LineName } from "@/ui/line-name";
import { Notes, Parties, PrintDocument, PrintTable, Signatures, Totals, PrintNothingYet } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoice" };

/**
 * Printable invoice (US-6-10, browser print per ADR-026, frame per ADR-147). Printed only once issued: the posted
 * lines and amounts are immutable, so every print shows the same figures. Titled "Billing invoice" and marked with the
 * copy notice until the accountant confirms whether this document is the official tax invoice (A-FIN-28, A-PRINT-03).
 */
export default async function InvoicePrint({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("finance.invoice.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Printing an invoice needs the invoice view permission.</EmptyState>
      </main>
    );
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d: Awaited<ReturnType<typeof getInvoice>>;
  try {
    d = await getInvoice(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const i = d.invoice;
  if (!i.invoiceNumber) {
    return (
      <PrintNothingYet title="Not issued yet" back={{ href: "/dashboard", label: "Back" }}>
        An invoice can be printed once it is issued (numbered and posted).
      </PrintNothingYet>
    );
  }
  const ps = await printSettings(ctx, i.siteId);
  const money = (v: string | null | undefined) => fmtMoney(v, { currency: i.currency });
  const settled = D(i.paidAmount).plus(i.creditedAmount);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Billing invoice"
      number={i.invoiceNumber}
      idRows={[
        ["Date", fmtDate(i.issueDate)],
        ["Due", fmtDate(i.dueDate)],
        ["Terms", i.paymentTermsDays !== null ? `${i.paymentTermsDays} days` : null],
      ]}
      marking={frameMarking({ state: i.status === "voided" ? "void" : "issued", money: true, copyNotice: ps.copyNotice })}
      qr={documentQr(i.invoiceNumber)}
      bottomLeft={printedLine(fmtDateTime(new Date()), ctx.displayName)}
      footLines={[printedLine(fmtDateTime(new Date()), ctx.displayName), "Taxes follow the rates configured by the company's accountant."]}
      back={{ href: `/finance/invoices/${i.id}`, label: `Back to ${i.invoiceNumber}` }}
      testId="invoice-print"
    >
      <Parties
        blocks={[
          { label: "Bill to", name: d.customer.name, lines: [i.billToText, d.customer.taxIdentifier ? `TIN ${d.customer.taxIdentifier}` : null] },
          { label: "References", lines: [`Customer order ${d.order.orderNumber}`, i.customerPoNumber ? `Your PO ${i.customerPoNumber}` : null, d.shipment.drNumber ? `Delivery receipt ${d.shipment.drNumber}` : null] },
        ]}
      />
      <PrintTable
        testId="invoice-lines"
        cols={[{ head: "#", width: "7mm" }, { head: "Item" }, { head: "Quantity", num: true }, { head: "Unit price", num: true }, { head: "Tax", num: true }, { head: "Amount", num: true }]}
        rows={d.lines.map((l) => [l.lineNo, <LineName key="n" description={l.description} print />, fmtQty(l.qty, l.uom, 0), money(l.unitAmount), l.taxCode ? `${D(l.taxRatePct ?? 0).toString()} %` : "—", money(l.lineAmount)])}
      />
      <Totals
        rows={[
          { label: "Subtotal", value: money(i.subtotalAmount) },
          ...(D(i.taxAmount).gt(0) ? [{ label: "Tax", value: money(i.taxAmount) }] : []),
          { label: `Total (${i.currency})`, value: money(i.totalAmount), grand: true },
          ...(settled.gt(0) ? [{ label: "Paid and credited", value: money(settled.toString()) }, { label: "Still to pay", value: money(D(i.totalAmount).minus(settled).toString()) }] : []),
        ]}
      />
      <Notes lines={[i.notes]} />
      <Signatures items={[{ role: "Prepared by" }, { role: "Approved by" }, { role: "Received by (customer)" }]} />
    </PrintDocument>
  );
}
