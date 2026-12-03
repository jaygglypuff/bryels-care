import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { fmtDate, fmtDateTime, fmtQty } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getReturnReceipt } from "@/modules/sales";
import { EmptyState } from "@/ui/core";
import { Facts, Notes, Parties, PrintDocument, PrintTable, Signatures } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Return receipt" };

/**
 * Return receipt (W07-09 / W09-11 "Return receipt"; browser print, ADR-026; frame, ADR-147): what was received back,
 * from which delivery receipt, into which quarantine lot. Customer-facing; no prices, no QA notes. Wording is a
 * placeholder for the company to confirm (A-W3F-07).
 */
export default async function ReturnReceiptPrint({ params }: { params: Promise<{ returnId: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("sales.customer_return.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Your role does not include viewing customer returns.</EmptyState>
      </main>
    );
  const { returnId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(returnId)) notFound();
  let r: Awaited<ReturnType<typeof getReturnReceipt>>;
  try {
    r = await getReturnReceipt(ctx, returnId);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const h = r.header;
  const ps = await printSettings(ctx, null);
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Return receipt"
      number={h.returnNumber}
      idRows={[
        ["Date", h.receivedAt ? fmtDate(h.receivedAt) : "Not received yet"],
        ["Received at", h.siteCode],
      ]}
      marking={frameMarking({ state: h.receivedAt ? "issued" : "draft" })}
      qr={documentQr(h.returnNumber)}
      bottomLeft={printed}
      footLines={[printed, "Placeholder wording pending company review (A-W3F-07)."]}
      back={{ href: `/sales/returns/${returnId}`, label: `Back to ${h.returnNumber}` }}
      testId="return-receipt-print"
    >
      <Parties blocks={[{ label: "Returned by", name: h.customerName, lines: [r.customerAddress] }]} />
      <Facts
        items={[
          ["Delivery receipt", h.drNumber],
          ["Customer order", h.orderNumber],
          ["Reason", h.reasonName],
          ["Received", h.receivedAt ? fmtDateTime(h.receivedAt) : null],
        ]}
      />
      <PrintTable
        testId="return-lines"
        cols={[{ head: "#", width: "7mm" }, { head: "Product" }, { head: "Lot shipped" }, { head: "Box" }, { head: "Condition" }, { head: "Quantity", num: true }]}
        rows={r.lines.map((l) => [l.lineNo, l.productName ?? "—", l.lotNumber, l.boxNumber ?? "—", l.conditionLabel, fmtQty(l.qtyBase, l.baseUom, l.baseUom === "pcs" ? 0 : 3)])}
      />
      <Notes lines={["The goods above were received into the QA waiting area for checking. Acceptance, replacement or credit follows the company's review and is confirmed separately."]} />
      <Signatures items={[{ role: "Received by", name: h.receivedByName }, { role: "Checked by" }, { role: "Customer or driver" }]} />
    </PrintDocument>
  );
}
