import { NotFoundPanel } from "@/ui/not-found";

export default function CustomerNotFound() {
  return (
    <NotFoundPanel title="This customer is not here" back={{ href: "/sales/customers", label: "Go to Customers" }}>
      The customer was removed, or the link is old. Nothing was changed.
    </NotFoundPanel>
  );
}
