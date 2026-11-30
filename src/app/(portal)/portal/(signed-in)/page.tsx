import Link from "next/link";
import { fmtDate } from "@/lib/qty";
import { PORTAL_ROLE_BUNDLES, listPortalDocuments, listPortalOrders, listPortalProductRequests, requirePortalContext } from "@/modules/portal";
import { EmptyState, LinkButton, PageHeader } from "@/ui/core";
import { Callout, KpiTile, Panel, PanelLink, PanelRow } from "@/ui/kit";
import { PortalStatus, money } from "./portal-ui";

export const metadata = { title: "Customer portal" };

const OPEN = new Set(["draft", "submitted", "pending_approval", "confirmed", "allocated", "picking", "packed", "partially_shipped"]);
const REVIEW = new Set(["draft", "submitted", "pending_approval"]);

/**
 * Portal home (ADR-139): who is signed in and what they may do, three tiles (open orders, being checked, still to pay),
 * how ordering works in three steps, the latest orders and papers. A viewer is told plainly that ordering is for the
 * buyers of the company.
 */
export default async function PortalHome() {
  const ctx = await requirePortalContext();
  const canOrder = ctx.can("portal.order.create") && ctx.can("portal.catalog.view");
  const orders = ctx.can("portal.order.view") ? await listPortalOrders(ctx, { limit: 50 }) : [];
  const allDocs = ctx.can("portal.document.view") || ctx.can("portal.quote.view") ? await listPortalDocuments(ctx) : [];
  const docs = allDocs.filter((d) => d.kind !== "statement").slice(0, 5);
  const statement = allDocs.find((d) => d.kind === "statement");
  const open = orders.filter((o) => OPEN.has(o.status));
  const review = orders.filter((o) => REVIEW.has(o.status));
  const last = orders.find((o) => o.lineCount > 0);
  const role = PORTAL_ROLE_BUNDLES[ctx.portalRole];
  // ADR-145: open new product requests (and whether one waits for the customer's answer).
  const requests = ctx.can("portal.product_request.view") ? await listPortalProductRequests(ctx, { limit: 50 }) : [];
  const openRequests = requests.filter((r) => !["done", "declined", "withdrawn"].includes(r.status));
  return (
    <>
      <PageHeader
        title={ctx.customerName}
        subtitle={`Signed in as ${ctx.displayName} · ${canOrder ? "you can order and see everything" : "you can see orders and papers (you cannot order)"}`}
        actions={
          canOrder ? (
            <>
              {last && (
                <LinkButton href={`/portal/order?from=${last.id}`} variant="secondary">
                  Order {last.orderNumber} again
                </LinkButton>
              )}
              <LinkButton href="/portal/order" variant="primary">
                Place an order
              </LinkButton>
            </>
          ) : null
        }
      />
      {!canOrder && (
        <Callout tone="info" label="What you can do" testId="viewer-note">
          Your access is <span className="font-semibold">{role.name}</span>: you can see your company&apos;s orders and papers. To place orders, ask your Bryel&apos;s Care sales contact to give you
          Buyer access.
        </Callout>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiTile label="Open orders" value={open.length} sub={open.length ? "Not delivered yet" : "Nothing on the way"} href="/portal/orders" testId="tile-open" />
        <KpiTile label="Being checked" value={review.length} sub={review.length ? "Bryel's Care checks these first" : "Nothing waiting"} attention={review.length > 0} href="/portal/orders" testId="tile-review" />
        <div className="col-span-2 sm:col-span-1">
          <KpiTile
            label="Still to pay"
            value={statement?.amountText ?? "Nothing"}
            sub={statement ? "Open the statement of account" : "No invoices yet"}
            href={statement?.href ?? "/portal/documents"}
            testId="tile-pay"
          />
        </div>
      </div>
      {ctx.can("portal.product_request.view") && (
        <Callout
          tone={requests.some((r) => r.status === "price_offer_sent" || r.status === "sample_sent") ? "warn" : "info"}
          label="New product"
          testId="home-npr"
          action={<LinkButton href={ctx.can("portal.product_request.create") && openRequests.length === 0 ? "/portal/new-product/ask" : "/portal/new-product"} variant="secondary" size="sm">{ctx.can("portal.product_request.create") && openRequests.length === 0 ? "Ask for a new product" : "See the requests"}</LinkButton>}
        >
          {openRequests.length === 0
            ? "Need a soap, lotion or cream we do not make for you yet? Ask for a new product."
            : `${openRequests.length} new product request${openRequests.length === 1 ? "" : "s"} open${requests.some((r) => r.status === "price_offer_sent" || r.status === "sample_sent") ? ": one waits for your answer" : ""}.`}
        </Callout>
      )}
      {canOrder && orders.length < 3 && (
        <Panel title="How ordering works" className="mb-4" testId="how-it-works" flush>
          <ol className="grid gap-3 px-4 py-3 text-[14px] sm:grid-cols-3">
            <li>
              <span className="font-semibold">1. Place an order.</span> Type how many pieces you need and the day you need them. Your agreed prices are already there.
            </li>
            <li>
              <span className="font-semibold">2. We check it.</span> Bryel&apos;s Care checks every order. Most are confirmed at once; some wait a little while we look.
            </li>
            <li>
              <span className="font-semibold">3. We deliver.</span> Follow it under My orders. The delivery receipt and the invoice appear under Documents.
            </li>
          </ol>
        </Panel>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Panel title="Latest orders" action={<PanelLink href="/portal/orders">All orders</PanelLink>} flush>
          {orders.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No orders yet" action={canOrder ? <LinkButton href="/portal/order">Place your first order</LinkButton> : undefined}>
                Orders you place here, and orders our sales team enters for you, show here.
              </EmptyState>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-line" aria-label="Latest orders">
              {orders.slice(0, 5).map((o) => (
                <PanelRow
                  key={o.id}
                  href={`/portal/orders/${o.id}`}
                  title={o.orderNumber}
                  meta={`Deliver by ${fmtDate(o.requestedDeliveryOn)} · ${money(o.totalAmount, o.currency)}`}
                  aside={<PortalStatus status={o.status} label={o.statusLabel} />}
                />
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Latest documents" action={<PanelLink href="/portal/documents">All documents</PanelLink>} flush>
          {docs.length === 0 ? (
            <p className="px-4 py-3 text-[13px] text-fg-2">No documents yet. The delivery receipt shows when an order leaves our warehouse; the invoice after that.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {docs.map((d) => (
                <li key={`${d.kind}:${d.id}`} className="px-4 py-2.5">
                  <Link href={d.href} className="font-medium text-primary-text hover:underline">
                    {d.title}
                  </Link>
                  <span className="block text-[12.5px] text-fg-2">
                    {fmtDate(d.date)}
                    {d.statusLabel ? ` · ${d.statusLabel}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
