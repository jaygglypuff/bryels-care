import { fmtDate } from "@/lib/qty";
import { listPortalProductRequests, requirePortalContext } from "@/modules/portal";
import { EmptyState, LinkButton, PageHeader } from "@/ui/core";
import { CellMeta, DataTable, MobileRow, Panel } from "@/ui/kit";
import { Banner, StatusChip } from "@/ui/status";

export const metadata = { title: "New product" };

/**
 * ADR-145 "Ask for a new product": the company's requests (both roles) and, for Buyers, the button to ask. A request
 * Bryel's Care wrote for the customer (phone, email) is in the same list.
 */
export default async function PortalNewProductPage() {
  const ctx = await requirePortalContext();
  if (!ctx.can("portal.product_request.view")) {
    return (
      <>
        <PageHeader title="New product" />
        <Banner tone="info" title="Your access does not show new product requests">Ask your Bryel&apos;s Care sales contact.</Banner>
      </>
    );
  }
  const canAsk = ctx.can("portal.product_request.create");
  const rows = await listPortalProductRequests(ctx);
  const href = (r: (typeof rows)[number]) => `/portal/new-product/${r.id}`;
  return (
    <>
      <PageHeader
        title="New product"
        subtitle="Need a soap, lotion or cream we do not make for you yet? Ask here. We send you a price offer, make a sample, and set up the product."
        actions={canAsk ? <LinkButton href="/portal/new-product/ask" variant="cta">Ask for a new product</LinkButton> : null}
      />
      {!canAsk && (
        <div className="mb-4">
          <Banner tone="info" title="You can see the requests, not ask">
            Your access is Viewer. To ask for a new product, ask your Bryel&apos;s Care sales contact to give you Buyer access.
          </Banner>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title="No requests yet" action={canAsk ? <LinkButton href="/portal/new-product/ask">Ask for a new product</LinkButton> : undefined}>
          When you ask for a new product it shows here with where it is: we look at it, price offer, sample, product ready.
        </EmptyState>
      ) : (
        <DataTable
          rows={rows}
          label="Your new product requests"
          rowKey={(r) => r.id}
          rowHref={href}
          rowTestId="portal-npr-row"
          minWidth={560}
          footer={`${rows.length} request${rows.length === 1 ? "" : "s"}`}
          columns={[
            { key: "what", header: "Request", primary: true, cell: (r) => (<>{r.title}<CellMeta>{r.requestNumber} · {r.kindLabel}</CellMeta></>) },
            { key: "asked", header: "Asked", cell: (r) => (<>{fmtDate(r.createdAt)}<CellMeta>{r.byUs ? "by our sales team" : "here"}</CellMeta></>) },
            { key: "qty", header: "Pieces", align: "right", cell: (r) => r.qtyPieces.toLocaleString("en-PH") },
            { key: "status", header: "Where it is", cell: (r) => <StatusChip status={r.status} kind="product_request_customer" /> },
          ]}
          mobile={(r) => <MobileRow href={href(r)} title={r.title} status={<StatusChip status={r.status} kind="product_request_customer" />} meta={`${r.requestNumber} · ${r.qtyPieces.toLocaleString("en-PH")} pcs · asked ${fmtDate(r.createdAt)}`} />}
        />
      )}
      {canAsk && rows.length < 3 && (
        <Panel title="How it works" className="mt-4" flush testId="npr-how">
          <ol className="grid gap-3 px-4 py-3 text-[14px] sm:grid-cols-4">
            <li><span className="font-semibold">1. Ask.</span> Tell us what you need, how many and by when.</li>
            <li><span className="font-semibold">2. Price offer.</span> We send you the price per piece, the minimum and how long it takes.</li>
            <li><span className="font-semibold">3. Sample.</span> Say yes and we make a sample. Tell us if it is OK or what to change.</li>
            <li><span className="font-semibold">4. Ready.</span> We set up the product and its checks. Then you can order it.</li>
          </ol>
        </Panel>
      )}
    </>
  );
}
