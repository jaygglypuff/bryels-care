import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { frameMarking, printedLine } from "@/lib/print/frame";
import { fmtDate, fmtDateTime } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getComplaintAcknowledgement } from "@/modules/quality";
import { EmptyState } from "@/ui/core";
import { Facts, Notes, Parties, PrintDocument, SectionTitle, Signatures } from "@/ui/print";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complaint acknowledgement" };

/**
 * Customer-facing complaint acknowledgement (W07-06; browser print, ADR-026; frame, ADR-147). It renders only the
 * whitelisted fields of toCustomerFacing(): internal notes, the investigation, the root cause, the internal resolution
 * and the severity never reach this page. Wording is a placeholder for the company's customer-service and QA leads to
 * replace (A-W3F-07).
 */
export default async function ComplaintAcknowledgementPrint({ params }: { params: Promise<{ complaintId: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("quality.complaint.view"))
    return (
      <main className="mx-auto max-w-xl p-6">
        <EmptyState title="You don't have access">Your role does not include viewing complaints.</EmptyState>
      </main>
    );
  const { complaintId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(complaintId)) notFound();
  let a: Awaited<ReturnType<typeof getComplaintAcknowledgement>>;
  try {
    a = await getComplaintAcknowledgement(ctx, complaintId);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const d = a.document;
  const ps = await printSettings(ctx, null);
  const printed = printedLine(fmtDateTime(a.generatedAt), ctx.displayName);
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Complaint acknowledgement"
      number={d.complaintNumber}
      idRows={[
        ["Date", fmtDate(a.generatedAt)],
        ["Status", d.statusWord],
      ]}
      marking={frameMarking({ state: "issued" })}
      qr={documentQr(d.complaintNumber)}
      bottomLeft={printed}
      footLines={[printed, "Placeholder wording pending review by the company's customer service and QA (A-W3F-07)."]}
      back={{ href: `/quality/complaints/${complaintId}`, label: `Back to ${d.complaintNumber}` }}
      testId="complaint-ack-print"
    >
      <Parties
        blocks={[
          { label: "To", name: d.customerName, lines: [d.customerAddress, a.contactName ? `Attention: ${a.contactName}` : null] },
          { label: "Your complaint", lines: [`Received ${fmtDateTime(d.receivedAt)}`, d.customerReference ? `Your reference ${d.customerReference}` : null] },
        ]}
      />
      <Facts
        items={[
          ["Product", d.productName],
          ["Lot or box on the label", d.reportedCode ?? d.lotNumber],
          ["Subject", d.categoryLabel],
          ["Quantity concerned", d.qtyAffected],
          ["Sample returned", d.sampleReturned ? "Yes, received" : "No"],
        ]}
      />
      <SectionTitle>What you told us</SectionTitle>
      <Notes lines={[d.description]} />
      <SectionTitle>Our reply</SectionTitle>
      <Notes lines={[d.customerResponse ?? "Thank you for letting us know. We have recorded your complaint and are looking into it; we will contact you with our findings."]} />
      <Signatures items={[{ role: "Received by" }]} />
    </PrintDocument>
  );
}
