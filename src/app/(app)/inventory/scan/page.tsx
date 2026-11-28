import { requireContext } from "@/lib/auth/context";
import { scanRequestOf } from "@/lib/scan/scan-href";
import { PageHeader } from "@/ui/core";
import { PageIntro } from "@/ui/guide";
import { searchAllowed } from "@/modules/scan";
import { Forbidden } from "../../forbidden";
import { masterSearchAction } from "../../search-actions";
import { ScanClient } from "./scan-client";
import { ScanSearch } from "./scan-search";
import { isFloor, navPersona } from "../../nav";

export const metadata = { title: "Scan or search" };

/**
 * Scan or search (US-2-13, ADR-085) with the master search on top (owner request 2026-11-08): on phones the top-bar
 * Scan button opens this screen. Everyone may search (each result is checked on the server); scanning labels needs
 * stock access (inventory.lot.view). ADR-126: with `scan.search_open_to_everyone` off the whole screen needs
 * inventory.lot.view again (as before ADR-121); the search action and `masterSearch` refuse as well.
 */
export default async function ScanPage({ searchParams }: { searchParams: Promise<{ code?: string; n?: string; q?: string }> }) {
  const ctx = await requireContext();
  if (!(await searchAllowed(ctx))) return <Forbidden what="scanning and search" permission="inventory.lot.view" />;
  const sp = await searchParams;
  const canScan = ctx.can("inventory.lot.view");
  // ADR-125: `n` changes on every hand-over, so the same label entered again shows its card again.
  const request = scanRequestOf(sp);
  const scanFirst = isFloor(navPersona((p) => ctx.can(p), ctx.roleCodes)) && !sp.q;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Scan or search" subtitle={ctx.currentSite.name} />
      <PageIntro>
        This screen is for finding anything fast: type a screen (“bills”), a name (“coconut oil”) or a number (“BILL-26-00001”, or just
        the last digits).
        {canScan ? " Or scan a label with the camera or scanner below." : ""}
      </PageIntro>
      {/* QA6 W-19: on the floor (warehouse, operators) the Scan door opens with the camera and scanner first; search under it. */}
      {canScan && scanFirst ? (
        <div className="space-y-4">
          <section aria-labelledby="scan-a-label">
            <h2 id="scan-a-label" className="mb-2 text-[15px] font-semibold">Scan a label</h2>
            <ScanClient code={request?.code ?? null} requestKey={request?.key ?? null} />
          </section>
          <section aria-labelledby="or-search">
            <h2 id="or-search" className="mb-2 mt-6 text-[15px] font-semibold">Or search</h2>
            <ScanSearch search={masterSearchAction} userId={ctx.userId} initialQuery={sp.q?.slice(0, 80) ?? ""} canScan={canScan} autoFocus={false} />
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <ScanSearch search={masterSearchAction} userId={ctx.userId} initialQuery={sp.q?.slice(0, 80) ?? ""} canScan={canScan} />
          {canScan ? (
            <section aria-labelledby="scan-a-label">
              <h2 id="scan-a-label" className="mb-2 mt-6 text-[15px] font-semibold">Scan a label</h2>
              <ScanClient code={request?.code ?? null} requestKey={request?.key ?? null} />
            </section>
          ) : (
            <p className="text-[13px] text-muted">Scanning labels needs stock access. Ask your manager if you need it.</p>
          )}
        </div>
      )}
    </div>
  );
}
