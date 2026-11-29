import { randomUUID } from "node:crypto";
import Link from "next/link";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { fmtDateTime } from "@/lib/qty";
import { getSupplierReturn, procurementNextActors, returnReasonOptions, returnableLots } from "@/modules/procurement";
import { NextApprover } from "@/ui/next-approver";
import { Card, CardTitle, Dl, EmptyState, Input, LinkButton, Textarea } from "@/ui/core";
import { RecordHeader } from "@/ui/record";
import { ActionForm } from "@/ui/form";
import { Explain, MoreDetails, NextStep, PageIntro } from "@/ui/guide";
import { MoreMenu } from "@/ui/more-menu";
import { NextStepBox } from "@/ui/next-step-box";
import { Banner, StatusChip } from "@/ui/status";
import { AddReturnLineForm } from "../return-forms";
import { Forbidden } from "../../../forbidden";
import { waitingFor } from "../../../waiting-for";
import { cancelReturnAction, decideReturnAction, postReturnAction, removeReturnLineAction, submitReturnAction } from "../../actions";
import { Amount, History, SrChip, Steps, SubNav, fmtBase, money } from "../../_ui";

export const metadata = { title: "Sent back to supplier" };

export const dynamic = "force-dynamic";

/** One return to a supplier: lots going back, the next step by state (add lots, approve, send back), cancel in ⋯ More. */
export default async function SupplierReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("procurement.supplier_return.view")) return <Forbidden what="returns to suppliers" permission="procurement.supplier_return.view" />;
  const { id } = await params;
  let v: Awaited<ReturnType<typeof getSupplierReturn>>;
  try {
    v = await getSupplierReturn(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") {
      return (
        <EmptyState title="Return not found" action={<LinkButton href="/procurement/returns" variant="secondary">All returns</LinkButton>}>
          It does not exist or is not at one of your sites. Ask purchasing.
        </EmptyState>
      );
    }
    throw e;
  }
  const { sr, can } = v;
  const lots = can.edit ? (await returnableLots(ctx, v.supplier.id)).filter((l) => l.returnable) : [];
  const reasonLabel = (await returnReasonOptions(ctx)).find((r) => r.code === sr.reasonCode)?.label ?? sr.reasonCode.replace(/_/g, " ");
  return (
    <>
      <RecordHeader
        back={{ href: "/procurement/returns", label: "Send back to supplier" }}
        typeLabel="Return to supplier"
        reference={sr.returnNumber}
        title={v.supplier.name}
        chip={<SrChip status={sr.status} />}
        actions={
          can.cancel ? (
            <MoreMenu compact>
              <p className="mb-2 text-[13px] text-muted">Cancel only a return started by mistake. It stays on record.</p>
              <ActionForm action={cancelReturnAction} hidden={{ returnId: sr.id }} submit="Cancel the return" variant="danger" confirm="Cancel this return? It stays on record as cancelled.">
                <Textarea name="reason" rows={2} placeholder="Why" aria-label="Why" required />
              </ActionForm>
            </MoreMenu>
          ) : undefined
        }
      />
      <PageIntro>
        This screen is for one return to a supplier: which lots go back, who approves, and the moment the goods leave. <Explain term="lot" />
      </PageIntro>
      {can.edit && v.lines.length === 0 ? (
        <NextStep text="Next: add the lots that go back." action={{ label: "Add a lot", href: "#add" }} />
      ) : can.submit ? (
        <NextStepBox text="Next: all lots added? Send the return for approval.">
          <ActionForm action={submitReturnAction} hidden={{ returnId: sr.id }} submit="Send for approval" variant="cta" />
        </NextStepBox>
      ) : can.decide ? (
        <NextStepBox text="Next: approve this return, or send it back with what to change.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ActionForm action={decideReturnAction} hidden={{ returnId: sr.id, decision: "approve" }} submit="Approve" variant="cta">
              <Input name="note" placeholder="Note (you can skip this)" aria-label="Note" />
            </ActionForm>
            <ActionForm action={decideReturnAction} hidden={{ returnId: sr.id, decision: "return" }} submit="Send back to change" variant="secondary">
              <Input name="note" placeholder="What must change?" aria-label="What must change" required />
            </ActionForm>
          </div>
        </NextStepBox>
      ) : can.post ? (
        <NextStepBox text="Next: when the goods leave, save it. The stock goes down.">
          <ActionForm action={postReturnAction} hidden={{ returnId: sr.id, idempotencyKey: randomUUID() }} submit="The goods left: take them out of stock" variant="cta" confirm="Take every lot on this return out of stock now? This is saved and cannot be edited later." />
        </NextStepBox>
      ) : sr.status === "submitted" ? (
        <NextStep text="This return waits for approval." waitingFor={<NextApprover next={await procurementNextActors(ctx, "supplier_return", sr.id)} inline />} />
      ) : sr.status === "approved" ? (
        <NextStep text="Approved." waitingFor={await waitingFor(ctx, "procurement.supplier_return.post", sr.siteId, "to send the goods and save it (not the approver)", "the warehouse or purchasing")} />
      ) : sr.status === "draft" ? (
        <NextStep text="This return is a draft." waitingFor={await waitingFor(ctx, "procurement.supplier_return.create", sr.siteId, "to add the lots and send it for approval", "purchasing")} />
      ) : null}
      <SubNav />
      <div className="flex flex-col gap-5">
        {sr.status === "posted" && <Banner tone="ok" title="Sent back">The stock went down for every lot. The money back from the supplier is followed up on their supplier bill.</Banner>}
        <Card>
          <CardTitle action={can.seePrices && sr.creditExpectedAmount ? <Amount>{money(sr.creditExpectedAmount, sr.currency)} back</Amount> : undefined}>Lots going back</CardTitle>
          {v.lines.length === 0 ? (
            <p className="text-[14px] text-fg-2">No lots yet.{can.edit ? " Add them below." : ""}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line rounded-[8px] border border-line">
              {v.lines.map((l) => (
                <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{l.materialName}</span> <StatusChip status={l.lotStatus} kind="lot" />
                    </p>
                    <p className="text-[14px] text-fg-2">
                      {fmtBase(l.qtyBase, l.baseUom)} from {l.locationName ?? l.locationCode}
                      {l.stockMovementId ? " · out of stock" : ""}
                      <span className="ml-1 font-mono text-[12px] text-muted">
                        · {l.lotNumber}
                        {l.supplierLot ? ` · supplier lot ${l.supplierLot}` : ""}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {can.seePrices && l.creditExpectedAmount && <Amount>{money(l.creditExpectedAmount, l.currency)}</Amount>}
                    {can.edit && <ActionForm action={removeReturnLineAction} hidden={{ returnId: sr.id, lineId: l.id }} submit="Remove" variant="ghost" />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {can.edit && (
            <div className="mt-4 border-t border-line pt-4">
              <span id="add" className="block scroll-mt-24" />
              {lots.length === 0 ? (
                <p className="text-[14px] text-fg-2">No lot of this supplier marked “Not OK” has stock here. QA marks a lot “Not OK” first; ask QA.</p>
              ) : (
                <AddReturnLineForm
                  returnId={sr.id}
                  seePrices={can.seePrices}
                  lots={lots.map((l) => ({ value: `${l.lotId}|${l.locationId}`, title: l.materialName ?? l.materialCode, detail: `${fmtBase(l.qty, l.baseUom)} on ${l.locationCode} · lot ${l.lotNumber}`, code: l.lotNumber }))}
                />
              )}
            </div>
          )}
        </Card>
        <MoreDetails title="Details, approvals and history">
          <Dl
            items={[
              ["Why", `${reasonLabel}${sr.reasonNote ? ` — ${sr.reasonNote}` : ""}`],
              ["From delivery", v.receipt ? <Link key="r" className="text-primary-text hover:underline" href={`/inventory/receive/${v.receipt.id}`}>{v.receipt.receiptNumber}</Link> : "—"],
              ["Purchase order", v.po ? <Link key="p" className="text-primary-text hover:underline" href={`/procurement/orders/${v.po.id}`}>{v.po.poNumber}</Link> : "—"],
              ["Supplier's return number", sr.supplierRmaReference ?? "—"],
              ...(can.seePrices ? ([["Money back expected", sr.creditExpectedAmount ? money(sr.creditExpectedAmount, sr.currency) : "not filled in (needs the higher approval)"]] as [string, string][]) : []),
              ["Sent back", sr.postedAt ? fmtDateTime(sr.postedAt) : "—"],
              ...(sr.cancelReason ? ([["Why cancelled", sr.cancelReason]] as [string, string][]) : []),
            ]}
          />
          <div>
            <p className="mb-2 text-[14px] font-semibold">Approval</p>
            <Steps steps={v.progress.steps} />
          </div>
          <div>
            <p className="mb-2 text-[14px] font-semibold">History</p>
            <History rows={v.transitions} />
          </div>
        </MoreDetails>
      </div>
    </>
  );
}
