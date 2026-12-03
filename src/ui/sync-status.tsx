"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Cloud, CloudOff, CloudUpload, LogOut, RefreshCw, TriangleAlert, Wifi } from "lucide-react";
import { SERVER_STATE, type SyncState, indicatorCounts, syncAgent } from "@/lib/offline/agent";
import type { OutboxEntry } from "@/lib/offline/store";
import { ITEM_WORD, type Tone, freshness, indicator, signOutWarning } from "@/lib/offline/words";
import { fmtDateTime } from "@/lib/qty";
import { Button, cx } from "./core";
import { Chip } from "./status";

/**
 * Working with no internet, the shared parts (ADR-146, docs/offline/design.md §3): the one connection line in the top
 * bar (always visible), the strip under it when the person must know something, the item chip, the "Saved on this
 * phone" freshness, Send now, and the sign-out that keeps unsent work for the person. Words: `src/lib/offline/words.ts`.
 */
export function useSync(expectedUserId: string | null = null): SyncState {
  const state = useSyncExternalStore(syncAgent().subscribe, syncAgent().getState, () => SERVER_STATE);
  useEffect(() => {
    void syncAgent().start(expectedUserId);
  }, [expectedUserId]);
  return state;
}

export function indicatorOf(s: SyncState) {
  return indicator({ supported: s.supported, online: s.online, sending: s.syncing, needsSignIn: s.needsSignIn, ...indicatorCounts(s) });
}

const TONE: Record<Tone, string> = {
  ok: "text-fg-2",
  info: "text-[var(--info-fg)] bg-[var(--info-bg)]",
  warn: "text-[var(--warn-fg)] bg-[var(--warn-bg)]",
  bad: "text-[var(--bad-fg)] bg-[var(--bad-bg)]",
};

function Icon({ tone, online, sending }: { tone: Tone; online: boolean; sending: boolean }) {
  if (tone === "bad") return <TriangleAlert size={16} aria-hidden />;
  if (!online) return <CloudOff size={16} aria-hidden />;
  if (sending || tone === "info" || tone === "warn") return <CloudUpload size={16} aria-hidden />;
  return <Wifi size={16} aria-hidden />;
}

/**
 * The connection line in the top bar: always there, in words ("Online", "Offline · 3", "Sending 3…", "2 not saved").
 * Phones get the short words; wider screens the full ones. Opens Waiting to send.
 */
export function ConnectionIndicator({ userId }: { userId: string | null }) {
  const s = useSync(userId);
  const i = indicatorOf(s);
  return (
    <Link
      href="/sync"
      className={cx("flex h-11 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium hover:text-fg sm:px-3", i.tone === "ok" ? "text-fg-2" : cx("shadow-[var(--shadow-card)]", TONE[i.tone]))}
      aria-label={`${i.text}. Open Waiting to send`}
      title={s.lastSyncAt ? `Last sent ${fmtDateTime(s.lastSyncAt)}` : i.text}
      data-testid="connection"
      data-state={!s.online ? "offline" : i.tone}
      suppressHydrationWarning
    >
      {i.tone === "ok" ? <span className="size-2 shrink-0 rounded-full bg-[var(--ok-fg)]" aria-hidden /> : <Icon tone={i.tone} online={s.online} sending={s.syncing} />}
      <span className="whitespace-nowrap sm:hidden" suppressHydrationWarning>
        {i.short}
      </span>
      <span className="hidden whitespace-nowrap sm:inline" suppressHydrationWarning>
        {i.text}
      </span>
    </Link>
  );
}

/** The strip under the top bar: shown only when the person must know something (offline, not saved, sign in again). */
export function ConnectionStrip({ userId }: { userId: string | null }) {
  const s = useSync(userId);
  const i = indicatorOf(s);
  if (!s.ready || !i.strip) return null;
  return (
    <div role="status" className={cx("no-print flex min-h-[40px] items-center gap-2 border-b px-4 py-2 text-[14px] font-medium sm:px-6 lg:px-8", i.tone === "bad" ? "border-[var(--bad-bd)] bg-[var(--bad-bg)] text-[var(--bad-fg)]" : "border-[var(--warn-bd)] bg-[var(--warn-bg)] text-[var(--warn-fg)]")} data-testid="connection-strip">
      <Icon tone={i.tone} online={s.online} sending={false} />
      <span className="min-w-0 flex-1">{i.strip}</span>
      <Link href="/sync" className="shrink-0 underline">
        Open
      </Link>
    </div>
  );
}

/** One line of the drawer menu, same words as the top bar. */
export function ConnectionLine({ userId }: { userId: string | null }) {
  const s = useSync(userId);
  const i = indicatorOf(s);
  return (
    <Link href="/sync" className={cx("flex min-h-[44px] items-center gap-2 rounded-[6px] border px-3 text-[14px] font-medium", i.tone === "ok" ? "border-line bg-surface-2 text-fg-2" : cx("border-transparent", TONE[i.tone]))} data-testid="drawer-sync">
      {i.tone === "ok" ? <Cloud size={16} aria-hidden /> : <Icon tone={i.tone} online={s.online} sending={s.syncing} />}
      <span>{i.text}</span>
    </Link>
  );
}

/** "Saved on this phone 08:14" for offline data; warns when older than the full-refresh window (A-OFF-01). */
export function FreshnessBadge({ at, staleAfterHours = 24 }: { at: string | null | undefined; staleAfterHours?: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const stale = !!at && now !== null && now - new Date(at).getTime() > staleAfterHours * 3_600_000;
  return (
    <span data-testid="freshness-badge">
      <Chip tone={!at || stale ? "warn" : "info"}>{freshness(at ? fmtDateTime(at) : null, stale)}</Chip>
    </span>
  );
}

/** The state of one saved thing, in words. */
export function OutboxChip({ entry }: { entry: Pick<OutboxEntry, "status" | "attempts"> }) {
  const c = ITEM_WORD[entry.status];
  return <Chip tone={c.tone === "ok" ? "ok" : c.tone === "bad" ? "bad" : c.tone === "warn" ? "warn" : "info"}>{c.word}</Chip>;
}

/**
 * Sign-out (ADR-146, A-OFF-12): unsent work is listed and KEPT on this phone for this person; it is sent the next time
 * they sign in here. Their offline data and paper copies are deleted. Works with no internet.
 */
export function SignOutButton({ signOut, variant }: { signOut: () => Promise<void>; variant: "menu" | "rail" }) {
  const [unsent, setUnsent] = useState<OutboxEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  async function proceed() {
    setBusy(true);
    try {
      await syncAgent().signOut();
    } catch {
      // Clearing the phone's copy must never stop a sign-out.
    }
    await signOut();
  }

  async function start() {
    let list: OutboxEntry[] = [];
    try {
      await syncAgent().start();
      if (navigator.onLine) await syncAgent().flushNow();
      list = await syncAgent().unsent();
    } catch {
      list = [];
    }
    if (list.length) {
      // The question is shown over the page (a portal), so the account menu it was asked from can close.
      button.current?.closest("details")?.removeAttribute("open");
      setUnsent(list);
    } else await proceed();
  }

  const w = unsent ? signOutWarning(unsent.length) : null;
  return (
    <>
      {variant === "menu" ? (
        <button ref={button} type="button" onClick={() => void start()} disabled={busy} className="flex min-h-[44px] w-full items-center gap-1.5 text-[13px] font-medium text-primary-text hover:underline">
          <LogOut size={14} /> {busy ? "Signing out…" : "Sign out"}
        </button>
      ) : (
        <button ref={button} type="button" onClick={() => void start()} disabled={busy} className="mt-2 grid size-11 place-items-center rounded-[6px] bg-surface text-fg-2 shadow-[var(--shadow-card)] hover:text-fg" title="Sign out" aria-label="Sign out">
          <LogOut size={18} />
        </button>
      )}
      {unsent && w && createPortal(
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="unsent-title">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[8px] bg-surface p-5 shadow-[var(--shadow-pop)]">
            <h2 id="unsent-title" className="font-display text-[18px] font-semibold text-fg">
              {w.title}
            </h2>
            <p className="mt-1 text-[14px] text-fg-2">{w.body}</p>
            <ul className="mt-3 divide-y divide-line rounded-[8px] border border-line" data-testid="unsent-list">
              {unsent.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[14px]">
                  <span className="min-w-0 break-words">{e.summary}</span>
                  <OutboxChip entry={e} />
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => setUnsent(null)} disabled={busy}>
                Stay signed in
              </Button>
              <Button variant="secondary" onClick={() => void proceed()} disabled={busy}>
                {busy ? "Signing out…" : "Sign out (keep them)"}
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

/** "Send now" for the pages: what was tried many times gets a fresh try; offline data is saved again. */
export function SyncNowButton({ siteId, userId = null }: { siteId?: string; userId?: string | null }) {
  const s = useSync(userId);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        setBusy(true);
        try {
          await syncAgent().syncNow(siteId);
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy || s.syncing || !s.online}
      data-testid="send-now"
    >
      <RefreshCw size={16} className={cx((busy || s.syncing) && "animate-spin")} aria-hidden /> {busy || s.syncing ? "Sending…" : "Send now"}
    </Button>
  );
}
