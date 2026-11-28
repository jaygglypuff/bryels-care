import { requirePortalContext } from "@/modules/portal";
import { PageHeader } from "@/ui/core";
import { GuideView } from "@/ui/help/guide-view";
import { loadGuide } from "@/ui/help/guides";
import { Panel } from "@/ui/kit";
import { Banner } from "@/ui/status";

export const metadata = { title: "Help" };

/** How the customer portal works (ADR-139): the customer guide docs/help/customer-portal.md, nothing internal. */
export default async function PortalHelpPage() {
  await requirePortalContext();
  const guide = loadGuide("portal.customer");
  return (
    <>
      <PageHeader title="Help" subtitle="How the customer portal works, step by step." />
      {guide ? (
        <Panel title={guide.title}>
          <div className="max-w-[720px]">
            <GuideView guide={guide} />
          </div>
        </Panel>
      ) : (
        <Banner tone="info" title="The guide could not be loaded">
          Ask your Bryel&apos;s Care sales contact for help.
        </Banner>
      )}
    </>
  );
}
