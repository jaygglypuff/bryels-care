import { DomainError } from "@/lib/errors";
import { UPLOAD_LIMITS } from "@/lib/storage";
import { attachPortalProductRequestFile } from "@/modules/portal";
import { assertPortalSameOrigin, portalRoute } from "../../../_portal";

export const dynamic = "force-dynamic";

/**
 * POST a photo or label artwork to the customer's own request (portal.product_request.create; ADR-145). Multipart:
 * file, fileKind (reference_photo | label_artwork | other). Header Idempotency-Key required. The shared upload rules
 * apply (JPEG, PNG, WebP, PDF; 10 MB photos, 25 MB PDFs; content checked by its first bytes; photo metadata removed).
 */
export const POST = portalRoute<{ id: string }>(async (ctx, req, p) => {
  assertPortalSameOrigin(req);
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > UPLOAD_LIMITS.pdf + 1024 * 1024) throw new DomainError("validation", "The file is too large. The limit is 25 MB for PDFs and 10 MB for photos.", { field: "file" });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) throw new DomainError("validation", "Choose a photo or a PDF.", { field: "file" });
  return attachPortalProductRequestFile(ctx, {
    requestId: p.id,
    fileKind: String(fd.get("fileKind") ?? ""),
    fileName: file.name,
    declaredType: file.type,
    bytes: new Uint8Array(await file.arrayBuffer()),
    idempotencyKey: req.headers.get("idempotency-key") ?? "",
  });
});
