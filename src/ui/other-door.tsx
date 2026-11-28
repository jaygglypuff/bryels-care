import Link from "next/link";
import { ArrowRight, Building2, Store } from "lucide-react";

/**
 * ADR-139 (owner 2026-11-28 "I do not see log in for clients"): every sign-in page shows the other door, always (not
 * only in the demo). Staff sign-in → "Are you a customer? Customer sign-in"; customer sign-in → "Bryel's Care staff?
 * Staff sign-in". The two kinds of account never sign in on each other's page (separate tables, cookies and
 * sessions); the services say which door to use when the password is right for the other kind of account.
 */
export function OtherDoor({ to }: { to: "portal" | "staff" }) {
  const customer = to === "portal";
  const Icon = customer ? Store : Building2;
  return (
    <section aria-label={customer ? "Customer sign-in" : "Staff sign-in"} data-testid={customer ? "door-customer" : "door-staff"} className="mt-4 rounded-[8px] border border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <Icon size={20} aria-hidden className="shrink-0 text-primary-text" />
        <p className="min-w-0 flex-1 text-[14px] text-fg">
          <span className="font-semibold">{customer ? "Are you a customer?" : "Bryel's Care staff?"}</span>
          <span className="block text-[13px] text-fg-2">{customer ? "Order, follow your orders and get your papers on the customer page." : "Staff sign in on the staff page, not here."}</span>
        </p>
      </div>
      <Link
        href={customer ? "/portal/sign-in" : "/sign-in"}
        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-line-strong bg-surface px-4 text-[14px] font-semibold text-fg hover:bg-surface-2"
      >
        {customer ? "Customer sign-in" : "Staff sign-in"}
        <ArrowRight size={16} aria-hidden />
      </Link>
    </section>
  );
}
