import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { DomainError } from "@/lib/errors";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/qty";
import { PORTAL_REQUEST_STEPS, getPortalProductRequest, requirePortalContext } from "@/modules/portal";
import { Dl, LinkButton, PageHeader, cx } from "@/ui/core";
import { MoreDetails } from "@/ui/guide";
import { Callout, Panel } from "@/ui/kit";
import { Banner, StatusChip } from "@/ui/status";
import { FileUpload, MessageForm, SampleAnswerForms, SayYesForm, WithdrawForm } from "../forms";

export const metadata = { title: "New product request" };

const FILE_KINDS = [
  ["reference_photo", "A photo of what you mean"],
  ["label_artwork", "Your label artwork"],
  ["other", "Something else"],
] as const;
const FILE_WORD: Record<string, string> = { reference_photo: "Photo", label_artwork: "Label artwork", other: "File" };

/** ADR-145: one request of the customer: where it is, what happens next, the offer, the sample answer, messages, files. */
export default async function PortalProductRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const ctx = await requirePortalContext();
  const { id } = await params;
  const { sent: asked } = await searchParams;
  let v: Awaited<ReturnType<typeof getPortalProductRequest>>;
  try {
    v = await getPortalProductRequest(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  const closed = v.step < 0;
  return (
    <>
      <PageHeader
        title={v.title}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusChip status={v.status} kind="product_request_customer" /> {v.requestNumber} · asked {fmtDate(v.askedAt)} by {v.askedBy === "You" ? "you" : v.askedBy}
          </span>
        }
        actions={<LinkButton href="/portal/new-product" variant="secondary">All requests</LinkButton>}
      />
      {asked && (
        <div className="mb-4" role="status">
          <Banner tone="ok" title={`Thank you. Request ${v.requestNumber} was sent to Bryel's Care.`}>
            Our sales team looks at it and writes to you here. You can add a photo or your label artwork below.
          </Banner>
        </div>
      )}
      <Callout tone={v.status === "declined" ? "bad" : v.canSayYes || v.canAnswerSample ? "warn" : "next"} label="What happens next" testId="npr-next">
        {v.next}
      </Callout>
      {v.status === "declined" && v.closedReason && (
        <div className="mb-4">
          <Banner tone="bad" title="Why we cannot make it">{v.closedReason}</Banner>
        </div>
      )}
      {!closed && (
        <ol aria-label="Where your request is" className="mb-4 grid grid-cols-4 gap-1 rounded-[8px] border border-line bg-surface p-2 text-center text-[12px] sm:text-[13px]" data-testid="npr-steps">
          {PORTAL_REQUEST_STEPS.map((label, i) => {
            const done = i < v.step || v.status === "done";
            return (
              <li key={label} aria-current={i === v.step ? "step" : undefined} className={cx("flex flex-col items-center gap-1 rounded-[6px] px-1 py-1.5", i === v.step && "bg-[var(--nav-active-bg)] font-semibold text-fg", done && i !== v.step && "text-fg-2", i > v.step && "text-muted")}>
                <span className={cx("flex size-6 items-center justify-center rounded-full border text-[12px]", done ? "border-primary bg-primary text-white" : i === v.step ? "border-primary text-primary-text" : "border-line-strong")} aria-hidden>
                  {done ? <Check size={14} /> : i + 1}
                </span>
                <span>{label}</span>
                {i === v.step && <span className="sr-only">(now)</span>}
              </li>
            );
          })}
        </ol>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          {v.offer && (
            <Panel title="Our price offer" testId="npr-offer">
              <Dl
                items={[
                  ["Price per piece", <span key="p" className="text-[16px] font-semibold tabular">{fmtMoney(v.offer.unitPrice, { currency: v.currency })}</span>],
                  ["Smallest order", `${(v.offer.moq ?? 0).toLocaleString("en-PH")} pieces`],
                  ["Days to make", `About ${v.offer.leadTimeDays} days after you order`],
                  ...(v.offer.note ? ([["Note", v.offer.note]] as [string, string][]) : []),
                  ...(v.offer.offeredAt ? ([["Sent", fmtDate(v.offer.offeredAt)]] as [string, string][]) : []),
                ]}
              />
              {v.canSayYes && (
                <div className="mt-4 border-t border-line pt-4">
                  <SayYesForm requestId={v.id} />
                  <p className="mt-2 text-[13px] text-fg-2">Not OK with the offer? Write to us below.</p>
                </div>
              )}
            </Panel>
          )}
          {v.canAnswerSample && (
            <Panel title={v.sampleRound > 1 ? `Your sample (try ${v.sampleRound})` : "Your sample"} testId="npr-sample">
              <p className="mb-3 text-[14px]">We sent you a sample. When you have tried it, tell us:</p>
              <SampleAnswerForms requestId={v.id} />
            </Panel>
          )}
          {v.status === "done" && v.productName && (
            <Banner tone="ok" title={`Ready: ${v.productName}`}>
              The product is set up{v.productCode ? ` (code ${v.productCode})` : ""}. Ask your sales contact to add it to your price list, then order it like your other products.
            </Banner>
          )}
          <Panel title="Messages" count={v.messages.length} testId="npr-messages">
            {v.messages.length === 0 ? (
              <p className="text-[13px] text-fg-2">No messages yet.</p>
            ) : (
              <ul className="mb-3 flex flex-col gap-2">
                {v.messages.map((m) => (
                  <li key={m.id} className={cx("rounded-[8px] border px-3 py-2 text-[14px]", m.from === "Bryel's Care" ? "border-line bg-surface-2" : "border-[var(--info-bd)] bg-[var(--info-bg)]")}>
                    <p className="whitespace-pre-line">{m.body}</p>
                    <p className="mt-1 text-[12px] text-fg-2">
                      {m.from} · {fmtDateTime(m.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {v.canAnswer && <MessageForm requestId={v.id} />}
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="What you asked for">
            <Dl
              items={[
                ["What it is", v.kindLabel],
                ["About it", <span key="d" className="whitespace-pre-line">{v.description}</span>],
                ["Size and packaging", v.sizePackaging ?? "—"],
                ["Wishes", v.wishes ?? "—"],
                ["How many", `${v.qtyPieces.toLocaleString("en-PH")} pieces`],
                ["Wanted by", v.wantedBy ? fmtDate(v.wantedBy) : "—"],
                ["Price you hope for", v.targetUnitPrice ? `${fmtMoney(v.targetUnitPrice, { currency: v.currency })} a piece` : "—"],
              ]}
            />
          </Panel>
          <Panel title="Photos and files" count={v.files.length} testId="npr-files">
            {v.files.length === 0 ? (
              <p className="mb-3 text-[13px] text-fg-2">No files yet.</p>
            ) : (
              <ul className="mb-3 flex flex-col divide-y divide-line">
                {v.files.map((f) => (
                  <li key={f.id} className="py-2 text-[14px]">
                    <a href={`/api/portal/v1/product-requests/${v.id}/files/${f.id}`} className="font-medium text-primary-text hover:underline">
                      {f.fileName}
                    </a>
                    <span className="block text-[12px] text-fg-2">
                      {FILE_WORD[f.kind] ?? "File"} · {f.from} · {fmtDate(f.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {v.canAnswer && <FileUpload endpoint={`/api/portal/v1/product-requests/${v.id}/files`} kinds={FILE_KINDS} />}
          </Panel>
          <MoreDetails title="History">
            <ol className="flex flex-col gap-1 text-[13px]">
              {v.history.map((h, i) => (
                <li key={i}>
                  {fmtDateTime(h.at)} · {h.label}
                </li>
              ))}
            </ol>
          </MoreDetails>
          {v.canWithdraw && (
            <MoreDetails title="Take my request back">
              <WithdrawForm requestId={v.id} />
            </MoreDetails>
          )}
          {!v.canAnswer && !closed && <p className="text-[13px] text-fg-2">Your access is Viewer: you can follow this request but not answer. A buyer of your company can answer.</p>}
        </div>
      </div>
    </>
  );
}
