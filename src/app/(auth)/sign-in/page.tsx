import { redirect } from "next/navigation";
import { getContext } from "@/lib/auth/context";
import { DEMO_PASSWORD } from "@/lib/demo";
import { listDemoAccounts, listSandboxAccounts } from "@/modules/identity";
import { listPortalDemoAccounts } from "@/modules/portal";
import { OtherDoor } from "@/ui/other-door";
import { AuthFrame } from "../frame";
import { DemoPanel } from "./demo-panel";
import { SignInForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  password_set: "Your password is set. Sign in to continue.",
  password_reset: "Your password was changed and every device was signed out. Sign in with the new password.",
  signed_out: "You were signed out.",
  demo_reset: "The demo data was reset to a fresh copy and everyone was signed out. Pick an account below to continue.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  if (await getContext()) redirect("/dashboard");
  const notice = NOTICES[(await searchParams).notice ?? ""] ?? null;
  // Demo mode only (ADR-055): null when off, so no demo panel and no demo query exist outside the demo.
  const demoGroups = await listDemoAccounts();
  const sandboxGroups = demoGroups ? await listSandboxAccounts() : null; // ADR-072: the empty sandbox company
  const portalDemo = demoGroups ? await listPortalDemoAccounts() : null; // W4E: fictional customer portal accounts
  return (
    <AuthFrame below={demoGroups && <DemoPanel groups={demoGroups} sandboxGroups={sandboxGroups ?? []} password={DEMO_PASSWORD} portalAccounts={portalDemo ?? []} />}>
      <SignInForm notice={notice} />
      {/* ADR-139: the customer door, always (not only in the demo). */}
      <OtherDoor to="portal" />
    </AuthFrame>
  );
}
