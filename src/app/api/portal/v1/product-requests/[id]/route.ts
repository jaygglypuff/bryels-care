import { getPortalProductRequest } from "@/modules/portal";
import { portalRoute } from "../../_portal";

/** GET one request of the signed-in customer; another customer's id answers 404. ADR-145. */
export const GET = portalRoute<{ id: string }>((ctx, _req, p) => getPortalProductRequest(ctx, p.id));
