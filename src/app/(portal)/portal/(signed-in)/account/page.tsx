import { fmtDateTime } from "@/lib/qty";
import { PORTAL_ROLE_BUNDLES, portalAccountState, requirePortalContext } from "@/modules/portal";
import { Dl, PageHeader } from "@/ui/core";
import { Panel } from "@/ui/kit";
import { Chip } from "@/ui/status";
import { ChangePasswordForm, TotpDisableForm, TotpEnrolForm } from "./forms";

export const metadata = { title: "Your account" };

/** Own portal account (ADR-139 words): who you are and what you may do, password change, the optional sign-in code. */
export default async function PortalAccountPage() {
  const ctx = await requirePortalContext();
  const s = await portalAccountState(ctx);
  const role = PORTAL_ROLE_BUNDLES[ctx.portalRole];
  const canOrder = ctx.can("portal.order.create");
  return (
    <>
      <PageHeader title="Your account" subtitle={`${s.displayName} · ${ctx.customerName}`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="You">
          <Dl
            items={[
              ["Name", s.displayName],
              ["Email", s.email],
              ["Company", ctx.customerName],
              ["Access", `${role.name}: ${canOrder ? "can order and see everything" : "can see orders and papers, cannot order"}`],
              ["Last sign-in", fmtDateTime(s.lastLoginAt)],
            ]}
          />
          <p className="mt-3 text-[13px] text-fg-2">
            To change your name, email or access, or to give a colleague access, ask your Bryel&apos;s Care sales contact. If you leave the company, tell them so they can close your access.
          </p>
        </Panel>
        <Panel title={<>Extra sign-in code <span className="font-normal text-fg-2">(optional)</span></>} action={s.mfaEnabled ? <Chip tone="ok">On</Chip> : <Chip tone="neu">Off</Chip>}>
          <p className="mb-3 text-[13px] text-fg-2">
            For more safety: when it is on, signing in also asks for a 6-number code from an app on your phone (for example Google Authenticator or Microsoft Authenticator).
          </p>
          {s.mfaEnabled ? <TotpDisableForm /> : <TotpEnrolForm />}
        </Panel>
        <Panel title="Change your password" className="lg:col-span-2">
          <ChangePasswordForm email={s.email} />
        </Panel>
      </div>
    </>
  );
}
