/**
 * ADR-147 print frame, on a real database (fictional data):
 * 1. What the frame prints comes from settings (company block, paper size, copy notice, QA form codes); a site value
 *    wins over the organisation value; nothing is invented when a setting is empty.
 * 2. Only people with platform.settings.admin change them, through the governed and audited settings change; the TIN,
 *    the copy notice and the form codes need a second person's approval.
 * 3. A recorded document freezes the company block and paper size when it is recorded, so a later settings change
 *    never changes a printed document (ADR-026); the new layout reaches documents only through QA's template approval.
 * 4. Negative: the print routes' services refuse a person from another site (cross-site) and a role without the
 *    view permission (role escalation).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, deliveryReceipts, documentTemplateVersions, documentTemplates, generatedDocuments, invoices } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import { DEFAULT_COPY_NOTICE } from "@/lib/print/frame";
import { approveVersion, createDraftVersion, getTemplate, printSettings, renderForDisplay, submitVersion } from "@/modules/documents";
import { getInvoice } from "@/modules/finance";
import { changeSetting } from "@/modules/governance";
import { currentDeliveryReceiptDocument } from "@/modules/sales";
import { resetTestDatabase } from "../../support/db";
import { expectCode } from "../../support/kit";
import { loadW4b, shipNfdOrder, stockUp, withPermissions, type W4b } from "../../support/w4b";

let w: W4b;
let templateId: string;
const PW = "demo1234";

const drDoc = async (shipmentId: string) => {
  const [dr] = await db.select().from(deliveryReceipts).where(eq(deliveryReceipts.shipmentId, shipmentId));
  const [d] = await db.select().from(generatedDocuments).where(eq(generatedDocuments.id, dr.generatedDocumentId!));
  return d;
};
const refused = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x) => x,
  );
  expect(e).toBeInstanceOf(DomainError);
  expect(["not_found", "forbidden"]).toContain((e as DomainError).code);
};

beforeAll(async () => {
  await resetTestDatabase();
  w = await loadW4b();
  await stockUp(w, ["ACS-135"]);
  [{ id: templateId }] = await db.select({ id: documentTemplates.id }).from(documentTemplates).where(eq(documentTemplates.code, "DR-STD"));
}, 180_000);

describe("print settings (ADR-147, A-PRINT-01..05)", () => {
  it("without settings: the organisation's name, A4, the default copy notice, no form codes, nothing invented", async () => {
    const ps = await printSettings(w.manager, w.nfd.id);
    expect(ps.company.name.length).toBeGreaterThan(0);
    expect(ps.company).toMatchObject({ address: null, tin: null, contact: null });
    expect(ps.paperSize).toBe("A4");
    expect(ps.copyNotice).toBe(DEFAULT_COPY_NOTICE);
    expect(ps.formControls).toEqual({});
  });

  it("only settings administrators change them; the change is audited", async () => {
    for (const who of [w.sales, w.warehouse, w.qa, w.auditor, w.manager]) {
      await expectCode(changeSetting(who, { key: "documents.company.name", siteId: null, value: "Escalated Name", reason: "role escalation (test)" }, PW), "forbidden");
    }
    const r = await changeSetting(w.admin, { key: "documents.company.name", siteId: null, value: "Fictional Soap Works Inc.", reason: "Company block (test)" }, PW);
    expect(r.status).toBe("applied");
    const [ev] = await db.select().from(auditEvents).where(and(eq(auditEvents.action, "platform.setting.changed"), eq(auditEvents.entityNumber, "documents.company.name"))).orderBy(desc(auditEvents.occurredAt)).limit(1);
    expect(ev).toBeDefined();
    await changeSetting(w.admin, { key: "documents.company.address", siteId: null, value: "1 Sample Road, Calamba, Laguna", reason: "Company block (test)" }, PW);
    await changeSetting(w.admin, { key: "documents.print.paper_size", siteId: null, value: "Letter", reason: "Paper in the office printer (test)" }, PW);
    await expectCode(changeSetting(w.admin, { key: "documents.print.paper_size", siteId: null, value: "A3", reason: "not a choice (test)" }, PW), "validation");
    const ps = await printSettings(w.sales, w.nfd.id);
    expect(ps.company).toMatchObject({ name: "Fictional Soap Works Inc.", address: "1 Sample Road, Calamba, Laguna" });
    expect(ps.paperSize).toBe("Letter");
  });

  it("the TIN, the copy notice and QA's form codes wait for a second person's approval", async () => {
    for (const [key, value] of [
      ["documents.company.tin", "000-000-000-00000"],
      ["documents.print.copy_notice", "BILLING COPY — not an official receipt"],
      ["documents.print.form_controls", { bmr: { code: "BC-PRD-F-001", version: "01", effective: "2026-12-01" } }],
    ] as const) {
      const r = await changeSetting(w.admin, { key, siteId: null, value, reason: "Needs a second person (test)" }, PW);
      expect(r.status, key).toBe("submitted");
    }
    const ps = await printSettings(w.sales, w.nfd.id);
    expect(ps.company.tin).toBeNull();
    expect(ps.copyNotice).toBe(DEFAULT_COPY_NOTICE);
    expect(ps.formControls).toEqual({});
  });

  it("a site's own company block wins over the organisation's (a second plant prints its own address)", async () => {
    await changeSetting(w.admin, { key: "documents.company.address", siteId: w.rvs.id, value: "2 Other Road, Rosario (fictional)", reason: "RVS address (test)" }, PW);
    expect((await printSettings(w.admin, w.rvs.id)).company.address).toBe("2 Other Road, Rosario (fictional)");
    expect((await printSettings(w.admin, w.nfd.id)).company.address).toBe("1 Sample Road, Calamba, Laguna");
    // A site manager of RVS cannot set the NFD value (no settings administration, and not that site).
    await expectCode(changeSetting(w.managerRvs, { key: "documents.company.address", siteId: w.nfd.id, value: "x", reason: "cross-site (test)" }, PW), "forbidden");
  });
});

describe("recorded documents freeze the frame when recorded (ADR-026)", () => {
  let docId: string;
  let checksum: string;

  it("the print-frame layout reaches delivery receipts only after QA approves it", async () => {
    const t = await getTemplate(w.manager, templateId);
    expect(t.newerLayout).toMatchObject({ version: 3 });
    const d = await createDraftVersion(w.manager, templateId, null, { newerLayout: true });
    await submitVersion(w.manager, d.versionId);
    await expectCode(approveVersion(w.manager, d.versionId), "forbidden");
    const before = await shipNfdOrder(w, "CUS-001", [{ sku: "ACS-135", qty: "6", price: "68" }]);
    const [v] = await db.select().from(documentTemplateVersions).where(eq(documentTemplateVersions.id, (await drDoc(before.shipment.id)).documentTemplateVersionId));
    expect((v.definition as { renderer: { version: number } }).renderer.version).toBe(2);
    await approveVersion(w.qa, d.versionId);
  });

  it("a new receipt prints in the frame with the company block and paper size frozen in it", async () => {
    const s = await shipNfdOrder(w, "CUS-001", [{ sku: "ACS-135", qty: "12", price: "68" }]);
    const doc = await drDoc(s.shipment.id);
    const meta = (doc.dataset as { meta: { print?: { company: { name: string }; paperSize: string } } }).meta;
    expect(meta.print?.company.name).toBe("Fictional Soap Works Inc.");
    expect(meta.print?.paperSize).toBe("Letter");
    const out = await renderForDisplay(doc);
    expect(out.integrity).toBe("ok");
    expect(out.body).toContain("data-print-frame");
    expect(out.body).toContain("Fictional Soap Works Inc.");
    expect(out.body).toContain("Received in good order by");
    expect(out.css).toMatch(/size: letter/);
    expect(out.css).toMatch(/"Page " counter\(page\) " of " counter\(pages\)/);
    docId = doc.id;
    checksum = doc.checksumSha256!;
  });

  it("changing the settings later does not change the printed receipt", async () => {
    await changeSetting(w.admin, { key: "documents.company.name", siteId: null, value: "Renamed Later Inc.", reason: "Rename (test)" }, PW);
    await changeSetting(w.admin, { key: "documents.print.paper_size", siteId: null, value: "A4", reason: "Back to A4 (test)" }, PW);
    const [doc] = await db.select().from(generatedDocuments).where(eq(generatedDocuments.id, docId));
    expect(doc.checksumSha256).toBe(checksum);
    const out = await renderForDisplay(doc);
    expect(out.integrity).toBe("ok");
    expect(out.body).toContain("Fictional Soap Works Inc.");
    expect(out.body).not.toContain("Renamed Later Inc.");
    expect(out.css).toMatch(/size: letter/);
  });
});

describe("print route services refuse other sites and roles without the permission", () => {
  it("delivery receipt of NFD: refused for a person of RVS only and for a role without the view permission", async () => {
    const s = await shipNfdOrder(w, "CUS-001", [{ sku: "ACS-135", qty: "6", price: "68" }]);
    await refused(currentDeliveryReceiptDocument(w.managerRvs, s.shipment.id));
    await expectCode(currentDeliveryReceiptDocument(withPermissions(w.warehouse, []), s.shipment.id), "forbidden");
    expect((await currentDeliveryReceiptDocument(w.manager, s.shipment.id)).document).toBeTruthy();
  });

  it("invoice: refused for a person of RVS only and for a role without finance.invoice.view", async () => {
    const [inv] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.siteId, w.nfd.id)).limit(1);
    const id = inv?.id ?? "00000000-0000-4000-8000-000000000000";
    await refused(getInvoice(w.managerRvs, id));
    await expectCode(getInvoice(withPermissions(w.finance, []), id), "forbidden");
  });
});
