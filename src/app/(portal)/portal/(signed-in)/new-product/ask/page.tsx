import { requirePortalContext } from "@/modules/portal";
import { LinkButton, PageHeader } from "@/ui/core";
import { Panel } from "@/ui/kit";
import { Banner } from "@/ui/status";
import { AskForm } from "../forms";

export const metadata = { title: "Ask for a new product" };

const manilaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** ADR-145: the Buyer's form. A Viewer is told plainly why there is no form. */
export default async function PortalAskPage() {
  const ctx = await requirePortalContext();
  if (!ctx.can("portal.product_request.create")) {
    return (
      <>
        <PageHeader title="Ask for a new product" />
        <Banner tone="info" title="Only buyers can ask for a new product">
          Your access lets you see your company&apos;s requests. Ask your Bryel&apos;s Care sales contact to give you Buyer access.
        </Banner>
        <div className="mt-4">
          <LinkButton href="/portal/new-product" variant="secondary">See the requests</LinkButton>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Ask for a new product" subtitle="Tell us what you need. Our sales team answers here with a price offer." actions={<LinkButton href="/portal/new-product" variant="secondary">Back to the requests</LinkButton>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Panel title="Your new product">
          <AskForm today={manilaToday()} />
        </Panel>
        <Panel title="What happens next">
          <ol className="flex flex-col gap-2 text-[14px]">
            <li><span className="font-semibold">1.</span> Our sales team looks at it and writes to you here.</li>
            <li><span className="font-semibold">2.</span> You get a price offer: price per piece, the minimum and how many days it takes.</li>
            <li><span className="font-semibold">3.</span> Say yes and we make a sample. Tell us if it is OK.</li>
            <li><span className="font-semibold">4.</span> We set up the product and its quality checks. Then you can order it.</li>
          </ol>
          <p className="mt-3 text-[13px] text-fg-2">We also send you an email when something changes.</p>
        </Panel>
      </div>
    </>
  );
}
