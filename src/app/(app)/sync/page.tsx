import { requireContext } from "@/lib/auth/context";
import { listMyConflicts, openConflictCount } from "@/lib/offline/server/conflicts";
import { OFFLINE_COMMANDS, type OfflineCommandType } from "@/lib/offline/protocol";
import { CHECK_STATUS_WORD, PAGE_WAITING, REASON_WORD, explain } from "@/lib/offline/words";
import { PageIntro } from "@/ui/guide";
import { LinkButton, PageHeader } from "@/ui/core";
import { SyncPanel, type Problem } from "./sync-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: PAGE_WAITING };

/**
 * Waiting to send (ADR-146 §3): one page per person. What this phone still has to send, what the server could not save
 * (why, what to do, who acts), what was sent, the offline data, and a "For IT" part (phone check, registration).
 */
export default async function SyncPage() {
  const ctx = await requireContext();
  const mine = await listMyConflicts(ctx, { openOnly: false });
  const canReview = ctx.can("platform.sync_conflict.view");
  const reviewCount = canReview ? await openConflictCount(ctx) : 0;
  const problems: Problem[] = mine.map((c) => {
    const e = explain(c.reasonCode, c.errorCode);
    return {
      id: c.id,
      what: OFFLINE_COMMANDS[c.commandType as OfflineCommandType]?.label ?? "Saved work",
      number: c.relatedEntityNumber,
      reason: REASON_WORD[c.reasonCode as keyof typeof REASON_WORD] ?? REASON_WORD.other,
      why: e.why,
      todo: e.todo,
      who: e.who,
      open: c.status === "open",
      status: CHECK_STATUS_WORD[c.status] ?? c.status,
      doneAt: c.clientCreatedAt.toISOString(),
    };
  });
  return (
    <>
      <PageHeader
        title="Waiting to send"
        actions={canReview ? <LinkButton href="/sync/conflicts" variant="secondary">To check{reviewCount ? ` · ${reviewCount}` : ""}</LinkButton> : undefined}
      />
      <PageIntro>This screen is for weighing and counting done without internet. It stays on this phone and is sent when Wi-Fi is back. Here you see what is still waiting, and anything that could not be saved, with what to do.</PageIntro>
      <SyncPanel userId={ctx.userId} sites={ctx.allowedSites} currentSiteId={ctx.currentSiteId} problems={problems} />
    </>
  );
}
