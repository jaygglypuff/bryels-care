import { NotFoundPanel } from "@/ui/not-found";

/**
 * A stale batch or order link on a production screen (re-audit 2026-11-01 N7): a deleted batch, a demo reset or an
 * old stored message. Shown inside the app frame with the way back (ADR-143 R14). Covers every route under
 * /production that calls notFound().
 */
export default function ProductionNotFound() {
  return (
    <NotFoundPanel title="This batch or order is not here" back={{ href: "/production/orders", label: "Go to Production orders" }}>
      This batch was removed or the demo was reset. Go to Production orders to find the work for today.
    </NotFoundPanel>
  );
}
