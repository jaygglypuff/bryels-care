import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { fmtDate, fmtDateTime, fmtMoney, fmtQty } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getOrder, manilaToday } from "@/modules/sales";
import { orderCanShipFrom } from "@/modules/production";
import { EmptyState } from "@/ui/core";
import { LineName } from "@/ui/line-name";
import { Notes, Parties, PrintDocument, PrintTable, Signatures, Totals } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order confirmation" };

const CONFIRMED = ["confirmed", "allocated", "picking", "packed", "partially_shipped", "shipped", "invoiced"];

/**
 * ADR-131 (C-office problem 3): the printable order confirmation for the customer (browser print, ADR-026; frame,
 * ADR-147): what, how many, price, deliver by and "Can ship from". Needs `sales.sales_order.view`; prices only for
 * people who may see them.
 */
export default async function OrderConfirmationPrint({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.sales_order.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Printing an order confirmation needs customer order permissions.</EmptyState>
      </main>
    );
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let d: Awaited<ReturnType<typeof getOrder>>;
  try {
    d = await getOrder(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const o = d.order;
  if (!CONFIRMED.includes(o.status)) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="Not confirmed yet">An order confirmation can be printed once the order is confirmed.</EmptyState>
      </main>
    );
  }
  const ship = await orderCanShipFrom(ctx, o.id).catch(() => null);
  const shipText = !ship ? "—" : ship.date ? (ship.date === manilaToday() ? `${fmtDate(ship.date)} (in stock)` : fmtDate(ship.date)) : "To be confirmed";
  const lines = d.lines.filter((l) => new Decimal(l.qtyUnits).gt(0));
  const prices = d.total !== undefined;
  const money = (v: string | null | undefined) => (v ? fmtMoney(v, { currency: o.currency }) : "—");
  const ps = await printSettings(ctx, o.siteId);
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Order confirmation"
      number={o.orderNumber}
      idRows={[
        ["Order date", fmtDate(o.createdAt)],
        ["Your order no.", o.customerPoNumber],
        ["Deliver by", fmtDate(o.requestedDeliveryOn)],
      ]}
      marking={frameMarking({ state: "issued" })}
      qr={documentQr(o.orderNumber)}
      bottomLeft={printed}
      footLines={[printed]}
      back={{ href: `/sales/${o.id}`, label: `Back to ${o.orderNumber}` }}
      testId="order-confirmation-print"
    >
      <Parties
        blocks={[
          { label: "Customer", name: d.customer.name, lines: [o.shipToText ?? d.customer.shipToAddress] },
          { label: "Delivery", lines: [`Deliver by ${fmtDate(o.requestedDeliveryOn)}`, `Can ship from ${shipText}`] },
        ]}
      />
      <PrintTable
        testId="order-lines"
        cols={[{ head: "#", width: "7mm" }, { head: "Item" }, { head: "Quantity", num: true }, ...(prices ? [{ head: "Unit price", num: true }, { head: "Amount", num: true }] : [])]}
        rows={lines.map((l) => [l.lineNo, <LineName key="n" name={l.productName} code={l.sku} print />, fmtQty(l.qtyUnits, "pcs", 0), ...(prices ? [money(l.unitPrice), money(l.value)] : [])])}
      />
      {prices && <Totals rows={[{ label: `Total (${o.currency})`, value: money(d.total), grand: true }]} />}
      <Notes lines={["“Can ship from” is our best estimate today; we will tell you if it changes.", "Taxes and statutory wording follow the company's configured documents (validated by the accountant)."]} />
      <Signatures items={[{ role: "Prepared by" }, { role: "Conforme (customer)" }]} />
    </PrintDocument>
  );
}
