import { DomainError } from "@/lib/errors";
import { manilaToday } from "@/modules/sales";
import { portalCatalogue, portalDeliveryChoices, reorderCart, requirePortalContext } from "@/modules/portal";
import { EmptyState, LinkButton, PageHeader } from "@/ui/core";
import { Callout } from "@/ui/kit";
import { Banner } from "@/ui/status";
import { OrderForm } from "./order-form";

export const metadata = { title: "Place an order" };

/**
 * Place an order (US-8-02, ADR-139 words): the customer's products with the agreed prices, minimums and the usual
 * days to get ready; `?from=<order>` fills in the quantities of an earlier order (order the same again) at today's
 * prices. The server prices every line again from the approved prices; nothing typed here can change a price.
 */
export default async function PortalOrderPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const ctx = await requirePortalContext();
  if (!ctx.can("portal.order.create") || !ctx.can("portal.catalog.view")) {
    return (
      <>
        <PageHeader title="Place an order" />
        <Banner tone="info" title="Your access lets you see orders, not place them" action={<LinkButton href="/portal/orders" variant="secondary">See my orders</LinkButton>}>
          Only the buyers of {ctx.customerName} can place orders here. Ask your Bryel&apos;s Care sales contact if you should be able to order.
        </Banner>
      </>
    );
  }
  const { from } = await searchParams;
  const [catalogue, delivery] = await Promise.all([portalCatalogue(ctx), portalDeliveryChoices(ctx)]);
  let prefill: Awaited<ReturnType<typeof reorderCart>> | null = null;
  let prefillMissing = false;
  if (from) {
    try {
      prefill = await reorderCart(ctx, from);
    } catch (e) {
      if (!(e instanceof DomainError && e.code === "not_found")) throw e;
      prefillMissing = true;
    }
  }
  return (
    <>
      <PageHeader
        title={prefill ? `Order the same as ${prefill.fromOrderNumber}` : "Place an order"}
        subtitle={prefill ? "The amounts of that order are filled in at today's prices. Change what you need, then send it." : "Type how many pieces you need. Your agreed prices are already there."}
      />
      {prefillMissing && (
        <div className="mb-4">
          <Banner tone="warn" title="That order could not be found">Start a new order below.</Banner>
        </div>
      )}
      {prefill && prefill.unavailable.length > 0 && (
        <div className="mb-4">
          <Banner tone="warn" title="Some products of that order cannot be ordered here now">
            {prefill.unavailable.map((u) => u.name).join(", ")}. Ask your Bryel&apos;s Care sales contact about them.
          </Banner>
        </div>
      )}
      {catalogue.length === 0 ? (
        <EmptyState title="No products to order yet" action={<LinkButton href="/portal" variant="secondary">Back to home</LinkButton>}>
          Bryel&apos;s Care has not set up your products and prices here yet. Ask your sales contact; until then, order by message or phone as usual.
        </EmptyState>
      ) : (
        <>
          <Callout tone="info" label="How it works">
            1. Type the number of pieces. 2. Choose the day you need them. 3. Tap <span className="font-semibold">Place order</span>. Bryel&apos;s Care checks it and you see it under My orders.
          </Callout>
          <OrderForm
            catalogue={catalogue}
            addresses={delivery.addresses}
            fallbackAddress={delivery.fallbackText}
            today={manilaToday()}
            prefill={prefill ? prefill.lines.map((l) => ({ productId: l.productId, qty: l.qty, choices: l.choices })) : []}
          />
        </>
      )}
    </>
  );
}
