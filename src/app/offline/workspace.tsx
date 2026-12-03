"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { syncAgent } from "@/lib/offline/agent";
import { canQueueOffline } from "@/lib/offline/policy";
import type { OfflineCommandType, ReferenceBatch, ReferenceCount, ReferenceLocation, ReferenceLot, ReferenceMaterial } from "@/lib/offline/protocol";
import type { OutboxEntry } from "@/lib/offline/store";
import { fmtDateTime } from "@/lib/qty";
import { Logo } from "@/ui/brand";
import { Card, CardTitle, EmptyState, Field, LinkButton, Select, cx } from "@/ui/core";
import { Banner } from "@/ui/status";
import { PAGE_NO_INTERNET, PAGE_WAITING } from "@/lib/offline/words";
import { FreshnessBadge, OutboxChip, SyncNowButton, indicatorOf, useSync } from "@/ui/sync-status";
import { CountCapture } from "./count-capture";
import { WeighCapture } from "./weigh-capture";
import { PaperRecords } from "./paper-records";

export type Ref = { materials: ReferenceMaterial[]; locations: ReferenceLocation[]; lots: ReferenceLot[]; counts: ReferenceCount[]; batches: ReferenceBatch[] };
const EMPTY: Ref = { materials: [], locations: [], lots: [], counts: [], batches: [] };

type Tab = "weigh" | "count" | "queue" | "paper";

/**
 * The Offline page (ADR-146 §2; audit O-03, O-05): what a phone shows when a page cannot load. Only the floor tasks of
 * the allow-list (weigh, count, print the paper record) and the person's Waiting to send list; everything else says
 * "Needs internet". It opens the store of the person who signed in last on this phone (no registration needed unless
 * the site turned it on); what is saved here is sent when Wi-Fi is back, as that person only.
 */
export function OfflineWorkspace() {
  const s = useSync();
  const [ref, setRef] = useState<Ref>(EMPTY);
  const [queue, setQueue] = useState<OutboxEntry[]>([]);
  const [siteId, setSiteId] = useState<string>("");
  const [tab, setTab] = useState<Tab>("weigh");
  const [now, setNow] = useState<Date | null>(null);

  const reload = useCallback(async () => {
    setRef(await syncAgent().reference());
    setQueue(await syncAgent().listQueue());
  }, []);

  useEffect(() => {
    // ADR-134: "/offline#paper" opens the printable paper batch records.
    if (window.location.hash === "#paper") setTab("paper");
  }, []);

  useEffect(() => {
    setNow(new Date());
    if (s.ready) void reload();
  }, [s.ready, s.stats, s.referenceAt, reload]);

  const snap = s.snapshot;
  useEffect(() => {
    if (snap && !siteId) setSiteId(snap.currentSiteId);
  }, [snap, siteId]);

  const site = snap?.sites.find((x) => x.id === siteId) ?? null;
  const decide = (type: OfflineCommandType) => (snap && siteId && now ? canQueueOffline(snap, type, siteId, now) : null);
  const countDecision = decide("inventory.stock_count.record");
  const weighDecision = decide("production.dispense_record.create");
  const siteRef = useMemo(
    () => ({
      materials: ref.materials,
      locations: ref.locations.filter((l) => l.siteId === siteId),
      lots: ref.lots.filter((l) => l.siteId === siteId),
      counts: ref.counts.filter((c) => c.siteId === siteId),
      batches: ref.batches.filter((b) => b.siteId === siteId),
    }),
    [ref, siteId],
  );
  const i = indicatorOf(s);

  return (
    <div className="min-h-dvh bg-bg pb-10">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-[64px] max-w-[960px] items-center gap-3 px-4">
          <Logo className="h-8 w-auto shrink-0" />
          <h1 className="font-display text-[16px] font-semibold">{PAGE_NO_INTERNET}</h1>
          <span className={cx("ml-auto flex h-11 items-center gap-1.5 rounded-[6px] bg-surface px-3 text-[13px] font-medium shadow-[var(--shadow-card)]", i.tone === "bad" ? "text-[var(--bad-fg)]" : i.tone === "warn" ? "text-[var(--warn-fg)]" : "text-fg-2")} data-testid="connection" suppressHydrationWarning>
            <span className="sm:hidden">{i.short}</span>
            <span className="hidden sm:inline">{i.text}</span>
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[960px] space-y-4 px-4 py-5">
        {!s.ready ? (
          <p className="text-[13px] text-muted" role="status">
            Opening what is saved on this phone…
          </p>
        ) : !s.supported ? (
          <Banner tone="warn" title="This browser cannot keep work for later">Use Chrome, Safari or Edge, not a private window.</Banner>
        ) : !snap ? (
          <Card>
            <EmptyState title="Nothing saved on this phone yet" action={<LinkButton href="/sign-in">Sign in (needs internet)</LinkButton>}>
              Connect to Wi-Fi and sign in once. The app then saves what you need, and weighing and counting work here without internet.
            </EmptyState>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[14px]">
                Signed in as <span className="font-medium">{snap.displayName}</span>
              </p>
              {snap.sites.length > 1 && (
                <Field label="Site" htmlFor="offline-site">
                  <Select id="offline-site" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                    {snap.sites.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.code} · {x.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <FreshnessBadge at={s.referenceAt[siteId]} staleAfterHours={snap.policy.fullRefreshAfterHours} />
              <span className="ml-auto">{s.online && <SyncNowButton siteId={siteId} userId={snap.userId} />}</span>
            </div>
            {now && new Date(snap.expiresAt) < now && (
              <Banner tone="warn" title="Connect to Wi-Fi to go on">
                This phone last reached the server {fmtDateTime(snap.issuedAt)}. New work cannot be saved until it connects. What is saved stays.
              </Banner>
            )}
            {s.needsSignIn && <Banner tone="warn" title="Sign in again to send">What you saved stays on this phone until you sign in.</Banner>}
            {!s.referenceAt[siteId] && tab !== "paper" && <Banner tone="info" title={`Nothing saved for ${site?.code ?? "this site"} yet`}>Open the app with Wi-Fi once at this site; it saves what you need by itself.</Banner>}

            <nav aria-label="Offline tasks" className="flex flex-wrap gap-2">
              {(
                [
                  ["weigh", "Weigh"],
                  ["count", "Count"],
                  ["queue", `${PAGE_WAITING} · ${s.stats.pending + s.stats.syncing + s.stats.failed}`],
                  ["paper", "Paper batch record"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} className={cx("min-h-[44px] rounded-[6px] border px-4 text-[14px]", tab === k ? "border-transparent bg-cta font-medium text-white" : "border-line bg-surface")}>
                  {l}
                </button>
              ))}
            </nav>

            {tab === "count" &&
              (countDecision && !countDecision.ok ? (
                <Banner tone="warn" title="Counting needs internet here">{countDecision.message}</Banner>
              ) : (
                <CountCapture siteId={siteId} data={siteRef} queue={queue} onQueued={reload} />
              ))}
            {tab === "weigh" &&
              (weighDecision && !weighDecision.ok ? (
                <Banner tone="warn" title="Weighing needs internet here">{weighDecision.message}</Banner>
              ) : (
                <WeighCapture siteId={siteId} data={siteRef} queue={queue} onQueued={reload} />
              ))}
            {tab === "paper" && <PaperRecords userId={snap.userId} siteId={siteId} />}
            {tab === "queue" && (
              <Card>
                <CardTitle>{PAGE_WAITING}</CardTitle>
                {queue.length === 0 ? (
                  <EmptyState title="Nothing waiting">What you weigh or count here shows in this list until it is sent.</EmptyState>
                ) : (
                  <ul className="divide-y divide-line" data-testid="offline-queue">
                    {queue.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="break-words text-[14px]">{e.summary}</p>
                          <p className="text-[12px] text-muted">
                            {fmtDateTime(e.createdAt)}
                            {e.lastError && e.status !== "synced" ? ` · ${e.lastError}` : ""}
                          </p>
                        </div>
                        <OutboxChip entry={e} />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
            <p className="text-[12px] text-muted">
              Everything else needs internet: QA release, holds, approvals, moving stock, money and dispatch. <Link href="/dashboard" className="text-primary-text underline">Back to the app</Link>
            </p>
          </>
        )}
      </main>
    </div>
  );
}
