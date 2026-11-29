import Link from "next/link";
import type { AuthContext } from "@/lib/auth/context";
import { appUrl } from "@/lib/auth/tokens";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/qty";
import { PORTAL_TENANT_STATUS_LABEL, PORTAL_USER_STATUS_LABEL, getPortalAccess, type PortalTenantStatus, type PortalUserStatus } from "@/modules/portal";
import { Card, CardTitle, EmptyState } from "@/ui/core";
import { Banner, Chip } from "@/ui/status";
import { StepUpGate } from "../../../admin/users/step-up-gate";
import { CatalogItemAdd, CatalogItemRemove, CatalogModeForm, EnablePortalForm, InvitePortalUserForm, PortalUserCommand, TenantStatusForm } from "./portal-access-forms";

const MODE_LABEL: Record<string, string> = {
  all_priced: "every product with an approved price (own list, else general list)",
  customer_price_list: "only products on the customer's own approved price list",
  curated: "only the products chosen by Bryel's Care",
};
const userTone = (s: string) => (s === "active" ? "ok" : s === "invited" ? "info" : s === "locked" ? "warn" : "neu");

/** ADR-139: who can do what, in words, for people who only see the box. */
function WhoCanChange() {
  return (
    <p className="text-[12.5px] text-fg-2">
      A site manager or a system administrator invites people, sends new links and suspends access. <Link href="/help#sales.portal_access" className="font-medium text-primary-text hover:underline">How to give a customer access</Link>
    </p>
  );
}

/**
 * "Customer portal (online ordering)" on the customer page (W4E, US-8-01/02; ADR-139 words): whether the portal is on,
 * how a customer gets in (three steps and the page to send them to), which products they may order, and the people
 * with access (status, last sign-in, Send a new link, Send a password link, Unlock, Suspend…). Rendered only for holders
 * of `sales.portal_user.view` or `sales.portal_catalog.view`; every change is re-checked by the services (permission
 * at the tenant's site, step-up for restricted changes, state machines, audit).
 */
export async function PortalAccessPanel({ ctx, customerId }: { ctx: AuthContext; customerId: string }) {
  if (!ctx.can("sales.portal_user.view") && !ctx.can("sales.portal_catalog.view")) return null;
  const v = await getPortalAccess(ctx, customerId);
  const restricted = ctx.can("sales.portal_user.admin");
  const signInUrl = appUrl("/portal/sign-in");
  return (
    <Card id="portal-access" className="scroll-mt-24" data-testid="portal-access">
      <CardTitle action={v.tenant && !v.outOfScope ? <Chip tone={v.tenant.status === "active" ? "ok" : "hold"}>{v.tenant.status === "active" ? "On" : (PORTAL_TENANT_STATUS_LABEL[v.tenant.status as PortalTenantStatus] ?? v.tenant.status)}</Chip> : <Chip tone="neu">Off</Chip>}>
        Customer portal (online ordering)
      </CardTitle>
      {!v.tenant ? (
        <>
          <EmptyState title="This customer cannot order online yet">
            When it is on, the customer&apos;s own people order at their agreed prices, see where their orders are and get their delivery receipts, invoices and statements. Their orders still go through the same credit and approval checks.
          </EmptyState>
          {v.enableSites.length > 0 ? (
            <div className="mt-3">
              {restricted && <StepUpGate ctx={ctx} purpose="turn on the customer portal" />}
              <EnablePortalForm customerId={customerId} sites={v.enableSites} />
            </div>
          ) : (
            <div className="mt-3">
              <WhoCanChange />
            </div>
          )}
        </>
      ) : v.outOfScope ? (
        <p className="text-[13px] text-muted">The portal is {v.tenant.status === "active" ? "on" : "paused"} for this customer and is managed by site {v.tenant.siteCode}, outside your sites.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <ol className="grid gap-2 rounded-[8px] border border-line bg-surface-2 p-3 text-[13px] sm:grid-cols-3" aria-label="How a customer gets in" data-testid="portal-steps-staff">
            <li>
              <span className="font-semibold">1. Invite</span> the person below (email, name, Buyer or Viewer).
            </li>
            <li>
              <span className="font-semibold">2. They open the link</span> in the email and choose a password.
            </li>
            <li>
              <span className="font-semibold">3. They sign in</span> at <span className="break-all font-mono text-[12px]">{signInUrl}</span> (the Customer sign-in link on the sign-in page).
            </li>
          </ol>
          {"siteCode" in v.tenant && (
            <p className="text-[13px] text-fg-2">
              Orders are sent and approved at <span className="font-medium">{v.tenant.siteCode}</span>. The customer may order {MODE_LABEL[String(v.tenant.catalogMode)] ?? v.tenant.catalogMode}.
              {v.tenant.status === "suspended" && v.tenant.statusReason ? ` Paused: ${v.tenant.statusReason}.` : ""}
            </p>
          )}

          {v.users && (
            <section aria-label="People with portal access">
              <p className="mb-2 text-[13px] font-semibold">People of this customer with access · {v.users.length}</p>
              {v.users.length === 0 ? (
                <p className="text-[12.5px] text-muted">Nobody yet. Invite the customer&apos;s buyer with the button below.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {v.users.map((u) => (
                    <li key={u.id} className="flex min-w-0 flex-col gap-1 py-2 [overflow-wrap:anywhere]" data-testid="portal-person">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 font-medium">
                          {u.displayName} <span className="break-all text-[12px] font-normal text-muted">{u.email}</span>
                        </p>
                        <span className="flex flex-wrap gap-1">
                          <Chip tone="neu">{u.portalRole === "portal_viewer" ? "Viewer: sees only" : "Buyer: can order"}</Chip>
                          <Chip tone={userTone(u.status)}>{PORTAL_USER_STATUS_LABEL[u.status as PortalUserStatus] ?? u.status}</Chip>
                          {u.mfaEnabled && <Chip tone="ok">Sign-in code on</Chip>}
                        </span>
                      </div>
                      <p className="text-[12px] text-muted">
                        {u.lastLoginAt ? `Last sign-in ${fmtDateTime(u.lastLoginAt)}` : "Never signed in"}
                        {u.status === "invited" && u.openInvitationExpiresAt ? (u.openInvitationExpiresAt.getTime() > Date.now() ? ` · link valid until ${fmtDate(u.openInvitationExpiresAt)}` : " · the link has expired: send a new one") : ""}
                        {u.status === "invited" && !u.openInvitationExpiresAt ? " · no open link: send a new one" : ""}
                        {u.liveSessions ? ` · signed in now on ${u.liveSessions} device${u.liveSessions === 1 ? "" : "s"}` : ""}
                        {u.statusReason && u.status !== "active" ? ` · ${u.statusReason}` : ""}
                      </p>
                      {"canAdminUsers" in v && v.canAdminUsers && (
                        <div className="flex flex-wrap items-start gap-1">
                          {u.status === "invited" && <PortalUserCommand portalUserId={u.id} email={u.email} command="resend" label="Send a new link" variant="secondary" />}
                          {(u.status === "active" || u.status === "locked") && <PortalUserCommand portalUserId={u.id} email={u.email} command="password_link" label="Send a password link" confirm={`Send ${u.displayName} a link to choose a new password? Their old password stops working now.`} />}
                          {u.status === "locked" && <PortalUserCommand portalUserId={u.id} email={u.email} command="unlock" label="Unlock" variant="secondary" />}
                          {u.status === "suspended" && <PortalUserCommand portalUserId={u.id} email={u.email} command="reactivate" label="Reactivate" variant="secondary" />}
                          {u.status !== "suspended" && <PortalUserCommand portalUserId={u.id} email={u.email} command="suspend" label="Suspend" needsReason variant="danger" />}
                          {u.mfaEnabled && <PortalUserCommand portalUserId={u.id} email={u.email} command="reset_mfa" label="Switch off the sign-in code" needsReason />}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {"canAdminUsers" in v && v.canAdminUsers && v.tenant.status === "active" && <InvitePortalUserForm tenantId={v.tenant.id} />}
            </section>
          )}
          {"canAdminUsers" in v && v.canAdminUsers && <StepUpGate ctx={ctx} purpose="change portal access" />}
          {"canAdminUsers" in v && !v.canAdminUsers && <WhoCanChange />}

          {v.catalog && (
            <section aria-label="What they can order" className="rounded-[8px] border border-line p-3">
              <p className="mb-2 text-[13px] font-semibold">What they can order · {v.catalog.items.length} product{v.catalog.items.length === 1 ? "" : "s"}</p>
              {v.catalog.items.length === 0 ? (
                <p className="text-[12.5px] text-muted">Nothing can be ordered yet: give the customer approved prices first (Sales › Price lists).</p>
              ) : (
                <ul className="flex flex-col gap-1 text-[13px]">
                  {v.catalog.items.map((i) => (
                    <li key={i.productId} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0">{i.name}</span>
                      <span className="flex items-center gap-2 text-muted">
                        {/* QA round 6 S-15: pesos read "₱72.00" like everywhere else. */}
                        {i.priceFrom ? (i.currency === "PHP" ? fmtMoney(i.priceFrom) : `${i.currency} ${i.priceFrom}`) : "—"}
                        {"canAdminCatalog" in v && v.canAdminCatalog && v.catalog!.mode === "curated" && <CatalogItemRemove tenantId={v.tenant!.id} productId={i.productId} sku={i.sku} />}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {"canAdminCatalog" in v && v.canAdminCatalog && (
                <div className="mt-3 flex flex-col gap-3">
                  <CatalogModeForm tenantId={v.tenant.id} mode={v.catalog.mode} />
                  {v.catalog.mode === "curated" && <CatalogItemAdd tenantId={v.tenant.id} candidates={v.catalog.candidates} />}
                </div>
              )}
            </section>
          )}
          {"canAdminUsers" in v && v.canAdminUsers && <TenantStatusForm tenantId={v.tenant.id} status={v.tenant.status} />}
          {!v.users && !v.catalog && <Banner tone="info" title="Nothing to show">You can see that the portal exists but not its users or catalogue.</Banner>}
        </div>
      )}
    </Card>
  );
}
