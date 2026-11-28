"use client";
import { useActionState } from "react";
import { Card, Field, Input } from "@/ui/core";
import { FormMessage, SubmitButton } from "@/ui/form";
import { portalSignIn } from "../../actions";

/** Customer sign-in (ADR-139 words): who it is for, the first time, a forgotten password. */
export function PortalSignInForm({ notice, email }: { notice?: string | null; email?: string | null }) {
  const [state, action] = useActionState(portalSignIn, null);
  return (
    <Card>
      <h1 className="font-display text-title sm:text-title-lg">Customer sign-in</h1>
      <p className="mb-5 mt-1 text-[13px] text-fg-2">For customers of Bryel&apos;s Care: order, see your orders and get your papers.</p>
      {notice && (
        <p role="status" className="mb-4 rounded-[6px] border border-[var(--ok-bd)] bg-[var(--ok-bg)] px-3 py-2 text-[13px] text-[var(--ok-fg)]">
          {notice}
        </p>
      )}
      <form action={action} className="flex flex-col gap-4">
        <Field label="Your email" htmlFor="email">
          <Input key={state?.email ?? "first"} id="email" name="email" type="email" autoComplete="username" defaultValue={state?.email ?? email ?? undefined} required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <FormMessage state={state} />
        <SubmitButton size="lg" variant="cta" pendingText="Signing in…">
          Sign in
        </SubmitButton>
      </form>
      <dl className="mt-5 flex flex-col gap-3 border-t border-line pt-4 text-[13px]">
        <div>
          <dt className="font-semibold text-fg">First time here?</dt>
          <dd className="text-fg-2">Open the invitation link in the email from Bryel&apos;s Care. There you choose your password. Then sign in here.</dd>
        </div>
        <div>
          <dt className="font-semibold text-fg">Forgot your password, or no email came?</dt>
          <dd className="text-fg-2">Ask your Bryel&apos;s Care sales contact to send you a new link.</dd>
        </div>
      </dl>
    </Card>
  );
}
