import { askForNewProduct, listPortalProductRequests } from "@/modules/portal";
import type { ProductRequestAskInput } from "@/modules/sales";
import { assertPortalSameOrigin, portalRoute } from "../_portal";

/** GET the company's new product requests (portal.product_request.view). ADR-145. */
export const GET = portalRoute((ctx) => listPortalProductRequests(ctx));

/** POST "Ask for a new product" (portal.product_request.create); an `Idempotency-Key` header makes a retry return the first result. */
export const POST = portalRoute(async (ctx, req) => {
  assertPortalSameOrigin(req);
  const body = ((await req.json().catch(() => null)) ?? {}) as ProductRequestAskInput;
  return askForNewProduct(ctx, body, { idempotencyKey: req.headers.get("idempotency-key") });
});
