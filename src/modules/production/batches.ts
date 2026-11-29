import "server-only";
import Decimal from "decimal.js";
import { ScaleError, type ScaledLine, scaleLine } from "@/modules/masterdata/add-methods";
import { db, type Tx } from "@/db/client";
import { batchMaterials, batchStateTransitions, batches } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { audit } from "@/lib/audit";
import { DomainError } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import { getEffectiveRouting, getInspectionPlan, isEffectiveOn, loadFormulaRevisionForSnapshot, productReadiness } from "@/modules/masterdata";
import { type FormulaSnapshot, idempotent, lockBatch } from "./shared";
import { transitionBatch } from "./state";
import { assertWorkOrderAcceptsBatch, syncWorkOrderProgress } from "./work-orders";
import { getSetting } from "@/lib/settings";
import { pickProgressInTx } from "./materials-list";
import { expectedPieces, isPackagingKind, PACKAGING_LINE_STATUS, PER_PIECE_LINE_NO, perPieceQty, perPieceSetup } from "./packaging-lines";
import { isWholePieceLine, wholePackagingPieces } from "./packaging-pieces";

export type CreateBatchInput = {
  formulaRevisionId: string;
  /** Planned batch size in kilograms (decimal string). */
  plannedSizeKg: string;
  /** YYYY-MM-DD */
  plannedStartOn: string;
  /** Work order the batch executes (W2A, US-3-06); use createBatchFromWorkOrder. */
  workOrderId?: string | null;
  idempotencyKey?: string | null;
};

/**
 * Creates a planned batch at the current site in one transaction: checks the chosen formula
 * revision is approved and effective on the planned start date (V-REV), resolves the routing
 * revision and finished-product inspection plan effective on that date, allocates the batch
 * number, freezes all of them into formula_snapshot (plus the revision ids), scales ingredient
 * requirements to the planned size, records the first state transition and audits.
 */
export async function createBatch(ctx: AuthContext, input: CreateBatchInput): Promise<{ batchId: string; batchNumber: string }> {
  ctx.require("production.batch.create");
  const siteId = ctx.currentSiteId;
  ctx.requireSite(siteId);

  let sizeKg: Decimal;
  try {
    sizeKg = new Decimal(input.plannedSizeKg);
  } catch {
    throw new DomainError("validation", "Enter the planned batch size in kg.");
  }
  if (!sizeKg.isFinite() || sizeKg.lte(0)) throw new DomainError("validation", "Planned batch size must be greater than zero.");
  if (sizeKg.decimalPlaces() > 3) throw new DomainError("validation", "Planned batch size can have at most 3 decimals (grams).");
  const plannedSizeG = sizeKg.mul(1000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.plannedStartOn) || Number.isNaN(Date.parse(input.plannedStartOn))) {
    throw new DomainError("validation", "Enter a valid planned start date.");
  }

  return db.transaction(async (tx) => {
    const { result } = await idempotent(tx, ctx, input.idempotencyKey, "production.batch.create", async () => {
      // W2A (US-3-06, W05-03): batches come from work orders; direct creation only while the transition setting allows it.
      if (!input.workOrderId && !(await getSetting(tx, ctx.organizationId, "production.batch.allow_without_work_order", siteId))) {
        throw new DomainError("validation", "Batches are created from a planned or released work order. Open the work order and choose Create batch.");
      }
      return insertBatch(tx, ctx, siteId, { formulaRevisionId: input.formulaRevisionId, plannedSizeG, plannedStartOn: input.plannedStartOn, workOrderId: input.workOrderId ?? null });
    });
    return result;
  });
}

/**
 * The batch insert of createBatch in the caller's transaction (also used by the one-step production
 * order approval, ADR-074, which creates the order's batches together with planning and reservation).
 * The caller has checked permission and site scope and validated the size and date.
 */
export async function insertBatch(tx: Tx, ctx: AuthContext, siteId: string, input: { formulaRevisionId: string; plannedSizeG: Decimal; plannedStartOn: string; workOrderId: string | null }): Promise<{ batchId: string; batchNumber: string }> {
  const { plannedSizeG } = input;
  const rev = await loadFormulaRevisionForSnapshot(tx, ctx.organizationId, input.formulaRevisionId);
  if (!rev) throw new DomainError("not_found", "Formula revision not found.");
  const revLabel = `Formula ${rev.formula.code} revision ${rev.rev.revisionNo}`;
  if (rev.rev.status !== "approved") {
    throw new DomainError("state", `${revLabel} is ${rev.rev.status.replace(/_/g, " ")}; only an approved revision can be used for a batch.`);
  }
  // V-REV: the revision must be effective on the planned start date (docs/process-maps.md §1.5).
  if (!isEffectiveOn(rev.rev, input.plannedStartOn)) {
    const range = `${rev.rev.effectiveFrom ?? "?"}${rev.rev.effectiveTo ? ` until ${rev.rev.effectiveTo}` : " onwards"}`;
    throw new DomainError("validation", `${revLabel} is not effective on ${input.plannedStartOn} (effective ${range}). Choose the revision effective on that date.`, {
      rule: "V-REV",
      fieldErrors: { plannedStartOn: "No effective revision on this date." },
    });
  }
  const routing = await getEffectiveRouting(ctx, rev.product.id, input.plannedStartOn, { tx });
  if (!routing) {
    // ADR-116: the plain sentence (which part is missing, who acts next) instead of the raw routing message.
    const ready = await productReadiness(ctx, rev.product.id, input.plannedStartOn, tx);
    throw new DomainError("validation", ready.sentence ?? `${rev.product.name} has no approved steps for ${input.plannedStartOn}.`, { rule: "V-REV", recipe: ready.recipe.kind, steps: ready.steps.kind });
  }
  const wo = input.workOrderId
    ? await assertWorkOrderAcceptsBatch(tx, ctx, input.workOrderId, { siteId, formulaRevisionId: rev.rev.id, routingRevisionId: routing.rev.id, plannedSizeG, plannedStartOn: input.plannedStartOn })
    : null;
  // ADR-078 / ADR-080 §4: second-person weighing check all | marked (formula line flag) | none, frozen per line.
  const weighCheck = await getSetting(tx, ctx.organizationId, "production.weighing.second_person_check", siteId);
  const lineNeedsCheck = (flag: boolean) => weighCheck === "all" || (weighCheck === "marked" && flag);
  const plan = await getInspectionPlan(ctx, { planKind: "finished_product", productId: rev.product.id, date: input.plannedStartOn }, { tx });
  const { lines } = rev;
  const steps = routing.steps;
  if (lines.length === 0) throw new DomainError("state", "The formula revision has no ingredient lines.");
  if (steps.length === 0) throw new DomainError("state", "The routing revision has no steps.");

  // W2G (US-1-22/23): the product must be active, and no ingredient draft, blocked or discontinued.
  if (rev.product.status !== "active") throw new DomainError("validation", `${rev.product.name} is ${rev.product.status} in master data; batches are made only for active products.`);
  const notActive = rev.lines.filter(({ material }) => material.status !== "active");
  if (notActive.length) {
    throw new DomainError("validation", `Ingredient${notActive.length > 1 ? "s" : ""} not available in master data: ${notActive.map(({ material }) => `${material.name} (${material.status})`).join(", ")}.`);
  }
  const refSize = new Decimal(rev.rev.referenceBatchSizeG);
  const factor = plannedSizeG.div(refSize);
  // Proportional lines scale with the batch size; fixed lines copy (docs/data-model.md §4.4).
  // ADR-137: lines counted or measured in units scale their units (rounded to whole units when the recipe says so, the
  // exact number kept); the stock amount follows the units. A rounding to nothing refuses the batch with the line named.
  const scaled = lines.map(({ line, material }) => {
    let s: ScaledLine;
    try {
      s = scaleLine(line, factor);
    } catch (e) {
      if (e instanceof ScaleError) throw new DomainError("validation", `${material.name}: ${e.message} Make a bigger batch, or ask the recipe writer to change how it rounds.`, { rule: "ADR-137", fieldErrors: { plannedSizeKg: "Too small for whole units." } });
      throw e;
    }
    // QA6 P-01 (ADR-141): packaging counted in pieces is taken in whole pieces (15.003 wrappers → 15, 0.625 box → 1).
    const target = line.addMethod === "weigh" && isWholePieceLine({ materialKind: material.materialKind, baseUom: material.baseUom, scaling: line.scaling }) ? wholePackagingPieces(s.targetG) : s.targetG;
    // For an absolute tolerance the stored percentage is only the display equivalent.
    const pct = line.toleranceAbsG !== null ? (target.gt(0) ? new Decimal(line.toleranceAbsG).div(target).mul(100).toDecimalPlaces(6) : new Decimal(0)) : new Decimal(line.tolerancePct ?? 0);
    return { line, material, target, pct, s };
  });
  // ADR-088 §3: packaging lines. The recipe's packaging lines (material kind packaging) are batch lines
  // as they are; when the recipe has none, the per-piece setup of the product adds them (A-G5-01).
  const recipeHasPackaging = scaled.some(({ material }) => isPackagingKind(material.materialKind));
  const pieces = expectedPieces(plannedSizeG, rev.rev.theoreticalYieldPct, rev.product.unitNetMassG);
  const perPiece = recipeHasPackaging ? [] : await perPieceSetup(tx, ctx.organizationId, siteId, rev.product.skuCode);
  const extraPackaging = perPiece.map((p, i) => ({ ...p, lineNo: PER_PIECE_LINE_NO + i + 1, qty: perPieceQty(pieces, p.perPiece, p.extraPct) })).filter((p) => p.qty.gt(0));
  const snapshot: FormulaSnapshot = {
    schemaVersion: "bom_snapshot/v2",
    formulaId: rev.formula.id,
    formulaCode: rev.formula.code,
    formulaName: rev.formula.name,
    formulaRevisionId: rev.rev.id,
    revisionNo: rev.rev.revisionNo,
    effectiveFrom: rev.rev.effectiveFrom,
    referenceBatchSizeG: rev.rev.referenceBatchSizeG,
    theoreticalYieldPct: rev.rev.theoreticalYieldPct,
    takenAt: new Date().toISOString(),
    routing: {
      routingId: routing.routing.id,
      routingCode: routing.routing.code,
      routingName: routing.routing.name,
      routingRevisionId: routing.rev.id,
      revisionNo: routing.rev.revisionNo,
      effectiveFrom: routing.rev.effectiveFrom,
    },
    inspectionPlan: plan
      ? {
          id: plan.plan.id,
          code: plan.plan.code,
          revisionNo: plan.plan.revisionNo,
          isPlaceholder: plan.plan.isPlaceholder,
          tests: plan.tests.map((t) => ({ testCode: t.testCode, name: t.name, valueKind: t.valueKind, uom: t.uom, specMin: t.specMin, specMax: t.specMax, specText: t.specText, isRequired: t.isRequired })),
        }
      : null,
    lines: scaled.map(({ line, material, target, pct, s }) => ({
      bomLineId: line.id,
      lineNo: line.lineNo,
      materialId: material.id,
      materialCode: material.code,
      materialName: material.name,
      inciName: material.inciName,
      quantityG: line.quantityG,
      tolerancePct: pct.toString(),
      toleranceAbsG: line.toleranceAbsG,
      scaling: line.scaling,
      phaseCode: line.phaseCode,
      targetQtyG: target.toString(),
      requiresChecker: isPackagingKind(material.materialKind) ? false : lineNeedsCheck(line.requiresChecker),
      materialKind: material.materialKind,
      // ADR-137: how it is added, as frozen on the batch (absent on older batches = weighed).
      ...(line.addMethod !== "weigh"
        ? {
            addMethod: line.addMethod,
            method: {
              unit: line.methodUnit,
              perUnit: line.methodUnitQty,
              target: s.methodTarget?.toString() ?? null,
              roundedFrom: s.roundedFrom?.toString() ?? null,
              rounding: line.rounding,
              toleranceUnits: line.toleranceUnits,
              maxQtyG: s.maxG?.toString() ?? null,
              spec: line.methodSpec ?? null,
              materialUnitId: line.materialUnitId,
            },
          }
        : {}),
      ...(line.operatorNote ? { operatorNote: line.operatorNote } : {}),
    })),
    packaging: [
      ...scaled.filter(({ material }) => isPackagingKind(material.materialKind)).map(({ line, material, target }) => ({ lineNo: line.lineNo, materialId: material.id, materialCode: material.code, materialName: material.name, qty: target.toString(), baseUom: material.baseUom, source: "recipe" as const })),
      ...extraPackaging.map((p) => ({ lineNo: p.lineNo, materialId: p.materialId, materialCode: p.materialCode, materialName: p.materialName, qty: p.qty.toString(), baseUom: p.baseUom, source: "per_piece" as const, perPiece: p.perPiece, extraPct: p.extraPct, pieces: pieces.toString() })),
    ],
    steps: steps.map((s) => ({
      routingStepId: s.id,
      stepNo: s.stepNo,
      name: s.name,
      stepKind: s.stepKind,
      area: s.area,
      instruction: s.instruction,
      requiresChecker: s.requiresChecker,
      requiresEquipment: s.requiresEquipment,
      equipmentKind: s.equipmentKind,
      // ADR-137: QA signs the check of this step; a step built in the step builder.
      ...(s.qaSigns ? { qaSigns: true } : {}),
      ...(s.isCustom ? { isCustom: true } : {}),
      workInstruction: s.workInstruction
        ? { code: s.workInstruction.code, name: s.workInstruction.name, revisionNo: s.workInstruction.revisionNo, revisionId: s.workInstruction.revisionId, bodyMarkdown: s.workInstruction.bodyMarkdown }
        : null,
      parameters: s.parameters.map((p) => ({ id: p.id, code: p.code, name: p.name, valueKind: p.valueKind, uom: p.uom, minValue: p.minValue, targetValue: p.targetValue, maxValue: p.maxValue, isRequired: p.isRequired, ...(p.options ? { options: p.options as string[] } : {}) })),
      checklistItems: s.checklistItems.map((c) => ({ id: c.id, itemNo: c.itemNo, text: c.text, requiresPhoto: c.requiresPhoto, isBlocking: c.isBlocking })),
    })),
  };
  const theoreticalYieldG = plannedSizeG.mul(rev.rev.theoreticalYieldPct).div(100).toDecimalPlaces(6);

  const batchNumber = await nextNumber(tx, ctx.organizationId, "BATCH");
  const [b] = await tx
    .insert(batches)
    .values({
      organizationId: ctx.organizationId,
      siteId,
      batchNumber,
      productId: rev.product.id,
      formulaRevisionId: rev.rev.id,
      routingRevisionId: routing.rev.id,
      inspectionPlanId: plan?.plan.id ?? null,
      formulaSnapshot: snapshot,
      plannedSizeG: plannedSizeG.toString(),
      status: "planned",
      plannedStartOn: input.plannedStartOn,
      theoreticalYieldG: theoreticalYieldG.toString(),
      workOrderId: wo?.id ?? null,
      createdBy: ctx.userId,
    })
    .returning();
  await tx.insert(batchMaterials).values([
    ...scaled.map(({ line, material, target, pct, s }) => ({
      batchId: b.id,
      bomLineId: line.id,
      lineNo: line.lineNo,
      materialId: line.materialId,
      theoreticalQtyG: target.toString(),
      tolerancePct: pct.toString(),
      // As needed: the band up to the SCALED maximum (older readers of the line); the method decides with max_qty_g.
      toleranceAbsG: line.addMethod === "as_needed" && s.maxG ? s.maxG.minus(target).toString() : line.toleranceAbsG,
      status: isPackagingKind(material.materialKind) ? PACKAGING_LINE_STATUS : "pending",
      // ADR-137: the method frozen on the batch line (what the floor, the paper record and the BMR show).
      addMethod: line.addMethod,
      methodUnit: line.methodUnit,
      methodUnitQty: line.methodUnitQty,
      methodTargetQty: s.methodTarget?.toString() ?? null,
      methodRoundedFrom: s.roundedFrom?.toString() ?? null,
      methodToleranceUnits: line.toleranceUnits,
      maxQtyG: s.maxG?.toString() ?? null,
      methodSpec: line.methodSpec ?? null,
      operatorNote: line.operatorNote,
    })),
    ...extraPackaging.map((p) => ({
      batchId: b.id,
      bomLineId: null,
      lineNo: p.lineNo,
      materialId: p.materialId,
      theoreticalQtyG: p.qty.toString(),
      tolerancePct: "0",
      toleranceAbsG: null,
      status: PACKAGING_LINE_STATUS,
    })),
  ]);
  await tx.insert(batchStateTransitions).values({ batchId: b.id, fromState: null, toState: "planned", actorId: ctx.userId });
  await audit(tx, ctx, {
    action: "production.batch.created",
    entityType: "batch",
    entityId: b.id,
    entityNumber: batchNumber,
    siteId,
    after: {
      product: rev.product.skuCode,
      formula: `${rev.formula.code} rev ${rev.rev.revisionNo}`,
      plannedSizeG: plannedSizeG.toString(),
      plannedStartOn: input.plannedStartOn,
      theoreticalYieldG: theoreticalYieldG.toString(),
      workOrder: wo?.workOrderNumber ?? null,
    },
  });
  await audit(tx, ctx, {
    action: "production.batch.revisions_snapshotted",
    entityType: "batch",
    entityId: b.id,
    entityNumber: batchNumber,
    siteId,
    after: {
      formulaRevision: `${rev.formula.code} rev ${rev.rev.revisionNo}`,
      routingRevision: `${routing.routing.code} rev ${routing.rev.revisionNo}`,
      inspectionPlan: plan ? `${plan.plan.code} rev ${plan.plan.revisionNo}` : null,
    },
  });
  return { batchId: b.id, batchNumber };
}

/**
 * Confirms that the materials of a batch are at the line: planned → materials_staged
 * (docs/data-model.md §6.2). A batch WITHOUT a work order may be confirmed directly. A work-order
 * batch needs its Materials list complete (every line Taken or Not needed, ADR-080 §2; the last tick
 * normally moves it already, this is the fallback) or every ingredient staged by scan (W2A, W05-05).
 * In all cases the batch then becomes in_process when its first line clearance (Start check) is
 * signed (W2B, W05-06); nothing else starts a batch.
 */
export async function startBatch(ctx: AuthContext, batchId: string): Promise<{ batchNumber: string; status: "materials_staged" }> {
  ctx.require("production.batch.edit");
  return db.transaction(async (tx) => {
    const b = await lockBatch(tx, ctx, batchId);
    if (b.workOrderId && b.status === "planned") {
      const p = await pickProgressInTx(tx, b.id);
      if (!p.complete) {
        throw new DomainError("state", `Get the materials of batch ${b.batchNumber} first: tick every line on the Materials list (${p.taken + p.notNeeded} of ${p.lines} taken).`, { rule: "V-STATE" });
      }
      await transitionBatch(tx, ctx, b, "materials_staged", { reason: "Materials list complete" });
      await audit(tx, ctx, { action: "production.batch.materials_confirmed", entityType: "batch", entityId: b.id, entityNumber: b.batchNumber, siteId: b.siteId, before: { status: "planned" }, after: { status: "materials_staged", trigger: "materials_list" } });
      return { batchNumber: b.batchNumber, status: "materials_staged" as const };
    }
    if (b.status === "materials_staged") {
      throw new DomainError("state", `Batch ${b.batchNumber} is ready: it starts when the weighing-area line clearance is signed in the batch workspace.`);
    }
    if (b.status !== "planned") throw new DomainError("state", `Batch ${b.batchNumber} is already ${b.status.replace(/_/g, " ")}.`);
    await transitionBatch(tx, ctx, b, "materials_staged", { reason: "Materials confirmed at the line (batch without a work order)" });
    await audit(tx, ctx, {
      action: "production.batch.materials_confirmed",
      entityType: "batch",
      entityId: b.id,
      entityNumber: b.batchNumber,
      siteId: b.siteId,
      before: { status: "planned" },
      after: { status: "materials_staged" },
    });
    return { batchNumber: b.batchNumber, status: "materials_staged" as const };
  });
}
