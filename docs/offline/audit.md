# Offline audit (2026-12-03)

Owner (2026-12-03): "Offline mode is a mess. You need to strategically revamp it with newer and more thoughtful
process." The owner delegated the design decisions. This page is the audit **before** any change. The design that
answers it is `docs/offline/design.md` (ADR-146).

Readers: the owner (column "What a person sees") and engineers (column "Root cause").

## How the audit was done

1. **Walked on the small (lite) demo**, production build with its service worker, own database `bryels_off_dev`,
   port 3731, Chromium through Playwright with `context.setOffline(true/false)`, phone 390 × 844 and tablet 820 × 1180,
   device scale 2. People: Rhea (operator), Jun (second operator, same shared phone), Lito (warehouse), Nina (QA).
   Situations: offline in the middle of weighing, a reload with no internet, two taps on Save, back online with the
   queue not sent yet, the same ingredient weighed again online, sign-out with unsent work (offline and online),
   another person signing in on the same phone, the sign-in ended by an administrator while work waited, a weighing
   queued four days ago, put-away and Scan with no internet, a QA screen with no internet.
2. **Read the code**: `src/lib/offline/*` (protocol, policy, store, device, outbox, agent, transport, words,
   weigh-queue, paper-packs), `src/lib/offline/server/*` (replay, commands, snapshot, devices, conflicts),
   `src/app/sw.ts`, `src/app/manifest.ts`, `src/ui/sync-status.tsx`, `src/ui/form.tsx`, `/sync`, `/sync/conflicts`,
   `/offline`, `/admin/devices`, the Weigh card, put-away, Scan and the floor TV.
3. Screenshots (before): `docs/qa/offline-shots/before-*.png`.

Severity: **Critical** = work can be lost or posted twice; **High** = a person cannot finish or is misled; **Medium** =
confusing or fragile; **Low** = tidy-up.

## Findings

| Id | Severity | What a person sees | Root cause | Evidence |
|---|---|---|---|---|
| O-01 | Critical | Signing out with unsent work offers only **Discard and sign out** or stay. "These changes have not reached the server and will be lost." With no internet even discarding fails ("Could not record the discarded changes…"), so the person cannot sign out at all. | `SignOutButton` → `clearForSignOut` posts discards to the server, then wipes the whole device store. The outbox has no idea of "keep it for that person". | before-4; audit pass 2 S1–S2 |
| O-02 | Critical | Rhea's unsent weighing on a shared phone disappears when Jun signs in. Nothing tells Rhea. A supervisor later finds a "change to check" from Rhea that she never saw. | One IndexedDB database for the whole device. `checkPerson` sends the previous person's queue under the NEW person's sign-in (the server parks it as `DEVICE_USER_CHANGED` or, as seen, `permission_denied`), then wipes it. | audit pass 2 P1–P3 |
| O-03 | Critical | A weighing saved offline shows "waiting for signal". After a reload the ingredient shows as **not weighed** again; Rhea weighs it a second time. When the first one is sent it is refused as "already been weighed" and goes to a supervisor. With "another lot follows" (part weighings) the second save is accepted and stock is taken twice. | The Weigh card keeps "queued" lines in React memory only (`useState`), not from the outbox; the page cannot know about work waiting on the phone. | before-3; pass 1 A5–A9 |
| O-04 | High | On a phone nobody registered (every phone in the live demo), Save with no internet says "No signal. What you typed is kept here. Tap Save again when you have signal." Nothing is kept on the phone. The real reason (phone not registered) is hidden. | Offline weighing and counting need a device registered by a site manager with a list of "workflows"; the Weigh card swallows the refusal from `enqueue` and shows a generic sentence. | before-1; pass 1 A1 |
| O-05 | High | Reloading any page with no internet shows a different screen ("Offline workspace": Count, Weighing, Queue, Paper records) that says "Needs a connection: this device is not registered for this workflow offline" and "No offline data for NFD yet". | The service worker answers every failed page load with `/offline`. That page needs a registered device AND reference data that someone must download by hand on `/sync`. | before-2; pass 1 A2–A3 |
| O-06 | High | Two different weighing screens with different rules: the Weigh card (online page) and the offline workspace's Weighing tab (needs downloaded data, refuses part weighings the card allows, other words). | The offline workspace was built as a separate capture app (W4D); the Weigh card got its own queue path later (ADR-130 B6). Two mechanisms for one task. | code |
| O-07 | High | Words a factory person does not use: "Sync", "Synced", "Conflicts 1", "Pending sync", "Offline sign-in valid until", "workflow", "Device registration", "Re-apply as a new change", "Escalate", "Queue". The same screen has three names: "Working without signal" (menu), "Sync status" (app shortcut), "Offline workspace". | Words grew per wave; no single word table (ADR-143 R1 applies to statuses but the sync words live in four files). | before-5, before-2 |
| O-08 | High | Any refusal by the server (wrong lot, permission, old item, sign-in ended) becomes "Needs review" with the server's technical sentence, e.g. "You no longer have permission for this at this site (production.dispense_record.create)". The person is not told what to do; only a supervisor can close it. | `replay.ts` writes a `sync_conflicts` row for every refusal; the device shows `lastError` as is. No "why / what to do" in plain words, no split between "you can fix it" and "a supervisor decides". | before-5 (counts), pass 2 X3 |
| O-09 | High | When the connection is fine and nothing waits, there is no indicator at all; offline it says "Offline" or just an icon and a number on phones. The owner asked for one always-visible line in words. | `SyncChip` hides itself when all is sent (round 5 choice); phones show icon + number only. | before-3 (icon "1") |
| O-10 | Medium | After a deploy the page keeps running old code while the new service worker takes over at once (`skipWaiting`). Rarely a page opened offline right after a deploy cannot load a chunk. | `skipWaiting: true` + `clientsClaim: true` with a hand-kept `CACHE_VERSION = "v1"`; `/offline` precache revision is the commit SHA or a random id per build. No deploy note says how a new version reaches the floor. | code |
| O-11 | Medium | Work waits until the app is opened again; closing the app on Android means nothing is sent. | No Background Sync; the agent only flushes while a tab is open (`docs/offline-sync.md` §11.4). | code |
| O-12 | Medium | Two open tabs both send the queue at the same moment; the server answers "already in progress" and the person sees a retry. A command number can be taken twice by two tabs; the second command is then refused as "This idempotency key was already used by another change" **with no row for the supervisor** — it is lost from view. | The command sequence lives in `localStorage` (not atomic between tabs); `sync_commands_device_sequence_uq` makes the insert do nothing, and `replay.ts` treats "no row with this id" as a duplicate key without writing a conflict. Each tab runs its own agent with no lock. | code (`device.ts`, `replay.ts` insert path) |
| O-13 | Medium | Order of work on one record is not guaranteed: if the server says "try again later" for one weighing, a later weighing of the same ingredient in the same send is applied first. | FIFO is per device by sequence on the phone; the server goes on with the rest of the batch after a `retry`; nothing holds back later commands of the same record. | code (`replay.ts`, `outbox.ts dueBatch`) |
| O-14 | Medium | A sign-in ended by an administrator (or a phone queue older than 72 h) parks the work for a supervisor with "Review before applying". The person sees "Needs review" and the technical text. | Policy is right (stale work is checked by a person, A-OFF-02/09) but shown as an error code; no countdown on the Weigh card. | pass 2 X1–X3 |
| O-15 | Medium | Put-away, moving stock, Scan, Take a few out, Step done, Finish: "No internet. Nothing was saved." That is clear, but the sentence talks about the paper batch record even on warehouse screens. Some forms with their own `useActionState` (quality, admin, closure) still show the error page. | `NO_INTERNET_SAVE` is one sentence for every screen; not every form is wrapped. | before-6; pass 2 W2 |
| O-16 | Medium | Offline data (lots, shelves, batches) is only saved when someone presses **Download offline data** on `/sync`, per site. Nobody does; the offline page says "No offline data yet". | `refreshReference` is manual the first time; `autoRefreshReference` only refreshes sites already downloaded. | before-2 |
| O-17 | Low | Removing an unsent item needs internet (the server writes an audit row first). | `removeFromQueue` posts the discard before deleting. | code |
| O-18 | Low | The server can queue stock moves from any unregistered browser (`offline.anonymous_movement_requests` on by default) but no screen ever queues one. | `inventory.movement.transfer` offline command and its setting are dead code (no capture screen, `docs/offline-sync.md` §11.4). | code |
| O-19 | Low | — (no visible effect) | The out-of-tolerance deviation stub looks up the lot by number across all organisations (`commands.ts onRejected`), not the person's organisation. | code |
| O-20 | Low | `/sync` shows the device registration form (device name, "Kind of device", site) to every operator. It is an IT task. | Self-service registration on the person's page. | before-5 |

## What already works and is kept

- The server is the authority: every replayed command goes through `executeCommand` and the module's own service
  (permission, site, state machine, tolerance, lot status, `postMovement` row locks), with the same audit as online.
- Commands carry a client id (UUIDv7) and an idempotency key; a resend after a lost answer returns the stored result
  and posts once (integration test "replay_after_lost_response").
- Clock difference is measured at send time and flagged, not fatal.
- The paper batch record (ADR-134) prints from the device copy with no internet.
- No signed-in page is cached by the service worker (a shared phone never shows the previous person's pages).
- The supervisor's review page has real choices (keep, apply again, apply with a change, open a problem report,
  draft a stock correction) with notes and audit.

## Scope of the fix

Every Critical and High item is answered by `docs/offline/design.md` (ADR-146). The table in the design (§9) says,
item by item, what was done and what was left with a reason.
