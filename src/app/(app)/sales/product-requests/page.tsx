import { requireContext } from "@/lib/auth/context";
import { fmtDate } from "@/lib/qty";
import { PRODUCT_REQUEST_KIND_LABEL, listProductRequests, type ProductRequestKind } from "@/modules/sales";
import { EmptyState, LinkButton, PageHeader } from "@/ui/core";
import { PageIntro } from "@/ui/guide";
import { Help } from "@/ui/help/help";
import { FilterTabs, PlainList, PlainRow } from "@/ui/plain-list";
import { StatusChip } from "@/ui/status";
import { ToolbarSearch } from "@/ui/kit";
import { Forbidden } from "../../forbidden";

export const dynamic = "force-dynamic";
export const metadata = { title: "New product requests" };

const FILTERS = [
  ["open", "Not finished"],
  ["new", "New"],
  ["sample_being_made", "Sample to make"],
  ["finished", "Finished"],
  ["all", "All"],
] as const;

/** ADR-145: every new product request at the person's sites (from the portal and entered by sales). */
export default async function ProductRequestsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.product_request.view")) return <Forbidden what="new product requests" permission="sales.product_request.view" />;
  const { status = "open", q } = await searchParams;
  const rows = await listProductRequests(ctx, { status, q });
  const canCreate = ctx.can("sales.product_request.create");
  return (
    <>
      <PageHeader
        title="New product requests"
        actions={
          <>
            {canCreate ? <LinkButton href="/sales/product-requests/new" variant="cta">New product request</LinkButton> : undefined}
            <Help screen="sales.product_request" />
          </>
        }
      />
      <PageIntro>This screen is for products a customer asks for that we do not make yet: sales offers a price, production makes a sample, QA signs the checks, and the product is set up.</PageIntro>
      <FilterTabs label="Filter new product requests" active={status} tabs={FILTERS.map(([v, label]) => [v, label, `/sales/product-requests?status=${v}`] as const)} />
      <div className="mb-3">
        <ToolbarSearch action="/sales/product-requests" defaultValue={q} placeholder="Customer, name or NPR number" label="Search new product requests" keep={{ status }} clearHref={`/sales/product-requests?status=${status}`} />
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No new product requests here" action={canCreate ? <LinkButton href="/sales/product-requests/new">New product request</LinkButton> : undefined}>
          Customers ask in the customer portal (New product). When a customer asks you by phone or email, tap New product request.
        </EmptyState>
      ) : (
        <PlainList label="New product requests" head={{ title: "Customer and product", status: "Status", facts: "Details", aside: "Asked" }}>
          {rows.map((r) => (
            <PlainRow
              key={r.id}
              href={`/sales/product-requests/${r.id}`}
              testId="npr-row"
              title={`${r.customerName}: ${r.title}`}
              code={r.requestNumber}
              tone={r.status === "new" || r.customerWroteLast ? "warn" : undefined}
              status={<StatusChip status={r.status} kind="product_request" />}
              facts={
                <>
                  {r.productKind === "other" ? (r.kindOther ?? "Other") : PRODUCT_REQUEST_KIND_LABEL[r.productKind as ProductRequestKind]} · {r.qtyPieces.toLocaleString("en-PH")} pcs
                  {r.wantedBy ? ` · wanted by ${fmtDate(r.wantedBy)}` : ""}
                  {r.origin === "staff" ? " · entered by sales" : " · from the portal"}
                  {r.customerWroteLast ? " · the customer wrote last" : ""}
                </>
              }
              aside={fmtDate(r.createdAt)}
            />
          ))}
        </PlainList>
      )}
    </>
  );
}
