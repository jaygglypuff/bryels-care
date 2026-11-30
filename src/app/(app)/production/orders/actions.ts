"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireContext } from "@/lib/auth/context";
import { type ActionState, toActionState } from "@/lib/errors";
import { refreshCurrentPage } from "@/lib/in-place";
import { addDailyLog, approveProductionOrder, assignProductionOrder, cancelWorkOrder, correctDailyLog, endWorkOrderEarly, createBatchFromWorkOrder, createProductionOrder, reserveWorkOrderShortages } from "@/modules/production";

/**
 * Server actions of the production order screens (ADR-074). Thin adapters: read the form, call the
 * service, return ActionState. Rules live in src/modules/production. In-place actions call
 * refreshCurrentPage() so the message and the new state arrive together (ADR-043).
 */

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};
const uuid = z.string().uuid("Choose a valid option.");

export async function createProductionOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireContext();
    ({ workOrderId: id } = await createProductionOrder(ctx, {
      productId: str(fd, "productId") ?? "",
      batchSizeKg: str(fd, "batchSizeKg") || null,
      batchCount: str(fd, "batchCount") || null,
      quantityUnits: str(fd, "quantityUnits") || null,
      neededBy: str(fd, "neededBy") || null,
      salesOrderId: str(fd, "salesOrderId") || null,
      salesOrderLineId: str(fd, "salesOrderLineId") || null,
      plannedStart: str(fd, "plannedStart") ?? "",
      plannedEnd: str(fd, "plannedEnd") || null,
      productionLineId: str(fd, "productionLineId") || null,
      notes: str(fd, "notes") || null,
      idempotencyKey: str(fd, "idempotencyKey") || null,
      batchMode: str(fd, "batchMode") || null,
      batchSizes: fd.getAll("batchSizes").map(String),
      madeFor: str(fd, "madeFor") || null,
      madeForNote: str(fd, "madeForNote") || null,
    }));
  } catch (e) {
    return toActionState(e);
  }
  revalidatePath("/production/orders");
  redirect(`/production/orders/${id}`);
}

export async function approveProductionOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const r = await approveProductionOrder(ctx, uuid.parse(str(fd, "workOrderId")), { note: str(fd, "note") || null, idempotencyKey: str(fd, "idempotencyKey") || null });
    refreshCurrentPage();
    const b = r.batches.map((x) => x.batchNumber).join(", ");
    return { ok: true, message: `Approved. Materials are set aside${b ? ` and batch ${b} is ready to start` : ""}.${r.shortages.length ? ` Still missing: ${r.shortages.join(" ")}` : ""}` };
  } catch (e) {
    return toActionState(e);
  }
}

function defectsFrom(fd: FormData) {
  const types = fd.getAll("defectType").map(String);
  const qtys = fd.getAll("defectQty").map(String);
  return types.map((t, i) => ({ defectType: t, quantity: (qtys[i] ?? "").trim() })).filter((d) => d.defectType && d.quantity !== "" && d.quantity !== "0");
}

function entryFrom(fd: FormData) {
  return {
    batchId: str(fd, "batchId") || null,
    logDate: str(fd, "logDate") || null,
    shift: str(fd, "shift") || null,
    notes: str(fd, "notes") || null,
    goodQty: str(fd, "goodQty") || null,
    defects: defectsFrom(fd),
  };
}

export async function addDailyLogAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    await addDailyLog(ctx, { workOrderId: uuid.parse(str(fd, "workOrderId")), ...entryFrom(fd), idempotencyKey: str(fd, "idempotencyKey") || null });
    refreshCurrentPage();
    return { ok: true, message: "Saved to the daily log." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function correctDailyLogAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    await correctDailyLog(ctx, { logId: uuid.parse(str(fd, "logId")), reason: str(fd, "reason") ?? "", ...entryFrom(fd), idempotencyKey: str(fd, "idempotencyKey") || null });
    refreshCurrentPage();
    return { ok: true, message: "Correction saved. The old entry is kept and no longer counts." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function cancelProductionOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const r = await cancelWorkOrder(ctx, uuid.parse(str(fd, "workOrderId")), str(fd, "reason") ?? "");
    refreshCurrentPage();
    return { ok: true, message: `Production order ${r.workOrderNumber} cancelled. Materials set aside for it are free again.` };
  } catch (e) {
    return toActionState(e);
  }
}

/** QA6 P-05 (ADR-141): end an order being made with what was made (batches not started are dropped). */
export async function endProductionOrderEarlyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const r = await endWorkOrderEarly(ctx, uuid.parse(str(fd, "workOrderId")), { reason: str(fd, "reason") ?? "", idempotencyKey: str(fd, "idempotencyKey") });
    refreshCurrentPage();
    const dropped = r.batchesDropped.length ? ` Batch ${r.batchesDropped.join(", ")} will not be made.` : "";
    return { ok: true, message: `Production order ${r.workOrderNumber} ended with ${r.batchesMade} of ${r.batchCount} batches made.${dropped} Materials set aside for it are free again.` };
  } catch (e) {
    return toActionState(e);
  }
}

/** ADR-082: assign the order to the person who makes it, or back to anyone (empty value). */
export async function assignProductionOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const assigneeId = str(fd, "assigneeId")?.trim() || null;
    const r = await assignProductionOrder(ctx, uuid.parse(str(fd, "workOrderId")), { assigneeId });
    refreshCurrentPage();
    return { ok: true, message: !r.changed ? "No change." : assigneeId ? "Assigned. They get a notification and see it first in My work." : "Anyone at the site can take this order now." };
  } catch (e) {
    return toActionState(e);
  }
}

/**
 * "Plan the batch" on the order page (re-audit N2, ADR-105): an approved order with no live batch (every batch was
 * abandoned before it started, or fewer batches than ordered) gets its next batch here instead of on the old order
 * view. The service checks production.batch.create, the site and the order state (createBatchFromWorkOrder →
 * createBatch → assertWorkOrderAcceptsBatch); the batch uses the recipe and steps versions frozen when the order was
 * approved. A double click replays the same idempotency key.
 */
export async function planBatchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const r = await createBatchFromWorkOrder(ctx, { workOrderId: uuid.parse(str(fd, "workOrderId")), idempotencyKey: str(fd, "idempotencyKey") || null });
    refreshCurrentPage();
    return { ok: true, message: `Batch ${r.batchNumber} is planned. Next: get its materials.` };
  } catch (e) {
    return toActionState(e);
  }
}

/** "Set aside again" (was "Reserve again (new stock)" on the old order view): sets aside newly received stock for what is still missing. */
export async function setAsideAgainAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireContext();
    const r = await reserveWorkOrderShortages(ctx, uuid.parse(str(fd, "workOrderId")));
    refreshCurrentPage();
    const n = r.reservations.length;
    return { ok: true, message: n ? `${n} more ${n === 1 ? "lot is" : "lots are"} set aside.` : r.shortages.length ? "No new stock to set aside yet." : "Everything is already set aside." };
  } catch (e) {
    return toActionState(e);
  }
}
