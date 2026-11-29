import { NotFoundPanel } from "@/ui/not-found";

/** Unknown documents and other customers' documents look the same (404, no detail). ADR-143 R14. */
export default function PortalDocumentNotFound() {
  return (
    <NotFoundPanel title="This document is not here" back={{ href: "/portal/documents", label: "Go to Documents" }} home="/portal">
      This document is not in your company&apos;s documents. Nothing was changed.
    </NotFoundPanel>
  );
}
