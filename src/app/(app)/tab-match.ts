/**
 * Which bottom-bar tab lights up for a page (round 5 bottom bars; QA round 6 S-09, ADR-140). Only the closest tab
 * lights up (/inventory/receive must not also light up /inventory). A tab may also own other paths (`also`): finance's
 * "Money in" (/finance/invoices) owns payments, statements and credits, so those pages no longer light up Home
 * (/finance) on a phone. Pure (unit-tested).
 */
export function activeTabHref(tabs: readonly { href: string; also?: readonly string[] }[], pathname: string): string | null {
  let best: { href: string | null; m: number } = { href: null, m: -1 };
  for (const t of tabs) {
    for (const p of [t.href.split("?")[0], ...(t.also ?? [])]) {
      const m = pathname === p ? p.length + 1000 : pathname.startsWith(p + "/") ? p.length : -1;
      if (m > best.m) best = { href: t.href, m };
    }
  }
  return best.href;
}
