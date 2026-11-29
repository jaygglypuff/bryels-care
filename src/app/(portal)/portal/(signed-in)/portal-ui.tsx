import type { ReactNode } from "react";
import { portalStatusTone, type PortalOrderRow } from "@/modules/portal";
import { fmtDate, fmtMoney } from "@/lib/qty";
import { Chip } from "@/ui/status";
import { CellMeta, DataTable, MobileRow } from "@/ui/kit";

/** Customer-facing order status (a square badge with words; never colour alone). */
export function PortalStatus({ status, label }: { status: string; label: string }) {
  return <Chip tone={portalStatusTone(status)}>{label}</Chip>;
}

/** "₱51,600.00" from a decimal string: the one money format (ADR-143 R6, fmtMoney); other currencies keep their code. */
export function money(value: string, currency = "PHP") {
  return fmtMoney(value, { currency });
}

export function pcs(qty: string) {
  return `${qty.replace(/\B(?=(\d{3})+(?!\d))/g, ",")} pcs`;
}

/**
 * The customer's orders (ADR-136 list pattern, ADR-139): a table on a computer (order, placed, deliver by, status,
 * total; the whole row opens the order), one row per order on a phone (no sideways scroll at 390 px).
 */
export function OrderList({ orders, label = "Your orders", footer }: { orders: PortalOrderRow[]; label?: string; footer?: ReactNode }) {
  const href = (o: PortalOrderRow) => `/portal/orders/${o.id}`;
  return (
      <DataTable
        rows={orders}
        label={label}
        rowKey={(o) => o.id}
        rowHref={href}
        rowTestId="portal-order-row"
        minWidth={560}
        footer={footer}
        columns={[
          {
            key: "order",
            header: "Order",
            primary: true,
            cell: (o) => (
              <>
                {o.orderNumber}
                <CellMeta>
                  {o.lineCount} product{o.lineCount === 1 ? "" : "s"}
                  {o.customerPoNumber ? ` · your PO ${o.customerPoNumber}` : ""}
                </CellMeta>
              </>
            ),
          },
          { key: "placed", header: "Placed", cell: (o) => <>{fmtDate(o.placedAt)}<CellMeta>{o.fromPortal ? "by you here" : "by our sales team"}</CellMeta></> },
          { key: "deliver", header: "Deliver by", cell: (o) => fmtDate(o.requestedDeliveryOn) },
          { key: "status", header: "Status", cell: (o) => <PortalStatus status={o.status} label={o.statusLabel} /> },
          { key: "total", header: "Total", align: "right", cell: (o) => money(o.totalAmount, o.currency) },
        ]}
        mobile={(o) => (
          <MobileRow
            href={href(o)}
            title={o.orderNumber}
            status={<PortalStatus status={o.status} label={o.statusLabel} />}
            meta={`Placed ${fmtDate(o.placedAt)} · deliver by ${fmtDate(o.requestedDeliveryOn)}`}
            aside={money(o.totalAmount, o.currency)}
          />
        )}
      />
  );
}
