import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { D } from "@/lib/qty";
import { canSeePrices, customerOptions, orderEntryProductExtras, getOrder, manilaToday, priceBook, productAvailability } from "@/modules/sales";
import { Banner } from "@/ui/status";
import { LinkButton, PageHeader } from "@/ui/core";
import { PageIntro } from "@/ui/guide";
import { Forbidden } from "../../../../forbidden";
import { NewOrderForm, type PriceBooks } from "../../../new/order-form";
import { editOrderAction } from "../../actions";

export const metadata = { title: "Change draft order" };

export default async function EditOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.sales_order.edit")) return <Forbidden what="changing customer orders" permission="sales.sales_order.edit" />;
  const { orderId } = await params;
  let data: Awaited<ReturnType<typeof getOrder>>;
  try {
    data = await getOrder(ctx, orderId);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const { order, lines } = data;
  if (order.status !== "draft") {
    return (
      <>
        <PageHeader title="Change order" />
        <PageIntro>This screen is for changing a draft order. This order is already confirmed, so it is changed on the order itself.</PageIntro>
        <Banner tone="info" title="Only a draft can be changed" action={<LinkButton href={`/sales/${order.id}`} variant="secondary">Back to the order</LinkButton>}>
          If the customer changed their order, open the order and use “Change how many” or “Cancel this line” under each product (with what the customer said). The stock already set aside stays, except what is no longer needed.
        </Banner>
      </>
    );
  }
  const [customers, products] = await Promise.all([customerOptions(ctx), productAvailability(ctx)]);
  const extras = await orderEntryProductExtras(ctx, products.map((p) => p.id)); // ADR-144
  const prices = canSeePrices(ctx);
  const books: PriceBooks = prices ? { [order.customerId]: await priceBook(ctx, order.customerId) } : {};
  return (
    <>
      <PageHeader
        title={`Change draft order for ${data.customer.name}`}
        subtitle={<span className="font-mono text-[13px] text-muted">{order.orderNumber}</span>}
        actions={<LinkButton href={`/sales/${order.id}`} variant="ghost">Back</LinkButton>}
      />
      <PageIntro>This screen is for changing a draft order: products, amounts, the delivery date or address. The usual prices are looked up again when you save.</PageIntro>
      <NewOrderForm
        customers={customers.filter((c) => c.id === order.customerId)}
        products={products}
        today={manilaToday()}
        siteName={ctx.currentSite.name}
        priceBooks={books}
        pricesVisible={prices}
        extras={extras}
        action={editOrderAction}
        initial={{
          orderId: order.id,
          customerId: order.customerId,
          customerPoNumber: order.customerPoNumber ?? "",
          requestedDeliveryOn: order.requestedDeliveryOn ?? "",
          notes: order.notes ?? "",
          shipToAddressId: order.shipToAddressId ?? "",
          billToAddressId: order.billToAddressId ?? "",
          lines: lines.map((l) => ({ productId: l.productId, qtyUnits: D(l.qtyUnits).toString(), unitPrice: l.priceSource === "manual" && l.unitPrice ? D(l.unitPrice).toFixed(2) : "", choices: Object.fromEntries((l.choices ?? []).map((c) => [c.groupId, c.valueId ?? c.value])) })),
        }}
      />
    </>
  );
}
