import { getContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { UPLOAD_LIMITS } from "@/lib/storage";
import { attachProductRequestFile } from "@/modules/sales";
import { assertSameOrigin, errorResponse } from "../../../_http";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/product-requests/<id>/files — staff add a file to a new product request (ADR-145). Multipart: file,
 * fileKind, visibleToCustomer (yes | no). Header Idempotency-Key required. Thin adapter: permission, site, state and the
 * shared upload rules are checked in the service.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const ctx = await getContext();
    if (!ctx) return Response.json({ ok: false, code: "unauthenticated", message: "Sign in again." }, { status: 401 });
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > UPLOAD_LIMITS.pdf + 1024 * 1024) throw new DomainError("validation", "The file is too large. The limit is 25 MB for PDFs and 10 MB for photos.", { field: "file" });
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) throw new DomainError("validation", "Choose a photo or a PDF.", { field: "file" });
    const { id } = await params;
    const r = await attachProductRequestFile(ctx, {
      requestId: id,
      fileKind: String(fd.get("fileKind") ?? ""),
      fileName: file.name,
      declaredType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
      idempotencyKey: req.headers.get("idempotency-key") ?? "",
      visibleToCustomer: String(fd.get("visibleToCustomer") ?? "no") === "yes",
    });
    return Response.json({ ok: true, ...r }, { status: r.replayed ? 200 : 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
