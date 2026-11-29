import { plainWords } from "@/modules/production/plain-words";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { canTickMaterials, getMaterialsList, materialsSummary, nextBatchScreen, type MaterialsListView } from "@/modules/production";
import { LinkButton } from "@/ui/core";
import { Explain, PageIntro } from "@/ui/guide";
import { Help } from "@/ui/help/help";
import { Banner } from "@/ui/status";
import { Forbidden } from "../../../../forbidden";
import { FlowHeader, NoBatch, orderHrefOf, pickBatch } from "../flow-shared";
import { MaterialsList } from "./materials-list";

export const metadata: Metadata = { title: "Materials list" };
export const dynamic = "force-dynamic";

/** S3 Materials list (ADR-080 §2, UX review S3): tick each ingredient as Taken, or All taken. */
export default async function MaterialsPage({ params, searchParams }: { params: Promise<{ workOrderId: string }>; searchParams: Promise<{ batch?: string }> }) {
  const ctx = await requireContext();
  if (!canTickMaterials(ctx) && !ctx.can("production.batch.view")) return <Forbidden what="the materials list" />;
  const { workOrderId } = await params;
  const { batch: batchParam } = await searchParams;
  let orderHref = orderHrefOf(workOrderId);
  let picked;
  try {
    picked = await pickBatch(ctx, workOrderId, batchParam, (f) => f.status === "planned");
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  if (!picked.batch) return <NoBatch orderHref={orderHref}>Nothing to take. This order has no materials set aside yet. Approve the order first.</NoBatch>;
  orderHref = picked.backHref;
  let v: MaterialsListView;
  try {
    v = await getMaterialsList(ctx, picked.batch.batchId);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const next0 = nextBatchScreen(picked.batch);
  // Round 5 problems 9 and 10: "Next: Check the area is clean" — never a bare "Start" ("Start what?").
  const next = next0.action === "start" && picked.batch.currentStep ? { ...next0, label: `Next: ${plainWords(picked.batch.currentStep.name)}` } : next0;
  const done = v.progress.taken + v.progress.notNeeded;
  // Re-audit N1: "Every line is taken" only when it is true; a batch past this list without ticks says so.
  const summary = materialsSummary(v.batch.status, v.progress);
  return (
    <div className="mx-auto max-w-5xl pb-28 text-[16px]">
      <FlowHeader
        title="Get materials"
        batchNumber={v.batch.batchNumber}
        orderHref={orderHref}
        progress={<span data-testid="pick-progress">{summary.kind === "all_taken" ? "Materials ready" : summary.kind === "past_without_list" ? "Done" : `${done} of ${v.progress.lines} taken`}</span>}
        actions={<Help screen="production.materials_list" />}
      />
      <PageIntro>{v.productName}: take each item from its shelf, also the wrappers and labels, bring it to the making area and tap Taken.</PageIntro>
      <div className="-mt-2 mb-3">
        <Explain term="lot" />
      </div>
      {summary.kind !== "open" && (
        <div className="mb-4" data-testid="materials-summary">
          <Banner tone={summary.kind === "all_taken" ? "ok" : "info"} title={summary.title} action={next.href ? <LinkButton href={next.href} variant="cta" size="lg">{next.label}</LinkButton> : undefined}>
            {summary.text} {next.label.startsWith("Next: ") ? `${next.label}.` : `Next: ${next.label}.`}
          </Banner>
        </div>
      )}
      {!v.ready && v.blockedReason && (
        <div className="mb-4">
          <Banner tone="warn" title="You can't tick this list now">{v.blockedReason}</Banner>
        </div>
      )}
      {!v.ready && !v.blockedReason && v.tickDeniedReason && (
        <div className="mb-4">
          <Banner tone="neu" title="View only">{v.tickDeniedReason}</Banner>
        </div>
      )}
      {v.lines.length > 0 && summary.kind !== "past_without_list" && !v.lines.some((l) => l.materialKind === "packaging") && (
        <p className="mb-3 rounded-[8px] border border-line bg-surface-2/60 p-3 text-[15px] text-fg-2" data-testid="no-packaging-lines">
          No wrappers or labels are on this list (this product has no packaging set up per piece). Take the wrappers or labels you need; on the packaging step you tap the one you took.
        </p>
      )}
      {v.lines.length === 0 ? (
        <NoBatch orderHref={orderHref}>Nothing to take. This batch has no ingredients.</NoBatch>
      ) : (
        <MaterialsList
          batchId={v.batch.id}
          canTick={v.canTick}
          scanLots={v.settings.scanLots}
          typedChecks={v.settings.typedChecks}
          moveStock={v.settings.moveStock}
          allDone={v.progress.complete || v.ready}
          notDoneWord={summary.lineWord}
          lines={v.lines.map((l) => ({
            id: l.batchMaterialId,
            name: l.materialName,
            how: l.how,
            qty: l.qty,
            uom: l.baseUom,
            state: l.state,
            by: l.by,
            reason: l.reason,
            packaging: l.materialKind === "packaging",
            weighed: l.weighed,
            lots: l.lots.map((x) => ({ lotNumber: x.lotNumber, place: x.locationName || x.locationCode, section: x.sectionLabel, expiresOn: x.expiresOn, problem: x.problem })),
            plan: { sentence: l.plan.sentence, steps: l.plan.steps.map((st) => ({ lotNumber: st.lotNumber, text: st.text, place: st.place, take: st.take, onHand: st.onHand, all: st.all })) },
            moreHref: `/production/orders/${workOrderId}/weigh/more?batch=${v.batch.id}&line=${l.batchMaterialId}`,
          }))}
        />
      )}
    </div>
  );
}
