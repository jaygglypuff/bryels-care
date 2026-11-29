import { NotFoundPanel } from "@/ui/not-found";

/** Unknown ids and other customers' orders look the same (404, no detail). ADR-143 R14. */
export default function PortalOrderNotFound() {
  return (
    <NotFoundPanel title="This order is not here" back={{ href: "/portal/orders", label: "Go to My orders" }} home="/portal">
      This order is not in your company&apos;s orders. Nothing was changed.
    </NotFoundPanel>
  );
}
