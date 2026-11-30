import { getContext } from "@/lib/auth/context";
import { contentDisposition } from "@/lib/storage";
import { productRequestFile } from "@/modules/sales";
import { errorResponse } from "../../../../_http";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/product-requests/<id>/files/<fileId> — a file of a new product request at one of the person's sites
 * (sales.product_request.view; ADR-145). Always an attachment with nosniff and a sandbox CSP, never inline.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const ctx = await getContext();
    if (!ctx) return Response.json({ ok: false, code: "unauthenticated", message: "Sign in again." }, { status: 401 });
    const { id, fileId } = await params;
    const f = await productRequestFile(ctx, id, fileId);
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
    return errorResponse(e);
  }
}
