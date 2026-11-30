import { requireContext } from "@/lib/auth/context";
import { productRequestCustomerOptions } from "@/modules/sales";
import { Card, LinkButton, PageHeader } from "@/ui/core";
import { PageIntro } from "@/ui/guide";
import { Help } from "@/ui/help/help";
import { Forbidden } from "../../../forbidden";
import { NewRequestForm } from "../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "New product request" };

const manilaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** ADR-145: sales writes down a request a customer made by phone, email, chat or in person. */
export default async function NewProductRequestPage({ searchParams }: { searchParams: Promise<{ customerId?: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.product_request.create")) return <Forbidden what="new product requests" permission="sales.product_request.create" />;
  const sp = await searchParams;
  const customers = await productRequestCustomerOptions(ctx);
  return (
    <>
      <PageHeader title="New product request" actions={<><LinkButton href="/sales/product-requests" variant="ghost">Back to the requests</LinkButton><Help screen="sales.product_request" /></>} />
      <PageIntro>This screen is for a customer who asked you for a new product by phone, email or in person. Customers with portal access can also ask there themselves.</PageIntro>
      <Card className="max-w-3xl">
        <NewRequestForm customers={customers} today={manilaToday()} preselect={sp.customerId && customers.some((c) => c.id === sp.customerId) ? sp.customerId : null} />
      </Card>
    </>
  );
}
