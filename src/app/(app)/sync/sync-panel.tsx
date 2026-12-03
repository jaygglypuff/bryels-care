"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { syncAgent } from "@/lib/offline/agent";
import { type CheckLine, browserCheckEnv, checkPhone } from "@/lib/offline/check";
import { OfflineRefused } from "@/lib/offline/outbox";
import { queueAgeWarning } from "@/lib/offline/policy";
import { WORKFLOW_LABEL } from "@/lib/offline/protocol";
import type { OutboxEntry } from "@/lib/offline/store";
import { explain } from "@/lib/offline/words";
import { fmtDateTime } from "@/lib/qty";
import { Button, Card, CardTitle, EmptyState, Field, Input, LinkButton, Select, cx } from "@/ui/core";
import { Banner, Chip } from "@/ui/status";
import { FreshnessBadge, OutboxChip, SyncNowButton, indicatorOf, useSync } from "@/ui/sync-status";

type Site = { id: string; code: string; name: string };

/** One thing the server could not save, already in plain words (built on the server page). */
export type Problem = { id: string; what: string; number: string | null; reason: string; why: string; todo: string; who: "you" | "supervisor"; open: boolean; status: string; doneAt: string };

/**
 * Waiting to send (ADR-146 §3; audit O-08, O-09, O-12, O-20): the person's own list. Order: how it stands and Send
 * now; Could not save (why, what to do, who); Waiting on this phone; Sent; Offline data; For IT.
 */
export function SyncPanel({ userId, sites, currentSiteId, problems }: { userId: string; sites: Site[]; currentSiteId: string; problems: Problem[] }) {
  const s = useSync(userId);
  const [queue, setQueue] = useState<OutboxEntry[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    if (s.ready) void syncAgent().listQueue().then(setQueue);
  }, [s.ready, s.stats, s.lastSyncAt]);

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "That did not work. Try again." });
    } finally {
      setBusy(null);
    }
  };

  const i = indicatorOf(s);
  const policy = s.snapshot?.policy;
  const waiting = queue.filter((e) => e.status === "pending" || e.status === "syncing" || e.status === "failed");
  const sent = queue.filter((e) => e.status === "synced");
  // Refused on this phone but not (yet) in the server list: e.g. the list was loaded before the answer came back.
  const refusedHere = queue.filter((e) => e.status === "conflict" && !problems.some((p) => p.id === e.conflictId));
  const openProblems = problems.filter((p) => p.open);
  const closedProblems = problems.filter((p) => !p.open);
  const old = policy && now ? waiting.map((e) => queueAgeWarning(e.createdAt, now, policy.maxQueueAgeHours)).filter((w) => w) : [];

  return (
    <div className="space-y-5">
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cx("rounded-[6px] border px-3 py-2 text-[14px]", msg.ok ? "border-[var(--ok-bd)] bg-[var(--ok-bg)] text-[var(--ok-fg)]" : "border-[var(--bad-bd)] bg-[var(--bad-bg)] text-[var(--bad-fg)]")}>
          {msg.text}
        </p>
      )}
      {!s.supported && (
        <Banner tone="warn" title="This browser cannot keep work for later">
          Use Chrome, Safari or Edge, not a private window. Everything works while there is internet.
        </Banner>
      )}
      {s.needsSignIn && waiting.length > 0 && (
        <Banner tone="warn" title="Sign in again to send">
          What you saved stays on this phone. It is sent after you sign in.
        </Banner>
      )}
      {s.permissionsChangedAt && (
        <Banner tone="warn" title="What you may do has changed">
          Since {fmtDateTime(s.permissionsChangedAt)} some saved work was not accepted. It is listed under Could not save.
        </Banner>
      )}
      {old.length > 0 && (
        <Banner tone="warn" title={old.some((w) => w!.expired) ? "Some work waited too long" : `Send within ${Math.min(...old.map((w) => w!.hoursLeft))} hours`}>
          Work that waits on the phone more than {policy!.maxQueueAgeHours} hours is checked by your supervisor before it is saved. Connect to Wi-Fi soon.
        </Banner>
      )}

      <Card>
        <CardTitle action={<SyncNowButton siteId={currentSiteId} userId={userId} />}>This phone</CardTitle>
        <div className="flex flex-wrap items-center gap-2" data-testid="waiting-status">
          <Chip tone={i.tone === "ok" ? "ok" : i.tone === "bad" ? "bad" : i.tone === "warn" ? "warn" : "info"}>{i.text}</Chip>
          <span className="text-[14px] text-muted" suppressHydrationWarning>
            {s.lastSyncAt ? `Last sent ${fmtDateTime(s.lastSyncAt)}` : "Nothing sent yet from this phone"}
          </span>
        </div>
        {s.lastError && <p className="mt-3 text-[14px] text-[var(--warn-fg)]">{s.lastError}</p>}
      </Card>

      <Card>
        <CardTitle>Could not save</CardTitle>
        {openProblems.length === 0 && refusedHere.length === 0 ? (
          <EmptyState title="Nothing here">If the server cannot save something you did without internet, it shows here with the reason and what to do.</EmptyState>
        ) : (
          <ul className="divide-y divide-line" data-testid="problem-list">
            {openProblems.map((p) => (
              <ProblemRow key={p.id} p={p} />
            ))}
            {refusedHere.map((e) => {
              const x = explain(e.reasonCode, null);
              return <ProblemRow key={e.id} p={{ id: e.conflictId ?? e.id, what: e.summary, number: e.appliedEntityNumber ?? null, reason: "Could not save", why: x.why, todo: x.todo, who: x.who, open: true, status: "Your supervisor is checking it", doneAt: e.createdAt }} link={!!e.conflictId} />;
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>Waiting on this phone</CardTitle>
        {waiting.length === 0 ? (
          <EmptyState title="Nothing waiting">Weighing and counting you save without internet show here until they are sent.</EmptyState>
        ) : (
          <ul className="divide-y divide-line" data-testid="outbox-list">
            {waiting.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="break-words text-[14px] font-medium">{e.summary}</p>
                  <p className="text-[13px] text-muted" suppressHydrationWarning>
                    Done {fmtDateTime(e.createdAt)}
                    {e.status === "failed" && e.lastError ? ` · ${e.lastError}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <OutboxChip entry={e} />
                  {e.status !== "syncing" &&
                    (asking === e.id ? (
                      // ADR-143 R20: asked on the page, never a browser pop-up.
                      <span role="alertdialog" aria-label="Please confirm" className="flex basis-full flex-col gap-2 rounded-[8px] border border-[var(--warn-bd)] bg-[var(--warn-bg)] p-3 text-[14px]">
                        <span className="font-medium text-fg">Delete &ldquo;{e.summary}&rdquo;? It will not be sent. Do it again on the screen if it is needed.</span>
                        <span className="flex flex-wrap gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setAsking(null);
                              void run(`rm-${e.id}`, () => syncAgent().removeFromQueue(e.id), "Deleted. It will not be sent.");
                            }}
                          >
                            Yes, delete
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setAsking(null)}>
                            Keep it
                          </Button>
                        </span>
                      </span>
                    ) : (
                      <Button variant="ghost" size="sm" disabled={busy !== null || !s.online} onClick={() => setAsking(e.id)} title={s.online ? undefined : "Needs internet"}>
                        Delete
                      </Button>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>Sent</CardTitle>
        {sent.length === 0 && closedProblems.length === 0 ? (
          <p className="text-[14px] text-muted">Nothing sent in the last day.</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="sent-list">
            {sent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0 break-words text-[14px]">
                  {e.summary}
                  {e.appliedEntityNumber ? ` · ${e.appliedEntityNumber}` : ""}
                </span>
                <OutboxChip entry={e} />
              </li>
            ))}
            {closedProblems.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <Link href={`/sync/conflicts/${p.id}`} className="min-w-0 break-words text-[14px] text-primary-text hover:underline">
                  {p.what}
                  {p.number ? ` · ${p.number}` : ""}
                </Link>
                <Chip tone="neu">{p.status}</Chip>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>Offline data</CardTitle>
        <p className="mb-3 text-[14px] text-muted">
          Items, lots, places, open counts and today&apos;s batches of your site, so you can weigh and count without internet. It is saved again by itself every hour while there is internet. No prices and no personal data.
        </p>
        <ul className="divide-y divide-line" data-testid="offline-data">
          {sites.map((site) => (
            <li key={site.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0 space-y-1">
                <p className="font-medium">
                  {site.code} · {site.name}
                </p>
                <FreshnessBadge at={s.referenceAt[site.id]} staleAfterHours={policy?.fullRefreshAfterHours ?? 24} />
                {s.truncated[site.id] && <p className="text-[13px] text-[var(--warn-fg)]">Too much to keep it all. The newest are saved; ask IT if something is missing.</p>}
              </div>
              <Button variant="secondary" size="sm" disabled={busy !== null || !s.online} onClick={() => void run(`ref-${site.id}`, () => syncAgent().refreshReference(site.id), `Offline data for ${site.code} saved on this phone.`)}>
                {busy === `ref-${site.id}` ? "Saving…" : "Save now"}
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <LinkButton href="/offline" variant="secondary">
            Open the Offline page
          </LinkButton>
        </div>
      </Card>

      <details className="rounded-[8px] border border-line bg-surface p-4" data-testid="for-it">
        <summary className="min-h-[44px] cursor-pointer content-center font-display text-[16px] font-semibold">For IT</summary>
        <div className="mt-3 space-y-5">
          <PhoneCheck referenceAt={s.referenceAt[currentSiteId] ?? null} />
          <DeviceCard sites={sites} currentSiteId={currentSiteId} busy={busy} run={run} online={s.online} device={s.snapshot?.device ?? null} required={!!s.snapshot?.requireRegisteredDevice} deviceKey={s.deviceKey} />
        </div>
      </details>
    </div>
  );
}

function ProblemRow({ p, link = true }: { p: Problem; link?: boolean }) {
  return (
    <li className="space-y-1 py-3" data-testid="problem">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words font-medium">
          {p.what}
          {p.number ? ` · ${p.number}` : ""} <span className="text-[var(--bad-fg)]">· {p.reason}</span>
        </p>
        <Chip tone="warn">{p.status}</Chip>
      </div>
      <p className="text-[14px]">
        <span className="font-semibold">Why: </span>
        {p.why}
      </p>
      <p className="text-[14px]">
        <span className="font-semibold">What to do: </span>
        {p.todo}
      </p>
      <p className="text-[13px] text-muted" suppressHydrationWarning>
        Done {fmtDateTime(p.doneAt)}
        {link && (
          <>
            {" · "}
            <Link href={`/sync/conflicts/${p.id}`} className="font-medium text-primary-text hover:underline">
              See details
            </Link>
          </>
        )}
      </p>
    </li>
  );
}

/** ADR-146 §6: "Check this phone for no-internet work". Runs on the phone; changes nothing on the server. */
function PhoneCheck({ referenceAt }: { referenceAt: string | null }) {
  const [lines, setLines] = useState<CheckLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h3 className="font-display text-[15px] font-semibold">Check this phone</h3>
      <p className="mt-1 text-[14px] text-muted">Checks that this phone can work without internet. To practise: check, turn on airplane mode, weigh or count, reload the page, turn airplane mode off, and see it under Sent.</p>
      <Button
        className="mt-2"
        variant="secondary"
        disabled={busy}
        data-testid="phone-check"
        onClick={async () => {
          setBusy(true);
          try {
            setLines(await checkPhone(browserCheckEnv(referenceAt)));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Checking…" : "Check this phone"}
      </Button>
      {lines && (
        <ul className="mt-3 divide-y divide-line rounded-[8px] border border-line" data-testid="phone-check-result">
          {lines.map((l) => (
            <li key={l.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[14px]">
              <span className="font-medium">{l.label}</span>
              <span className={l.ok ? "text-[var(--ok-fg)]" : "text-[var(--warn-fg)]"}>{l.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeviceCard({
  sites,
  currentSiteId,
  busy,
  run,
  online,
  device,
  required,
  deviceKey,
}: {
  sites: Site[];
  currentSiteId: string;
  busy: string | null;
  run: (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
  online: boolean;
  device: NonNullable<ReturnType<typeof useSync>["snapshot"]>["device"];
  required: boolean;
  deviceKey: string | null;
}) {
  const [label, setLabel] = useState("");
  const [deviceClass, setDeviceClass] = useState("floor_shared");
  const [siteId, setSiteId] = useState(currentSiteId);
  const [err, setErr] = useState<string | null>(null);
  return (
    <section>
      <h3 className="font-display text-[15px] font-semibold">Phone registration</h3>
      <p className="mt-1 text-[14px] text-muted">
        {required
          ? "At this site only registered phones may work without internet."
          : "Not needed to work without internet at this site. Register shared phones so IT can see them and stop a lost one."}
        {deviceKey ? ` Phone code ${deviceKey.slice(0, 8)}.` : ""}
      </p>
      {device && device.status !== "removed" ? (
        <div className="mt-2 space-y-2 text-[14px]">
          <p>
            <span className="font-medium">{device.label}</span> · site {device.siteCode}{" "}
            <Chip tone={device.status === "active" ? "ok" : device.status === "pending" ? "info" : "warn"}>{device.status === "active" ? "Registered" : device.status === "pending" ? "Waiting for approval" : "Stopped"}</Chip>
          </p>
          {device.status === "active" && required && (
            <p className="text-[13px] text-muted">Without internet here: {device.allowedWorkflows.length ? device.allowedWorkflows.map((w) => WORKFLOW_LABEL[w]).join(", ") : "nothing yet (ask your site manager)"}.</p>
          )}
          {device.status === "pending" && <p className="text-[13px] text-muted">A site manager or administrator approves it in Admin › Phones and tablets.</p>}
          {device.status === "suspended" && <p className="text-[13px] text-muted">An administrator stopped this phone. It cannot save work without internet until it is started again.</p>}
        </div>
      ) : (
        <form
          className="mt-2 grid gap-3 sm:grid-cols-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            setErr(null);
            if (label.trim().length < 3) {
              setErr("Name the phone (at least 3 letters), for example Weighing tablet 1.");
              return;
            }
            void run(
              "register",
              () =>
                syncAgent()
                  .registerDevice({ label: label.trim(), deviceClass, siteId })
                  .catch((e) => {
                    throw e instanceof OfflineRefused || e instanceof Error ? e : new Error("That did not work. Try again.");
                  }),
              "Sent. A site manager will approve it.",
            );
          }}
        >
          <Field label="Phone name" htmlFor="device-label" error={err ?? undefined}>
            <Input id="device-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Weighing tablet 1" maxLength={80} />
          </Field>
          <Field label="Kind" htmlFor="device-class">
            <Select id="device-class" value={deviceClass} onChange={(e) => setDeviceClass(e.target.value)}>
              <option value="floor_shared">Shared on the floor</option>
              <option value="personal">Personal phone</option>
              <option value="managed_tablet">Company tablet</option>
            </Select>
          </Field>
          <Field label="Site" htmlFor="device-site">
            <Select id="device-site" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
              {sites.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-3">
            <Button type="submit" variant="secondary" disabled={busy !== null || !online}>
              {busy === "register" ? "Sending…" : "Ask to register"}
            </Button>
            {!online && <p className="mt-1 text-[13px] text-muted">Needs internet.</p>}
          </div>
        </form>
      )}
    </section>
  );
}
