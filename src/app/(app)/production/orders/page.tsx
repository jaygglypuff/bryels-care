import Link from "next/link";
import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { listProductionOrderBoard, listProductionOrders, myFloorTasks, PRODUCTION_ORDER_LABEL, type ProductionOrderRow } from "@/modules/production";
import { Hourglass } from "lucide-react";
import { EmptyState, LinkButton, PageHeader, cx } from "@/ui/core";
import { CellCode, CellMeta, DataTable, ListToolbar, TableFooter, Tabs, ToolbarSearch, readSort, sortRows, type Column } from "@/ui/kit";
import { FilterSelect } from "@/ui/kit-client";
import { Help } from "@/ui/help/help";
import { Forbidden } from "../../forbidden";
import { TaskCards } from "../task-cards";
import { ActionButton, NeededBy, OrderStatusChip, OrderWarning } from "./parts";
import { PageIntro } from "@/ui/guide";

export const metadata: Metadata = { title: "Production orders" };
export const dynamic = "force-dynamic";

/** Status tabs (ADR-080 §1, ADR-136): Open first, then the five statuses, then Failed, Cancelled and All. */
const MAIN_FILTERS: [string, string][] = [
  ["open", "Open"],
  ["draft", PRODUCTION_ORDER_LABEL.draft],
  ["approved", PRODUCTION_ORDER_LABEL.approved],
  ["in_progress", PRODUCTION_ORDER_LABEL.in_progress],
  ["quality_check", PRODUCTION_ORDER_LABEL.quality_check],
  ["done", PRODUCTION_ORDER_LABEL.done],
];
const MORE_FILTERS: [string, string][] = [
  ["failed", PRODUCTION_ORDER_LABEL.failed],
  ["cancelled", PRODUCTION_ORDER_LABEL.cancelled],
  ["all", "All"],
];

/** One order as a card: the board's columns and phones (ADR-136: desktop lists are a table, OrderTable below). */
function OrderCard({ r }: { r: ProductionOrderRow }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 bg-surface p-4">
      {/* QA6 P-15 (ADR-141): the name, the pieces and the order number all open the order (a tap on the number did nothing). */}
      <Link href={`/production/orders/${r.id}`} className="block min-w-0 hover:text-primary-text" data-testid="order-card-link">
        <p className="text-[16px] font-semibold leading-snug">{r.productName}</p>
        <p className="text-[14px] text-fg-2">
          <span className="font-medium text-fg">{r.piecesText}</span>
          {r.piecesWord === "made" ? " made" : ""}
          <span className="ml-2 font-mono text-[12px] text-muted">{r.number}</span>
        </p>
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <OrderStatusChip status={r.status} label={r.statusLabel} subtitle={r.subtitle} warn={r.warn} />
        <OrderWarning text={r.warning} />
        {r.batchesNote && <span className="text-[13px] text-muted">{r.batchesNote}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <NeededBy date={r.neededBy} late={r.late} />
        <span className="text-[13px] text-muted" data-testid="made-for">{r.madeFor}</span>
        {/* ADR-082: who makes it */}
        <span className={cx("text-[13px]", r.assignedToMe ? "font-medium text-primary-text" : "text-fg-2")}>{whoMakes(r)}</span>
      </div>
      <div className="mt-auto pt-1">
        <ActionButton a={r.nextAction} size="md" />
        {r.nextAction.kind === "none" && (
          <Link href={`/production/orders/${r.id}`} className="text-[14px] font-medium text-primary-text hover:underline">
            Open
          </Link>
        )}
      </div>
    </div>
  );
}

/** ADR-082: who makes it, in words. */
const whoMakes = (r: ProductionOrderRow) => (r.assignedToMe ? "Assigned to you" : r.assigneeName ? `Assigned to ${r.assigneeName}` : "Anyone can take it");

/** The next action in a table cell: a small button, or one line of who or what we wait for (the order page names the people). */
function NextCell({ r }: { r: ProductionOrderRow }) {
  const a = r.nextAction;
  if (a.kind === "link")
    return (
      <LinkButton href={a.href} variant="secondary" size="sm">
        {a.label}
      </LinkButton>
    );
  if (a.kind === "wait")
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2">
        <Hourglass size={13} aria-hidden className="shrink-0" /> {a.title}
      </span>
    );
  return <span className="text-[13px] text-muted">—</span>;
}

const COLUMNS: Column<ProductionOrderRow>[] = [
  { key: "product", header: "Product", sortable: true, primary: true, cell: (r) => <>{r.productName}<CellMeta>{r.piecesText}{r.piecesWord === "made" ? " made" : ""}{r.batchesNote ? ` · ${r.batchesNote}` : ""}</CellMeta></> },
  { key: "number", header: "Order", sortable: true, cell: (r) => <CellCode>{r.number}</CellCode> },
  { key: "status", header: "Status", cell: (r) => <span className="inline-flex flex-wrap items-center gap-1"><OrderStatusChip status={r.status} label={r.statusLabel} subtitle={r.subtitle} warn={r.warn} /><OrderWarning text={r.warning} /></span> },
  { key: "needed", header: "Needed by", sortable: true, cell: (r) => <>{r.neededBy ? <NeededBy date={r.neededBy} late={r.late} /> : <span className="text-muted">—</span>}<CellMeta>{r.madeFor}</CellMeta></> },
  { key: "who", header: "Who makes it", hideBelow: "xl", cell: (r) => <span className={cx("text-[13px]", r.assignedToMe ? "font-medium text-primary-text" : "text-fg-2")}>{whoMakes(r)}</span> },
  { key: "next", header: "Next", cell: (r) => <NextCell r={r} /> },
];

/** Production orders (ADR-074, ADR-080): one card per order with status v2, pieces, needed-by and one next-action button. iPad-first: cards, no wide table. */
export default async function ProductionOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; view?: string; mine?: string; sort?: string; dir?: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("production.work_order.view")) return <Forbidden what="production orders" permission="production.work_order.view" />;
  const sp = await searchParams;
  const status = sp.status ?? "open";
  const canCreate = ctx.can("production.work_order.create");
  const operator = !canCreate && !ctx.can("production.work_order.approve");
  const board = sp.view === "board" && !operator;
  // ADR-082: operators see their own orders and the unassigned ones unless they ask for all.
  const mine = sp.mine === "1" || (operator && sp.mine !== "0");
  // UX review: operators never see drafts or orders waiting for approval; there is nothing for them to do there.
  const rows = board ? [] : (await listProductionOrders(ctx, { status, q: sp.q, mine })).filter((r) => !operator || r.status !== "draft");
  const columns = board ? await listProductionOrderBoard(ctx) : [];
  // UX review "To do now": the same task cards as Home (batches with or without an order), first.
  const tasks = operator && !board && ctx.can("production.batch.view") ? await myFloorTasks(ctx) : null;
  const filters = [...(operator ? MAIN_FILTERS.filter(([k]) => k !== "draft") : MAIN_FILTERS), ...MORE_FILTERS];
  const sort = readSort(sp, ["product", "number", "needed"], { key: "", dir: "asc" });
  const sorted =
    sort.key === "product" ? sortRows(rows, sort.dir, (r) => r.productName)
    : sort.key === "number" ? sortRows(rows, sort.dir, (r) => r.number)
    : sort.key === "needed" ? sortRows(rows, sort.dir, (r) => r.neededBy)
    : rows;
  /** The list's address with one thing changed (status, words, whose, sort). */
  const listHref = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = { status: status === "open" ? undefined : status, q: sp.q || undefined, mine: mine !== operator ? (mine ? "1" : "0") : undefined, sort: sort.key || undefined, dir: sort.key ? sort.dir : undefined };
    for (const [k, v] of Object.entries({ ...cur, ...over })) if (v && !(k === "status" && v === "open")) p.set(k, v);
    const qs = p.toString();
    return qs ? `/production/orders?${qs}` : "/production/orders";
  };
  return (
    <div>
      <PageHeader
        title={operator ? "My work" : "Production orders"}
        subtitle={board ? ctx.currentSite.name : `${ctx.currentSite.name} · ${rows.length} ${rows.length === 1 ? "order" : "orders"}`}
        actions={
          <>
            <Help screen="production.production_order" />
            {!operator && (
              <LinkButton href={board ? "/production/orders" : "/production/orders?view=board"} variant="secondary">
                {board ? "List" : "Board"}
              </LinkButton>
            )}
            {canCreate && <LinkButton href="/production/orders/new" variant="cta">New production order</LinkButton>}
          </>
        }
      />
      <PageIntro>{operator ? "The batches you make: open one to see the next step." : "Every production order, from draft to done. Open one to see what happens next."}</PageIntro>
      {board ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {columns.map((c) => (
            <section key={c.key} className="min-w-0 rounded-[8px] border border-line bg-surface-2 p-2.5" aria-label={c.label}>
              <h2 className="mb-2 px-1.5 text-[14px] font-semibold">
                {c.label} <span className="font-normal text-muted">({c.rows.length})</span>
              </h2>
              {c.rows.length === 0 && <p className="px-1.5 pb-2 text-[13px] text-muted">Nothing here.</p>}
              {"groups" in c && c.groups
                ? c.groups.map((g) =>
                    g.rows.length > 0 ? (
                      <div key={g.label} className="mb-2">
                        <h3 className="mb-1.5 px-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted">{g.label}</h3>
                        <div className="space-y-2">{g.rows.map((r) => <div key={r.id} className="overflow-hidden rounded-[8px] border border-line"><OrderCard r={r} /></div>)}</div>
                      </div>
                    ) : null,
                  )
                : <div className="space-y-2">{c.rows.map((r) => <div key={r.id} className="overflow-hidden rounded-[8px] border border-line"><OrderCard r={r} /></div>)}</div>}
            </section>
          ))}
        </div>
      ) : (
        <>
          {tasks && (
            <section aria-labelledby="todo-now-h" className="mb-6">
              <h2 id="todo-now-h" className="mb-2.5 text-[16px] font-semibold text-fg">To do now</h2>
              <TaskCards tasks={tasks} empty={<EmptyState title="Nothing for you right now.">Your supervisor plans the next batch.</EmptyState>} />
            </section>
          )}
          {operator && <h2 className="mb-2.5 text-[16px] font-semibold text-fg">My orders</h2>}
          {/* ADR-136: one toolbar: status tabs, the search box and "whose orders" as a dropdown (were three rows of pills). */}
          <ListToolbar
            tabs={<Tabs bare label="Filter by status" active={status} items={filters.map(([k, label]) => ({ key: k, label, href: listHref({ status: k }) }))} />}
          >
            <ToolbarSearch action="/production/orders" keep={{ status, mine: mine !== operator ? (mine ? "1" : "0") : undefined }} defaultValue={sp.q ?? ""} placeholder="Order number or product" label="Search production orders" clearHref={listHref({ q: undefined })} />
            <FilterSelect
              id="whose-orders"
              label="Whose orders"
              value={mine ? "1" : "0"}
              options={[
                { value: "1", label: operator ? "Mine and open" : "Mine and unassigned", href: listHref({ mine: "1" }) },
                { value: "0", label: "Everyone's", href: listHref({ mine: "0" }) },
              ]}
            />
          </ListToolbar>
          {rows.length === 0 ? (
            status === "open" && !sp.q ? (
              operator ? (
                <EmptyState title="No orders for you right now">Orders assigned to you, and approved orders nobody has taken yet, appear here.</EmptyState>
              ) : (
                <EmptyState title="No production orders yet" action={canCreate ? <LinkButton href="/production/orders/new">New order</LinkButton> : undefined}>
                  A production order says what to make, how many and by when. Approve it, make it, write each day, and finish it.
                </EmptyState>
              )
            ) : (
              <EmptyState title="No orders here" action={<LinkButton href="/production/orders" variant="secondary">Show all open</LinkButton>}>
                No production order matches this filter.
              </EmptyState>
            )
          ) : (
            <DataTable
              label="Production orders"
              testId="production-orders"
              rows={sorted}
              columns={COLUMNS}
              rowKey={(r) => r.id}
              rowHref={(r) => `/production/orders/${r.id}`}
              rowTone={(r) => (r.late ? "bad" : r.warn ? "warn" : null)}
              sort={{ key: sort.key, dir: sort.dir, href: (key, dir) => listHref({ sort: key, dir }) }}
              mobile={(r) => <OrderCard r={r} />}
              footer={<TableFooter count={rows.length} noun={["order", "orders"]} note={rows.length >= 300 ? "the newest 300; search or choose a status to see others" : undefined} />}
            />
          )}
        </>
      )}
    </div>
  );
}
