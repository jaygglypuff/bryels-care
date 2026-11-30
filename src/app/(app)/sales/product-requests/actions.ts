"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { toActionState, type ActionState } from "@/lib/errors";
import { refreshCurrentPage } from "@/lib/in-place";
import {
  addProductRequestCheck,
  addProductRequestMessage,
  changeProductRequest,
  createProductRequest,
  decideProductRequestCheck,
  linkProductToRequest,
  linkRecipeToRequest,
  makeProductForRequest,
  type ProductRequestStatus,
} from "@/modules/sales";

/*
 * ADR-145 staff server actions for new product requests. Thin adapters: read the form, call the service (which checks
 * the permission, the site, the state machine and every rule), then redirect (create) or re-render the page (ADR-043).
 */

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const opt = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === null || String(v).trim() === "" ? null : String(v);
};

async function inPlace(fn: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await fn();
    refreshCurrentPage();
    return { ok: true, message };
  } catch (e) {
    return toActionState(e);
  }
}

export async function createProductRequestAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireContext();
    const r = await createProductRequest(
      ctx,
      {
        customerId: str(fd, "customerId"),
        channel: str(fd, "channel"),
        contactName: opt(fd, "contactName"),
        productKind: str(fd, "productKind"),
        kindOther: opt(fd, "kindOther"),
        title: str(fd, "title"),
        description: str(fd, "description"),
        sizePackaging: opt(fd, "sizePackaging"),
        wishes: opt(fd, "wishes"),
        qtyPieces: str(fd, "qtyPieces"),
        wantedBy: opt(fd, "wantedBy"),
        targetUnitPrice: opt(fd, "targetUnitPrice"),
      },
      { idempotencyKey: opt(fd, "idempotencyKey") },
    );
    id = r.id;
  } catch (e) {
    return toActionState(e);
  }
  revalidatePath("/sales/product-requests");
  redirect(`/sales/product-requests/${id}`);
}

const MOVED: Partial<Record<ProductRequestStatus, string>> = {
  being_looked_at: "You took the request. Next: write the price offer.",
  price_offer_sent: "Price offer sent. The customer reads it in the portal and gets an email.",
  sample_being_made: "Sample to make: production sees it in Needs me.",
  sample_sent: "Marked as sent. Waiting for the customer's answer.",
  sample_ok: "Sample OK saved for the customer.",
  product_made_ready: "Product made ready. When the product is active, mark the request done.",
  done: "Done. The customer sees the product is ready.",
  declined: "Declined. The customer reads the reason.",
  withdrawn: "Taken back for the customer.",
};

export async function moveProductRequestAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    const to = str(fd, "to") as ProductRequestStatus;
    await changeProductRequest(ctx, {
      requestId: str(fd, "requestId"),
      to,
      reason: opt(fd, "reason"),
      offer: to === "price_offer_sent" ? { unitPrice: str(fd, "offer.unitPrice"), moq: str(fd, "offer.moq"), leadTimeDays: str(fd, "offer.leadTimeDays"), note: opt(fd, "offer.note"), quoteId: opt(fd, "offer.quoteId") } : undefined,
    });
    return MOVED[to] ?? "Saved.";
  });
}

export async function productRequestMessageAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    const toCustomer = str(fd, "toCustomer") === "yes";
    await addProductRequestMessage(ctx, { requestId: str(fd, "requestId"), body: str(fd, "body"), toCustomer });
    return toCustomer ? "Sent to the customer (portal and email)." : "Note saved (only staff see it).";
  });
}

export async function productRequestCheckAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    const status = str(fd, "status") as "done" | "not_needed" | "open";
    await decideProductRequestCheck(ctx, { requestId: str(fd, "requestId"), checkId: str(fd, "checkId"), status, note: opt(fd, "note") });
    return status === "open" ? "Opened again." : status === "done" ? "Marked done." : "Marked not needed.";
  });
}

export async function productRequestAddCheckAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    await addProductRequestCheck(ctx, { requestId: str(fd, "requestId"), label: str(fd, "label"), required: str(fd, "required") === "yes" });
    return "Check added to this request.";
  });
}

export async function makeRequestProductAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    const p = await makeProductForRequest(ctx, { requestId: str(fd, "requestId"), name: str(fd, "name"), family: str(fd, "family"), sizeG: str(fd, "sizeG"), unitsPerBox: str(fd, "unitsPerBox"), shelfLifeMonths: str(fd, "shelfLifeMonths") });
    return `Product ${p.productCode} made as a draft, only for this customer. Someone who can edit products makes it active after the checks.`;
  });
}

export async function linkRequestProductAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    await linkProductToRequest(ctx, { requestId: str(fd, "requestId"), productId: str(fd, "productId") });
    return "Product linked.";
  });
}

export async function linkRequestRecipeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return inPlace(async () => {
    const ctx = await requireContext();
    await linkRecipeToRequest(ctx, { requestId: str(fd, "requestId"), formulaId: str(fd, "formulaId") });
    return "Recipe linked.";
  });
}
