import { redirect } from "next/navigation";

/** ADR-147: the count sheet prints from the print pages (no app menu on paper); old links still work. */
export default async function CountSheetMoved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/print/count-sheet/${encodeURIComponent(id)}`);
}
