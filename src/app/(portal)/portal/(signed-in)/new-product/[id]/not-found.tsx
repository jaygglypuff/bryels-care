import { NotFoundPanel } from "@/ui/not-found";

/** Unknown ids and other customers' requests look the same (404, no detail). ADR-143 R14, ADR-145. */
export default function PortalProductRequestNotFound() {
  return (
    <NotFoundPanel title="This request is not here" back={{ href: "/portal/new-product", label: "Go to New product" }} home="/portal">
      This request is not one of your company&apos;s requests. Nothing was changed.
    </NotFoundPanel>
  );
}
