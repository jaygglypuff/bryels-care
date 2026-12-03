import { notFound } from "next/navigation";
import { Forbidden } from "@/app/(app)/forbidden";
import { requireContext } from "@/lib/auth/context";
import { DomainError } from "@/lib/errors";
import { docControlLine, frameMarking, printedLine } from "@/lib/print/frame";
import { fmtDate, fmtDateTime } from "@/lib/qty";
import { documentQr, printSettings } from "@/modules/documents";
import { getCount, type CountDetail } from "@/modules/inventory/counts";
import { Facts, GmpRules, Notes, PrintDocument, PrintTable, SectionTitle, Signatures } from "@/ui/print";

export const metadata = { title: "Count sheet" };
export const dynamic = "force-dynamic";

/**
 * Paper count sheet (US-2-17; grade-5 ADR-088; frame and GMP form control, ADR-147): shelves and items without
 * amounts, ruled blank columns to write in, "Counted by / Checked by". Amounts are typed into the count afterwards.
 */
export default async function CountSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext();
  if (!ctx.can("inventory.stock_count.view")) return <div className="p-6"><Forbidden what="stock counts" permission="inventory.stock_count.view" /></div>;
  const { id } = await params;
  let c: CountDetail;
  try {
    c = await getCount(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") notFound();
    throw e;
  }
  const ps = await printSettings(ctx, c.siteId);
  const control = docControlLine(ps.formControls.count_sheet, true)!;
  const printed = printedLine(fmtDateTime(new Date()), ctx.displayName);
  const siteName = ctx.allowedSites.find((s) => s.id === c.siteId)?.name ?? null;
  return (
    <PrintDocument
      company={ps.company}
      paperSize={ps.paperSize}
      title="Count sheet"
      number={c.countNumber}
      idRows={[
        ["Count day", fmtDate(c.scheduledFor)],
        ["Site", siteName],
      ]}
      marking={frameMarking({ state: "issued" })}
      qr={documentQr(c.countNumber)}
      bottomLeft={control}
      footLines={[control, printed]}
      back={{ href: `/inventory/counts/${c.id}`, label: `Back to ${c.countNumber}` }}
      testId="count-sheet-print"
    >
      <Facts
        items={[
          ["What to count", c.countKind === "full" ? "Everything" : "A few shelves"],
          ["Shelves", c.scope.length <= 3 ? c.scope.map((s) => s.name).join(", ") : `${c.scope.length} shelves`],
        ]}
      />
      <GmpRules />
      <Notes lines={["Count everything on each shelf. Write things that are not on this list on the empty lines. Type the amounts into the count afterwards."]} />
      {c.scope.map((s) => {
        const lines = c.lines.filter((l) => l.locationId === s.id && !l.isUnexpected);
        return (
          <section key={s.id}>
            <SectionTitle>
              {s.name} · {s.code}
            </SectionTitle>
            <PrintTable
              ruled
              cols={[{ head: "Item" }, { head: "Lot" }, { head: "Counted", width: "28mm" }, { head: "Unit", width: "16mm" }, { head: "Initials", width: "20mm" }]}
              rows={[...lines.map((l) => [l.itemName, l.lotNumber, "", "", ""]), ...[0, 1, 2].map(() => ["", "", "", "", ""])]}
            />
          </section>
        );
      })}
      {c.lines.length === 0 && <Notes lines={["The list is printed once the count has started."]} />}
      <Signatures items={[{ role: "Counted by" }, { role: "Checked by" }]} />
    </PrintDocument>
  );
}
