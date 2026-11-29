import { NotFoundPanel } from "@/ui/not-found";

export default function OrderNotFound() {
  return (
    <NotFoundPanel title="This customer order is not here" back={{ href: "/sales", label: "Go to Customer orders" }}>
      The order was removed, or it belongs to a site you do not work at. Nothing was changed.
    </NotFoundPanel>
  );
}
