import "server-only";
import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db/client";
import { organizations } from "@/db/schema";
import { type CompanyBlock, type DocControl, DEFAULT_COPY_NOTICE, type PaperSize } from "@/lib/print/frame";
import { fmtDate } from "@/lib/qty";
import { getSetting } from "@/lib/settings";
import { qrSvg } from "./barcode";

/**
 * ADR-147: what the print frame reads from settings (docs/print/standard.md §2). Values are display configuration;
 * the pages that call this have already checked the person's permission for the document. Site values win over
 * organisation values (a second plant prints its own address).
 */
export type PrintSettings = {
  company: CompanyBlock;
  paperSize: PaperSize;
  copyNotice: string;
  /** Form control per GMP record kind; the effective date is already in words. */
  formControls: Partial<Record<string, DocControl>>;
};

export async function printSettings(ctx: { organizationId: string }, siteId?: string | null, q: DbOrTx = db): Promise<PrintSettings> {
  const o = ctx.organizationId;
  const [org] = await q.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, o)).limit(1);
  const [name, address, tin, contact, paperSize, copyNotice, forms] = await Promise.all([
    getSetting(q, o, "documents.company.name", siteId),
    getSetting(q, o, "documents.company.address", siteId),
    getSetting(q, o, "documents.company.tin", siteId),
    getSetting(q, o, "documents.company.contact", siteId),
    getSetting(q, o, "documents.print.paper_size", siteId),
    getSetting(q, o, "documents.print.copy_notice"),
    getSetting(q, o, "documents.print.form_controls"),
  ]);
  const formControls: Partial<Record<string, DocControl>> = {};
  for (const [kind, f] of Object.entries(forms ?? {})) {
    if (f) formControls[kind] = { code: f.code, version: f.version, effective: f.effective ? fmtDate(`${f.effective}T00:00:00+08:00`) : null };
  }
  return {
    company: { name: name || org?.name || "", address: address || null, tin: tin || null, contact: contact || null },
    paperSize,
    copyNotice: copyNotice || DEFAULT_COPY_NOTICE,
    formControls,
  };
}

/** The QR code of a document number for the print frame (the plain number: the Scan screen finds the record). */
export function documentQr(payload: string): { payload: string; svg: string } {
  return { payload, svg: qrSvg(payload, `QR code ${payload}`).value };
}
