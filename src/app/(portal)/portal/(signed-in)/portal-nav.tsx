"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Home, Package, ShoppingBag } from "lucide-react";
import { cx } from "@/ui/core";

const ITEMS = [
  { href: "/portal", label: "Home", icon: Home, exact: true },
  { href: "/portal/order", label: "Order", icon: ShoppingBag, needs: "order" as const },
  { href: "/portal/orders", label: "My orders", icon: Package },
  { href: "/portal/documents", label: "Documents", icon: FileText },
];

/**
 * Portal navigation (ADR-139, ADR-136 look): underline tabs on a computer; on a phone the same doors as a row of
 * equal buttons with an icon (no sideways scroll at 390 px). The open page: green underline and dark text (phone:
 * tinted background), never a filled pill. "Order" is shown only to people who may order (Buyer).
 */
export function PortalNav({ canOrder }: { canOrder: boolean }) {
  const path = usePathname();
  const items = ITEMS.filter((i) => i.needs !== "order" || canOrder);
  return (
    <nav aria-label="Customer portal">
      <ul className={cx("grid gap-1 sm:flex sm:gap-6 sm:border-b sm:border-line", items.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {items.map((i) => {
          const active = i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
          const Icon = i.icon;
          return (
            <li key={i.href} className="min-w-0">
              <Link
                href={i.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[6px] border-b-2 px-1 text-[12px] font-medium transition-colors",
                  "sm:-mb-px sm:min-h-[44px] sm:flex-row sm:gap-2 sm:rounded-none sm:px-0 sm:text-[14px]",
                  active ? "border-primary bg-[var(--nav-active-bg)] text-fg sm:bg-transparent" : "border-transparent text-fg-2 hover:text-fg sm:hover:border-line-strong",
                )}
              >
                <Icon size={18} aria-hidden="true" className="sm:size-4" />
                <span className="truncate">{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
