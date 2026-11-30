import Link from "next/link";
import { db } from "@/db/client";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/qty";
import { listProducts, productFamilies } from "@/modules/masterdata";
import { PRODUCT_REQUEST_KIND_LABEL, getProductRequest, type ProductRequestKind } from "@/modules/sales";
import { Card, CardTitle, Dl, EmptyState, LinkButton, cx } from "@/ui/core";
import { MoreDetails, PageIntro } from "@/ui/guide";
import { Help } from "@/ui/help/help";
import { Callout } from "@/ui/kit";
import { MoreMenu } from "@/ui/more-menu";
import { RecordHeader } from "@/ui/record";
import { Banner, Chip, StatusChip, statusWord } from "@/ui/status";
import { Forbidden } from "../../../forbidden";
import { AddCheckForm, CheckForm, LinkProductForm, LinkRecipeForm, MakeProductForm, MoveForm, StaffFileUpload, StaffMessageForm } from "../forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "New product request" };

const CHANNEL_WORD: Record<string, string> = { phone: "by phone", email: "by email", visit: "in person", message: "by chat message", other: "another way" };
const FILE_WORD: Record<string, string> = { reference_photo: "Reference photo", label_artwork: "Label artwork", other: "File" };
const FAMILY_OF: Record<string, string> = { soap: "Soap", lotion: "Lotion", cream: "Cream" };

/** ADR-145: one new product request, from "new" to "done": the next step, the offer, product and recipe, checks, messages. */
export default async function ProductRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.product_request.view")) return <Forbidden what="new product requests" permission="sales.product_request.view" />;
  const { id } = await params;
  let v: Awaited<ReturnType<typeof getProductRequest>>;
  try {
    v = await getProductRequest(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") {
      return (
        <EmptyState title="New product request not found" action={<LinkButton href="/sales/product-requests" variant="secondary">All new product requests</LinkButton>}>
          This request does not exist or is not at one of your sites.
        </EmptyState>
      );
    }
    throw e;
  }
  const r = v.request;
  const forward = v.can.moves.filter((m) => m.to !== "declined" && m.to !== "withdrawn");
  const closing = v.can.moves.filter((m) => m.to === "declined" || m.to === "withdrawn");
  const [families, productChoices] = await Promise.all([
    v.can.makeProduct ? productFamilies(db, ctx.organizationId) : Promise.resolve([]),
    v.can.linkProduct ? listProducts(ctx, {}, 300).then((ps) => ps.filter((p) => p.status !== "discontinued")) : Promise.resolve([]),
  ]);
  const openRequired = v.checks.filter((c) => c.required && c.status === "open");
  const kind = r.productKind === "other" ? (r.kindOther ?? "Other") : PRODUCT_REQUEST_KIND_LABEL[r.productKind as ProductRequestKind];
  const priceHidden = r._masked.length > 0;

  return (
    <div className="mx-auto max-w-4xl">
      <RecordHeader
        back={{ href: "/sales/product-requests", label: "New product requests" }}
        typeLabel="New product request"
        siteCode={r.siteCode}
        reference={r.requestNumber}
        title={`${v.customer.name}: ${r.title}`}
        chip={<StatusChip status={r.status} kind="product_request" />}
        meta={[
          ["Asked", fmtDate(r.createdAt)],
          r.origin === "portal" ? ["From", `the portal (${r.askedByName ?? "customer"})`] : ["Entered by", `${r.createdByName ?? "sales"}, ${CHANNEL_WORD[r.channel ?? "other"] ?? ""}`],
          r.assignedToName ? ["Sales", r.assignedToName] : null,
          r.sampleRound > 0 ? ["Sample try", String(r.sampleRound)] : null,
        ]}
        actions={
          <>
            <Help screen="sales.product_request" />
            <MoreMenu compact>
              <div className="flex flex-col gap-4">
                {closing.map((m) => (
                  <div key={m.to}>
                    <MoveForm requestId={r.id} to={m.to} from={r.status} />
                  </div>
                ))}
                {closing.length === 0 && <p className="text-[14px] text-fg-2">Nothing else to do on this request.</p>}
              </div>
            </MoreMenu>
          </>
        }
      />
      <PageIntro>This screen is for one product a customer asked for. Each step says who does it next; every change is kept in the history.</PageIntro>

      <Callout tone={r.status === "declined" ? "bad" : r.status === "new" ? "warn" : "next"} label="What to do next" testId="npr-staff-next" body={forward.length ? <div className="flex flex-col gap-4 border-t border-line pt-3">{forward.map((m, i) => <MoveForm key={m.to} requestId={r.id} to={m.to} from={r.status} primary={i === 0} />)}</div> : undefined}>
        {r.next}
        {r.status === "sample_ok" && openRequired.length > 0 && <span className="block text-[13px] text-fg-2">Still open for QA: {openRequired.map((c) => c.label).join("; ")}.</span>}
        {r.status === "product_made_ready" && v.product && v.product.status !== "active" && <span className="block text-[13px] text-fg-2">The product {v.product.code} is still a draft: someone who can edit products makes it active (Set-up › Products).</span>}
      </Callout>
      {r.closedReason && (r.status === "declined" || r.status === "withdrawn") && (
        <div className="mb-4">
          <Banner tone={r.status === "declined" ? "bad" : "info"} title={r.status === "declined" ? "Why it was declined" : "Why the customer took it back"}>
            {r.closedReason}
          </Banner>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <Card>
          <CardTitle>What the customer asked for</CardTitle>
          <Dl
            items={[
              ["Customer", <Link key="c" href={`/sales/customers/${v.customer.id}`} className="text-primary-text hover:underline">{v.customer.name}</Link>],
              ["What it is", kind],
              ["About it", <span key="d" className="whitespace-pre-line">{r.description}</span>],
              ["Size and packaging", r.sizePackaging ?? "—"],
              ["Scent, colour, wishes", r.wishes ?? "—"],
              ["How many", `${r.qtyPieces.toLocaleString("en-PH")} pieces`],
              ["Wanted by", r.wantedBy ? fmtDate(r.wantedBy) : "—"],
              ["Price they hope for", priceHidden ? "Hidden (needs price access)" : r.targetUnitPrice ? `${fmtMoney(r.targetUnitPrice)} a piece` : "—"],
              ...(r.contactName ? ([["Who asked", r.contactName]] as [string, string][]) : []),
            ]}
          />
        </Card>

        {r.offeredAt && (
          <Card>
            <CardTitle>Price offer</CardTitle>
            <Dl
              items={[
                ["Price per piece", priceHidden ? "Hidden (needs price access)" : fmtMoney(r.offerUnitPrice ?? "0")],
                ["Smallest order", `${(r.offerMoq ?? 0).toLocaleString("en-PH")} pieces`],
                ["Days to make", `${r.offerLeadTimeDays} days`],
                ["Note", r.offerNote ?? "—"],
                ["Sent", `${fmtDateTime(r.offeredAt)} · ${r.offeredByName ?? ""}`],
                ...(v.quote ? ([["Price offer (quotation)", <Link key="q" href={`/sales/quotations/${v.quote.id}`} className="text-primary-text hover:underline">{v.quote.number}</Link>]] as [string, React.ReactNode][]) : []),
              ]}
            />
            <p className="mt-2 text-[12.5px] text-fg-2">A price offer in Price offers needs a product that is active; until then the offer is kept here.</p>
          </Card>
        )}

        <Card>
          <CardTitle>Product and recipe</CardTitle>
          <div className="flex flex-col gap-4">
            {v.product ? (
              <p className="text-[14px]">
                Product{" "}
                <Link href={`/masterdata/products/${v.product.id}`} className="font-medium text-primary-text hover:underline">
                  {v.product.name} ({v.product.code})
                </Link>{" "}
                <StatusChip status={v.product.status} kind="item" />
              </p>
            ) : (
              <p className="text-[14px] text-fg-2">No product yet. Production makes it as a draft here (or links one); it becomes active through the product page after the checks.</p>
            )}
            {v.can.makeProduct && families.length > 0 && <MakeProductForm requestId={r.id} families={families} defaults={{ name: r.title, family: families.find((f) => f.value === FAMILY_OF[r.productKind])?.value ?? families[0].value }} />}
            {v.can.linkProduct && productChoices.length > 0 && <LinkProductForm requestId={r.id} products={productChoices.map((p) => ({ id: p.id, label: `${p.name} (${p.code}) · ${statusWord(p.status, "item")}` }))} />}
            {v.product && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <p className="text-[14px]">
                  {v.recipe ? (
                    <>
                      Recipe{" "}
                      <Link href={`/masterdata/recipes/${v.recipe.id}`} className="font-medium text-primary-text hover:underline">
                        {v.recipe.name} ({v.recipe.code})
                      </Link>
                    </>
                  ) : (
                    <span className="text-fg-2">No recipe linked yet. The recipe is written and approved by production and QA in the recipe screens; nothing is made up here.</span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {v.can.startRecipe && !v.recipe && (
                    <LinkButton href={`/masterdata/recipes/new?product=${v.product.id}`} variant="secondary" size="sm">
                      Write the recipe
                    </LinkButton>
                  )}
                </div>
                {v.can.linkRecipe && v.recipes.length > 0 && <LinkRecipeForm requestId={r.id} recipes={v.recipes.map((f) => ({ id: f.id, label: `${f.name} (${f.code})` }))} />}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardTitle>QA and regulatory checks</CardTitle>
          <div className="mb-3">
            <Banner tone="warn" title="Example list: QA and regulatory confirm it">
              These items come from the setting &quot;New product requests: QA and regulatory checklist&quot;. QA and regulatory decide which checks a new product really needs. Required items that are open stop &quot;Product made ready&quot;.
            </Banner>
          </div>
          {v.checks.length === 0 ? (
            <p className="text-[13px] text-fg-2">No checks on this request.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {v.checks.map((c) => (
                <li key={c.id} className="flex flex-col gap-2 py-2.5" data-testid="npr-check">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip status={c.status} kind="product_request_check" />
                    <span className={cx("text-[14px] font-medium", c.status === "not_needed" && "text-fg-2 line-through")}>{c.label}</span>
                    {c.required ? <Chip tone="warn">Required</Chip> : <Chip tone="neu">Good to have</Chip>}
                  </div>
                  {(c.note || c.decidedByName) && (
                    <p className="text-[13px] text-fg-2">
                      {c.decidedByName ? `${c.decidedByName}, ${fmtDate(c.decidedAt)}` : ""}
                      {c.note ? ` — ${c.note}` : ""}
                    </p>
                  )}
                  {v.can.decideChecks && <CheckForm requestId={r.id} checkId={c.id} status={c.status} />}
                </li>
              ))}
            </ul>
          )}
          {v.can.decideChecks ? (
            <div className="mt-3 border-t border-line pt-3">
              <AddCheckForm requestId={r.id} />
            </div>
          ) : (
            <p className="mt-2 text-[12.5px] text-fg-2">QA marks these checks.</p>
          )}
        </Card>

        <Card>
          <CardTitle>Messages and notes</CardTitle>
          {v.messages.length === 0 ? (
            <p className="mb-3 text-[13px] text-fg-2">No messages yet.</p>
          ) : (
            <ul className="mb-3 flex flex-col gap-2" data-testid="npr-staff-messages">
              {v.messages.map((m) => (
                <li key={m.id} className={cx("rounded-[8px] border px-3 py-2 text-[14px]", m.fromCustomer ? "border-[var(--info-bd)] bg-[var(--info-bg)]" : m.internal ? "border-dashed border-line-strong bg-surface" : "border-line bg-surface-2")}>
                  <p className="whitespace-pre-line">{m.body}</p>
                  <p className="mt-1 text-[12px] text-fg-2">
                    {m.by}
                    {m.fromCustomer ? " (customer)" : m.internal ? " · note, only staff" : " · to the customer"} · {fmtDateTime(m.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {v.can.note && <StaffMessageForm requestId={r.id} canMessageCustomer={v.can.messageCustomer} />}
        </Card>

        <Card>
          <CardTitle>Photos and files</CardTitle>
          {v.files.length === 0 ? (
            <p className="mb-3 text-[13px] text-fg-2">No files yet.</p>
          ) : (
            <ul className="mb-3 flex flex-col divide-y divide-line">
              {v.files.map((f) => (
                <li key={f.id} className="py-2 text-[14px]">
                  <a href={`/api/v1/product-requests/${r.id}/files/${f.id}`} className="font-medium text-primary-text hover:underline">
                    {f.fileName}
                  </a>
                  <span className="block text-[12px] text-fg-2">
                    {FILE_WORD[f.kind] ?? "File"} · {f.by}
                    {f.fromCustomer ? " (customer)" : ""} · {f.internal ? "only staff" : "the customer sees it"} · {fmtDate(f.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {v.can.addFile && <StaffFileUpload requestId={r.id} canShowCustomer={v.can.messageCustomer} />}
        </Card>

        <MoreDetails title="History">
          <ol className="flex flex-col gap-1 text-[13px]">
            {v.history.map((h, i) => (
              <li key={i}>
                {fmtDateTime(h.at)} · {h.by}
                {h.onBehalfOfCustomer ? " for the customer" : ""}: {h.from ? `${statusWord(h.from, "product_request")} → ` : ""}
                {statusWord(h.to, "product_request")}
                {h.reason ? ` — ${h.reason}` : ""}
              </li>
            ))}
          </ol>
        </MoreDetails>
      </div>
    </div>
  );
}
