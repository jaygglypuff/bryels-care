"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { type ActionState, toActionState } from "@/lib/errors";
import { refreshCurrentPage } from "@/lib/in-place";
import { answerPortalProductRequest, askForNewProduct, requirePortalContext } from "@/modules/portal";
import type { CustomerAction } from "@/modules/sales";

/**
 * ADR-145 portal server actions for "Ask for a new product": thin adapters over src/modules/portal (the service checks
 * the capability, the company, the state machine and the limits). Files are uploaded by the route
 * /api/portal/v1/product-requests/[id]/files (server actions keep a 1 MB body limit; photos may be 10 MB).
 */

async function originOk() {
  const origin = (await headers()).get("origin");
  return !(process.env.APP_ORIGIN && origin && origin !== process.env.APP_ORIGIN);
}
const opt = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === null || String(v).trim() === "" ? null : String(v);
};

export async function portalAskForProduct(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await originOk())) return { ok: false, message: "Request origin not allowed." };
  const ctx = await requirePortalContext();
  let id: string;
  try {
    const r = await askForNewProduct(
      ctx,
      {
        productKind: String(fd.get("productKind") ?? ""),
        kindOther: opt(fd, "kindOther"),
        title: String(fd.get("title") ?? ""),
        description: String(fd.get("description") ?? ""),
        sizePackaging: opt(fd, "sizePackaging"),
        wishes: opt(fd, "wishes"),
        qtyPieces: String(fd.get("qtyPieces") ?? ""),
        wantedBy: opt(fd, "wantedBy"),
        targetUnitPrice: opt(fd, "targetUnitPrice"),
      },
      { idempotencyKey: opt(fd, "idempotencyKey") },
    );
    id = r.id;
  } catch (e) {
    return toActionState(e);
  }
  redirect(`/portal/new-product/${id}?asked=1`);
}

const DONE: Record<CustomerAction, string> = {
  message: "Your message was sent to Bryel's Care.",
  withdraw: "You took the request back.",
  yes_make_sample: "Thank you. We will make a sample for you.",
  sample_ok: "Thank you. We will now get the product ready.",
  sample_not_ok: "Thank you. We will make a new sample with your changes.",
};

export async function portalAnswerProductRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await originOk())) return { ok: false, message: "Request origin not allowed." };
  const ctx = await requirePortalContext();
  const action = String(fd.get("action") ?? "") as CustomerAction;
  try {
    await answerPortalProductRequest(ctx, String(fd.get("requestId") ?? ""), { action, body: opt(fd, "body") });
  } catch (e) {
    return toActionState(e);
  }
  refreshCurrentPage();
  return { ok: true, message: DONE[action] ?? "Saved." };
}
