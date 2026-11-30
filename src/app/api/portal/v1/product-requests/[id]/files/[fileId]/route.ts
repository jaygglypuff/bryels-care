import { contentDisposition } from "@/lib/storage";
import { limitPortalUser, portalContextFromRequest, portalProductRequestFile } from "@/modules/portal";
import { portalError } from "../../../../_portal";

export const dynamic = "force-dynamic";

/**
 * GET a file of the customer's own request (ADR-145). Authenticated only by the portal cookie; the request and the
 * file must both belong to the session's customer and the file must be one the customer may see (another customer's
 * ids, internal files and unknown ids are all 404). Always an attachment with nosniff and a sandbox CSP.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const ctx = await portalContextFromRequest(req);
    if (!ctx) return Response.json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in to the customer portal to continue." } }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
    await limitPortalUser(ctx);
    const { id, fileId } = await params;
    const f = await portalProductRequestFile(ctx, id, fileId);
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "Content-Type": f.contentType,
        "Content-Disposition": contentDisposition(f.fileName),
        "Content-Length": String(f.bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return portalError(e);
  }
}
