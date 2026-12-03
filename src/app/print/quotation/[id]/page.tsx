import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { D, fmtDate, fmtDateTime, fmtMoney, fmtQty } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getQuote } from "@/modules/sales";
import { EmptyState } from "@/ui/core";
import { LineName } from "@/ui/line-name";
import { Notes, Parties, PrintDocument, PrintTable, Signatures, Totals, PrintNothingYet } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quotation" };

/**
 * Printable quotation (US-4-04, browser print per ADR-026, frame per ADR-147). Needs prices: sales.quote.view +
 * sales.price_list.view. Printed once issued (sent, accepted, converted).
 */
export default async function QuotationPrint({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.quote.view") || !ctx.can("sales.price_list.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Printing a quotation needs quotation and price permissions.</EmptyState>
      </main>
    );
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d: Awaited<ReturnType<typeof getQuote>>;
  try {
    d = await getQuote(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const q = d.quote;
  if (!["sent", "accepted", "converted"].includes(q.status)) {
    return (
      <PrintNothingYet title="Not issued yet" back={{ href: "/dashboard", label: "Back" }}>
        A quotation can be printed once it is issued (sent).
      </PrintNothingYet>
    );
  }
  const ps = await printSettings(ctx, q.siteId);
  const money = (v: string | null | undefined) => fmtMoney(v, { currency: q.currency });
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Quotation"
      number={q.quoteNumber}
      idRows={[
        ["Date", fmtDate(q.sentAt ?? q.createdAt)],
        ["Valid until", fmtDate(q.validUntil)],
      ]}
      marking={frameMarking({ state: "issued" })}
      qr={documentQr(q.quoteNumber)}
      bottomLeft={printed}
      footLines={[printed]}
      back={{ href: `/sales/quotations/${q.id}`, label: `Back to ${q.quoteNumber}` }}
      testId="quotation-print"
    >
      <Parties
        blocks={[
          { label: "Prepared for", name: d.customer.name, lines: [d.shipTo?.text ?? d.customer.shipToAddress, d.customer.contactName ? `Attention: ${d.customer.contactName}` : null] },
          { label: "Offer", lines: [`Prices in ${q.currency}`, `Valid until ${fmtDate(q.validUntil)}`] },
        ]}
      />
      <PrintTable
        testId="quote-lines"
        cols={[{ head: "#", width: "7mm" }, { head: "Item" }, { head: "Quantity", num: true }, { head: "Unit price", num: true }, { head: "Amount", num: true }]}
        rows={d.lines.map((l) => [l.lineNo, <LineName key="n" name={l.productName} code={l.sku} print />, fmtQty(l.qtyUnits, "pcs", 0), money(l.unitAmount), money(l.value)])}
      />
      <Totals
        rows={[
          { label: "Subtotal", value: money(q.subtotalAmount) },
          ...(q.taxAmount && D(q.taxAmount).gt(0) ? [{ label: "Tax", value: money(q.taxAmount) }] : []),
          { label: `Total (${q.currency})`, value: money(q.totalAmount), grand: true },
        ]}
      />
      <Notes lines={[q.notesCustomer, "Delivery terms, taxes and statutory wording follow the company's configured documents (validated by the accountant)."]} />
      <Signatures items={[{ role: "Prepared by" }, { role: "Conforme (customer)" }]} />
    </PrintDocument>
  );
}
