import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { DomainError } from "@/lib/errors";
import { fmtDate, fmtDateTime } from "@/lib/qty";
import { getPortalOrder, requirePortalContext } from "@/modules/portal";
import { Dl, LinkButton, PageHeader, cx } from "@/ui/core";
import { Callout, Panel } from "@/ui/kit";
import { Banner } from "@/ui/status";
import { PortalStatus, money, pcs } from "../../portal-ui";

export const metadata = { title: "Order" };

/** What happens next, in the customer's words, per internal state (ADR-139). */
const NEXT_STEP: Record<string, string> = {
  draft: "Bryel's Care is checking your order. You do not need to do anything. We call you if something must change.",
  submitted: "Bryel's Care is checking your order. You do not need to do anything.",
  pending_approval: "Bryel's Care is checking your order before it is confirmed. This can take a little while. You do not need to do anything.",
  confirmed: "Your order is confirmed. We prepare it for the delivery day.",
  allocated: "Your goods are set aside for you and being prepared.",
  picking: "Your goods are being taken from the shelf.",
  packed: "Your goods are packed and wait for the truck.",
  partially_shipped: "Part of your order is on its way. The rest follows.",
  shipped: "Your order is on its way. The delivery receipt is below.",
  invoiced: "Your order was delivered and invoiced. The invoice is below.",
  closed: "This order is done.",
  cancelled: "This order was cancelled. Questions? Ask your Bryel's Care sales contact.",
};

/** The four steps a customer sees (the internal machine has more states). */
const STEPS = ["Received", "Confirmed", "Being prepared", "On its way"] as const;
function stepOf(status: string): number {
  if (["draft", "submitted", "pending_approval"].includes(status)) return 0;
  if (status === "confirmed") return 1;
  if (["allocated", "picking", "packed"].includes(status)) return 2;
  return 3;
}

/** One order of the customer: where it is, what happens next, products at the agreed prices, deliveries and invoices. */
export default async function PortalOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ placed?: string }> }) {
  const ctx = await requirePortalContext();
  const { id } = await params;
  const { placed } = await searchParams;
  let o: Awaited<ReturnType<typeof getPortalOrder>>;
  try {
    o = await getPortalOrder(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  const step = stepOf(o.status);
  const cancelled = o.status === "cancelled";
  return (
    <>
      <PageHeader
        title={`Order ${o.orderNumber}`}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <PortalStatus status={o.status} label={o.statusLabel} /> placed {fmtDate(o.placedAt)}
            {o.fromPortal ? (o.placedByMe ? " by you, here" : " here") : " by our sales team"}
          </span>
        }
        actions={
          <>
            <LinkButton href="/portal/orders" variant="secondary">
              All orders
            </LinkButton>
            {o.canReorder && (
              <LinkButton href={`/portal/order?from=${o.id}`} variant="secondary">
                Order the same again
              </LinkButton>
            )}
          </>
        }
      />
      {placed && (
        <div className="mb-4" role="status">
          <Banner tone="ok" title={`Thank you. Order ${o.orderNumber} was sent to Bryel's Care.`}>
            {o.status === "confirmed" ? "It is confirmed. We prepare it for the delivery day." : "We are checking it now. This page shows when it is confirmed."}
          </Banner>
        </div>
      )}
      {NEXT_STEP[o.status] && !placed && (
        <Callout tone={cancelled ? "bad" : o.status === "pending_approval" ? "warn" : "next"} label="What happens next" testId="portal-next">
          {NEXT_STEP[o.status]}
        </Callout>
      )}
      {!cancelled && (
        <ol aria-label="Where your order is" className="mb-4 grid grid-cols-4 gap-1 rounded-[8px] border border-line bg-surface p-2 text-center text-[12px] sm:text-[13px]" data-testid="portal-steps">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={cx("flex flex-col items-center gap-1 rounded-[6px] px-1 py-1.5", i === step && "bg-[var(--nav-active-bg)] font-semibold text-fg", i < step && "text-fg-2", i > step && "text-muted")}>
              <span className={cx("flex size-6 items-center justify-center rounded-full border text-[12px]", i < step ? "border-primary bg-primary text-white" : i === step ? "border-primary text-primary-text" : "border-line-strong")} aria-hidden>
                {i < step ? <Check size={14} /> : i + 1}
              </span>
              <span>{label}</span>
              {i === step && <span className="sr-only">(now)</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Products" flush>
            <ul className="flex flex-col divide-y divide-line px-4">
              {o.lines.map((l) => (
                <li key={l.lineNo} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium">{l.name}</p>
                    {l.choicesWords && <p className="text-[13px] text-fg" data-testid="portal-line-choices">{l.choicesWords}</p>}
                    <p className="text-[12.5px] text-fg-2">
                      Code {l.sku}
                      {l.customerItemCode ? ` · your code ${l.customerItemCode}` : ""}
                    </p>
                  </div>
                  <div className="ml-auto text-right text-[13px] tabular">
                    <p className="font-medium">{money(l.lineTotal, o.currency)}</p>
                    <p className="text-[12.5px] text-fg-2">
                      {pcs(l.qty)} × {money(l.unitPrice, o.currency)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mx-4 mb-3 flex flex-col gap-1 border-t border-line pt-3 text-[13px] tabular">
              <div className="flex justify-between">
                <dt className="text-fg-2">Subtotal</dt>
                <dd>{money(o.subtotalAmount, o.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-2">Tax</dt>
                <dd>{money(o.taxAmount, o.currency)}</dd>
              </div>
              <div className="flex justify-between text-[15px] font-semibold">
                <dt>Total</dt>
                <dd>{money(o.totalAmount, o.currency)}</dd>
              </div>
            </dl>
          </Panel>
          <Panel title="Deliveries" flush>
            {o.shipments.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-fg-2">Nothing sent yet. When the goods leave our warehouse, the delivery receipt shows here.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line px-4">
                {o.shipments.map((s, i) => (
                  <li key={s.shipmentNumber ?? i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium">{s.deliveryReceiptNumber ? `Delivery receipt ${s.deliveryReceiptNumber}` : "Delivery"}</p>
                      <p className="text-[12.5px] text-fg-2">
                        {s.deliveredAt ? `Delivered ${fmtDateTime(s.deliveredAt)}` : `Left our warehouse ${fmtDateTime(s.dispatchedAt)}`}
                        {s.carrier ? ` · ${s.carrier}` : ""}
                        {s.trackingNumber ? ` · tracking ${s.trackingNumber}` : ""}
                      </p>
                    </div>
                    {s.documentHref && (
                      <Link href={s.documentHref} className="inline-flex min-h-[44px] items-center font-medium text-primary-text hover:underline">
                        Open the delivery receipt
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {o.invoices.length > 0 && (
            <Panel title="Invoices" testId="portal-order-invoices" flush>
              <ul className="flex flex-col divide-y divide-line px-4">
                {o.invoices.map((inv) => (
                  <li key={inv.number} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]">
                    <span>
                      <span className="font-medium">Invoice {inv.number}</span>
                      <span className="block text-[12.5px] text-fg-2">{inv.paid ? "Paid" : `Pay by ${fmtDate(inv.dueDate)}`}</span>
                    </span>
                    <Link href={inv.href} className="inline-flex min-h-[44px] items-center font-medium text-primary-text hover:underline">
                      Open the invoice
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Details" flush>
            <div className="px-4 py-3">
              <Dl
                items={[
                  ["Deliver by", fmtDate(o.requestedDeliveryOn)],
                  ["Your PO", o.customerPoNumber ?? "—"],
                  ["Deliver to", o.shipTo ?? "—"],
                ]}
              />
            </div>
          </Panel>
          <Panel title="What happened" flush>
            <ol className="flex flex-col gap-2 px-4 py-3 text-[13px]">
              {o.timeline.map((t, i) => (
                <li key={`${t.label}-${i}`} className="border-l-2 border-line-strong pl-3">
                  <span className="font-medium">{t.label}</span>
                  <span className="block text-[12.5px] text-fg-2">{fmtDateTime(t.at)}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </>
  );
}
