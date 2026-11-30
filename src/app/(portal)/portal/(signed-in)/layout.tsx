import Link from "next/link";
import { CircleHelp, LogOut, UserRound } from "lucide-react";
import { isDemoMode } from "@/lib/demo";
import { PORTAL_ROLE_BUNDLES, requirePortalContext } from "@/modules/portal";
import { Logo } from "@/ui/brand";
import { DemoBanner } from "@/ui/demo-banner";
import { RowClicks } from "@/ui/kit-client";
import { NavigationProgress } from "@/ui/navigation-progress";
import { portalSignOut } from "../actions";
import { PortalNav } from "./portal-nav";

export const dynamic = "force-dynamic";

/**
 * Signed-in customer portal shell (US-8-01; ADR-139 with the ADR-136 look): white top bar with the logo, Help, the
 * person and company (opens Your account) and Sign out; the portal's own tabs under it. Built from the
 * PortalAuthContext only: no staff navigation, no site switcher, nothing internal. Signed-out visitors are sent to
 * /portal/sign-in.
 */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePortalContext();
  const role = PORTAL_ROLE_BUNDLES[ctx.portalRole];
  const btn = "flex min-h-[44px] items-center gap-1.5 rounded-[6px] px-2.5 text-[13px] font-medium text-fg-2 hover:bg-surface-2 hover:text-fg";
  return (
    // ADR-139: the demo line is fixed above everything; the page moves down by its height (as the staff frame).
    <div className="min-h-dvh bg-bg pt-[var(--demo-h)]" style={{ "--demo-h": isDemoMode() ? "26px" : "0px" } as React.CSSProperties}>
      <NavigationProgress />
      <RowClicks />
      {isDemoMode() && <DemoBanner canReset={false} />}
      <a href="#portal-main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-[6px] focus:bg-surface focus:px-3 focus:py-2">
        Skip to the page
      </a>
      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-2 px-4 pt-2 sm:px-6">
          <Link href="/portal" className="flex min-h-[44px] min-w-0 items-center gap-3" aria-label="Customer portal home">
            <Logo className="h-8 w-auto shrink-0" />
            <span className="hidden rounded-[4px] bg-[var(--lime-100)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--brand-800)] sm:inline">Customer portal</span>
          </Link>
          <div className="flex min-w-0 items-center gap-0.5">
            <Link href="/portal/help" className={btn} aria-label="Help: how the customer portal works">
              <CircleHelp size={18} aria-hidden="true" />
              <span className="hidden md:inline">Help</span>
            </Link>
            <Link href="/portal/account" className={btn} aria-label={`Your account: ${ctx.displayName}, ${ctx.customerName}`}>
              <UserRound size={18} aria-hidden="true" className="shrink-0" />
              <span className="hidden min-w-0 flex-col text-left leading-tight md:flex">
                <span className="truncate font-medium text-fg">{ctx.displayName}</span>
                <span className="truncate text-[11.5px] text-muted">{ctx.customerName}</span>
              </span>
            </Link>
            <form action={portalSignOut}>
              <button type="submit" className={btn} aria-label="Sign out of the customer portal">
                <LogOut size={18} aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-[1100px] px-4 pb-2 sm:px-6 sm:pb-0">
          <p className="mb-1.5 truncate text-[12.5px] text-fg-2 md:hidden" data-testid="portal-who">
            <span className="font-medium text-fg">{ctx.displayName}</span> · {ctx.customerName} · {role.name}
          </p>
          <PortalNav canOrder={ctx.can("portal.order.create") && ctx.can("portal.catalog.view")} canSeeRequests={ctx.can("portal.product_request.view")} />
        </div>
      </header>
      <main id="portal-main" className="mx-auto max-w-[1100px] px-4 py-5 sm:px-6 sm:py-6">
        {children}
      </main>
      <footer className="no-print mx-auto max-w-[1100px] px-4 pb-8 text-[12.5px] text-fg-2 sm:px-6">
        Bryel&apos;s Care customer portal. A question about an order? Call or message your Bryel&apos;s Care sales contact. <Link href="/portal/help" className="font-medium text-primary-text hover:underline">How this works</Link>
      </footer>
    </div>
  );
}
