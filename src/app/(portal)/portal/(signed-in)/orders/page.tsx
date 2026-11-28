import { listPortalOrders, requirePortalContext } from "@/modules/portal";
import { EmptyState, LinkButton, PageHeader } from "@/ui/core";
import { Banner } from "@/ui/status";
import { OrderList } from "../portal-ui";

export const metadata = { title: "My orders" };

/** Order status tracking (US-8-02, ADR-139): every order of the customer, newest first. */
export default async function PortalOrdersPage() {
  const ctx = await requirePortalContext();
  if (!ctx.can("portal.order.view")) {
    return (
      <>
        <PageHeader title="My orders" />
        <Banner tone="info" title="Your access does not show orders">Ask your Bryel&apos;s Care sales contact.</Banner>
      </>
    );
  }
  const canOrder = ctx.can("portal.order.create") && ctx.can("portal.catalog.view");
  const orders = await listPortalOrders(ctx);
  return (
    <>
      <PageHeader
        title="My orders"
        subtitle={`Every order of ${ctx.customerName}: the ones you place here and the ones our sales team enters for you. Tap an order to see where it is.`}
        actions={canOrder ? <LinkButton href="/portal/order">Place an order</LinkButton> : null}
      />
      {orders.length === 0 ? (
        <EmptyState title="No orders yet" action={canOrder ? <LinkButton href="/portal/order">Place your first order</LinkButton> : undefined}>
          When you place an order it shows here with where it is: being checked, confirmed, being prepared, shipped.
        </EmptyState>
      ) : (
        <OrderList orders={orders} footer={`${orders.length} order${orders.length === 1 ? "" : "s"}`} />
      )}
    </>
  );
}
