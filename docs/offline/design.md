# Offline design (ADR-146, 2026-12-03)

Answers `docs/offline/audit.md`. Supersedes, where they differ, ADR-018 (registered devices, the six offline
"workflows", sign-out clearing), ADR-125 §1 (only the parts about stock moves) and the device-side parts of
`docs/offline-sync.md` §2, §3, §6 and §8. The server rules of `docs/offline-sync.md` §4 and §5 stay, with the changes
in §5 below. ADR-134 (paper batch record) is unchanged and is one of the offline tasks.

Readers: the owner and floor leads (§1, §2, §3 in plain words) and engineers (§4 onward).

## 1. The model in one paragraph

A short, fixed list of floor tasks works with no internet: **weigh an ingredient**, **count stock** and **print the
paper batch record**. What you do in those tasks is saved on your phone and sent by itself when Wi-Fi is back. Every
other screen says plainly **"No internet. Nothing was saved."** and keeps what you typed. One line in the top bar always
says how things are ("Online", "Offline · 3 waiting to send"). One page, **Waiting to send**, lists what your phone
still has to send, what was sent, and what could not be saved with why and what to do. Your saved work belongs to you:
it is never sent under someone else's name, and signing out keeps it for you. The server checks everything again when it
arrives, exactly like online; QA decisions, approvals and money never happen offline.

## 2. The offline tasks (the allow-list)

| Task | Who | Where on the phone | What the server re-checks when it arrives |
|---|---|---|---|
| Weigh an ingredient | operators (`production.dispense_record.create`) | Weigh page of the batch; the **Offline** page (Weigh) | batch state, the line, the lot (right material, reserved, OK to use, not expired), tolerance on the line total, the scale, how the lot was confirmed; stock taken through `postMovement` with row locks; the checker signs online afterwards |
| Count stock | counters (`inventory.stock_count.submit`) | the shelf form of an open count; the **Offline** page (Count) | count still open, the person is a counter, the lot is at the site, unit conversion |
| Print the paper batch record | anyone who can see the batch | batch page; the **Offline** page (Paper record) | nothing is sent (a printout); typing it in later is online (ADR-134) |

Everything else needs internet and says so. In particular **never offline**: QA decisions (OK to use, hold, reject),
approvals, anything with money, put-away, moving stock, picking, sending out, labels, Finish. The list lives in code
(`OFFLINE_TASKS`, `src/lib/offline/protocol.ts`); a unit test fails if a command outside it can be queued.

Put-away and stock moves were considered and left online (owner/warehouse decision Q-OFF-05): put-away has section rules,
box splits and the "not this item's section" question that a phone copy would have to repeat; goods left at the QA
waiting area for an hour are safe and still counted. The help page tells the warehouse what to do instead.

## 3. What a person sees

| Situation | Words (grade 5) | Where |
|---|---|---|
| Online, nothing waiting | **Online** (green dot) | top bar, every page |
| Online, sending | **Sending 3…** | top bar |
| No internet | **Offline** · and the number waiting (phone: "Offline · 3"; wider: "Offline · 3 waiting to send") | top bar; plus a strip under it: "Offline — 3 things will be sent when Wi-Fi is back." |
| Waiting but online (server slow) | **3 waiting to send** | top bar |
| Signed out by the system while work waits | **Sign in to send 3** | top bar, strip |
| Something could not be saved | **2 could not be saved** (red) | top bar, strip; tap → Waiting to send |
| Saved a weighing with no internet | "Purified Water: saved on this phone. It will be sent when Wi-Fi is back." The ingredient shows a cloud and **Saved on this phone** even after a reload | Weigh page |
| Pressed Save on a screen not on the list | "No internet. Nothing was saved. What you typed is still here. Try again when Wi-Fi is back." (+ "Making a batch? Write it on the paper batch record." on production screens) | the form |
| Reloaded a page with no internet | The **Offline** page: what you can do now (Weigh, Count, Paper record), what is waiting, "Go back when Wi-Fi is back" | full page |
| Signs out with unsent work | "3 things are not sent yet. They stay on this phone for you. They are sent the next time you sign in here." **Sign out (keep them)** / **Stay signed in** | dialog |
| Another person signs in on the same phone | Their own list only. Nothing of the first person is shown or sent | all |
| Could not save (server said no) | **Could not save** · what · **Why:** plain reason · **What to do:** plain step · who acts next (you, or your supervisor) | Waiting to send |

One word table: `src/lib/offline/words.ts` (indicator, item states, reasons → why / what to do). A unit test bans the
old words ("sync", "conflict", "queue", "snapshot", "workflow", "IndexedDB", "pending") from person-facing strings.

## 4. On the phone (engineers)

| Part | Where | Rule |
|---|---|---|
| Person's store | IndexedDB `bc-offline-u-<userId>` (`OfflineDb`, Dexie) | One database per person: outbox, meta, reference data, paper packs, log. A person's code only opens their own database. |
| Device store | IndexedDB `bc-offline-device` (`DeviceDb`) | The device key (moved from `localStorage` `bc.device.v1`, kept in sync for old pages), the person last signed in (`activeUserId`) for the Offline page and the service worker. No business data. |
| Old store | IndexedDB `bryels-care-offline` (W4D) | Moved once on start: unsent commands go to the database of the person who queued them (their `authSnapshotUserId`), the old database is deleted. |
| Command | `OutboxEntry` | `id` UUIDv7, `idempotencyKey` (never changes on resend), `type` (allow-list), `payload` (zod-checked), `siteId`, `createdAt` (device time), `sequence` (per person, from a counter in the same IndexedDB transaction as the add — atomic across tabs), `recordKey` (the record it changes: `batch_material:<id>`, `count:<id>:<location>`), `ownerUserId`, snapshot fields, state. |
| Order | `dueBatch` | FIFO per person by `sequence`; a command waits while an earlier command with the same `recordKey` is not decided (FIFO per record). Independent records do not wait for each other. A refused command does not block later ones (the server re-checks them). |
| Retry | `retryDelayMs` | 5 s, 30 s, 2 min, 10 min, 30 min, then every 30 min, ±20 % (A-OFF-08, setting). After `max_attempts` the command shows "Tried many times. Tap Send now." Restart from 5 s on `online` and on Send now. |
| One sender | `navigator.locks` (`bc-send-<userId>`) | Only one tab (or the service worker) sends at a time; without the Web Locks API each tab sends and the server's idempotency keeps it harmless. |
| Background | Background Sync tag `bc-send` | Registered after every save on a phone that supports it (Chrome on Android). The service worker asks an open tab to send; with no tab open it sends the active person's commands itself with the same code. iPhone/iPad: sends when the app is opened. |
| Never as someone else | `flush` | Only the database of the person signed in is sent, and only entries whose `ownerUserId` is that person. The server holds (does not apply, does not park) a command whose owner is not the session's person (`OTHER_PERSON`). |
| Sign-out | `SignOutButton`, `agent.signOut` | Sends first if online; then deletes the person's reference data and paper copies; **unsent commands stay** in that person's database; if nothing is unsent the whole database is deleted. Runtime caches are cleared. |
| Reference data | `GET /api/v1/sync/reference` | Saved by itself for the current site when the person holds a task permission there, when missing or older than 1 hour (A-OFF-13), while online. Caps: 3,000 lots, 2,000 materials, 50 batches, 2,000 places; `truncated` is shown as "Some items are not on this phone". Freshness: "Saved on this phone 08:14". |
| Service worker | `src/app/sw.ts` | Precache: build assets, icons, `/offline` (revision = commit). Runtime: `/_next/static` cache-first (keeps the previous build's files so an open page survives a deploy), images/fonts stale-while-revalidate. Never a signed-in page or `/api`. Failed page load → `/offline`. Background Sync handler. |

## 5. On the server (engineers)

Unchanged: `POST /api/v1/sync/commands` records each command, answers a resend from the stored row, re-runs it through
`executeCommand` and the module's own service (permission and site with the CURRENT access, state machine, lot,
tolerance, `postMovement` row locks), writes the audit, and writes a `sync_conflicts` row for every refusal (the
supervisor's list and the record of what happened).

Changed:

1. **Other person → hold.** A command whose `authSnapshotUserId` is not the session's person is answered `retry` with
   `OTHER_PERSON` and not recorded; it stays on the phone for its owner. (Was: parked for a supervisor.)
2. **FIFO per record on the server.** In a batch, once a command is answered `retry`, later commands with the same
   record key are answered `retry` (`WAITING_FOR_EARLIER`) without running.
3. **No lost commands on a number clash.** When the insert does nothing because the device and sequence are taken by
   another command, the command is recorded without the sequence and processed (was: refused with no row).
4. **Registered device optional.** New setting `offline.require_registered_device` (default **off**, change needs
   approval, A-OFF-11). Off: any signed-in person with the permission at the site may queue the allow-listed tasks on a
   supported browser; the device key is still sent so a device an administrator **suspended or removed** is refused.
   On: the W4D rule (an active device with the task granted).
5. **Stock moves removed** from the offline commands (`inventory.movement.transfer`, setting
   `offline.anonymous_movement_requests`): no screen ever queued them (O-18). An old phone that still sends one gets
   "Needs internet: do it again online" (`ONLINE_ONLY`).
6. **Count by lot number and unit.** The count command also accepts `lotRef` (the label or number, resolved like the
   online form) and `qtyUom`, so the online shelf form can save to the phone with no internet.
7. The deviation stub for an out-of-tolerance weighing looks the lot up in the person's organisation only (O-19).
8. **The person's own sign-out does not park their work.** Work saved before the person signed out themselves
   (`sessions.revoked_reason = "signed out"`, no `revoked_by`) is accepted under their next sign-in, like an
   idle-expired session (A-W4D-02); this is what makes A-OFF-12 work. A sign-in ended by an administrator or the system
   (any other reason, or `revoked_by` set) still parks it as `SESSION_REVOKED` for the supervisor. Found by the e2e
   (`tests/e2e/offline.cjs` step 3), tested in `tests/integration/platform/offline-adr146.test.ts`.

Who resolves what: the person sees every refusal with why and what to do; the supervisor (`platform.sync_conflict.*`,
"Phone changes to check") closes it: keep the server's version, save it again (as the person who did it), save it with
a change, open a problem report, or draft a stock correction (unchanged, audited).

## 6. Practice offline (for IT)

On Waiting to send › For IT, **Check this phone for no-internet work** runs, on the phone, with no server change:
service worker active and controlling the page; the Offline page saved; IndexedDB can save and read a test row;
storage kept (`navigator.storage.persist`) and space left; Background Sync available; offline data for the site and its
age; the server reachable and the clock difference. Each line says OK or what to do ("Open the app once with Wi-Fi").
A walk-through for IT: turn on airplane mode, weigh, reload, turn it off, see it sent (help page §IT).

## 7. Device registration (kept, simplified)

Kept because IT needs a list of floor phones and a way to block a lost one: `/admin/devices` (approve, suspend, remove)
and the self-service request now sit under Waiting to send › For IT, not in the person's way. Not required to work
offline unless `offline.require_registered_device` is turned on (reason: the device key proves nothing about the
person; the server already checks the person's current permission and site for every command).

## 8. Deploys and versions

- Railway sets `RAILWAY_GIT_COMMIT_SHA`; it is the precache revision of `/offline`, so every deploy refreshes it.
- `skipWaiting` + `clientsClaim`: a new service worker takes over at once; the open page keeps its already-loaded code,
  and the `/_next/static` runtime cache keeps the previous build's files, so an open Weigh page keeps working through a
  deploy. Commands saved by the old page stay readable: the store schema only grows (Dexie versions), never renames.
- Bump `CACHE_VERSION` in `sw.ts` only when the caching scheme changes (it deletes the old runtime caches).
- After a deploy that changes the outbox format, the old format must still replay for 7 days (the longest queue,
  `offline.max_queue_age_hours` = 72 h, plus margin).

## 9. Audit items: done or not

| Id | Answer | State |
|---|---|---|
| O-01 | Sign-out keeps unsent work for that person; no discard at sign-out | done |
| O-02 | One store per person; never sent as another; server holds `OTHER_PERSON` | done |
| O-03 | Weigh page reads the outbox: a saved line stays "Saved on this phone" after reload; no second weighing | done |
| O-04 | Registration optional; the refusal reason is shown, never a generic "No signal" | done |
| O-05 | The Offline page needs no registration and gets data by itself | done |
| O-06 | One weighing rule set: the Offline page keeps its capture for reloads; the Weigh page is the main one; both use the same command, words and outbox | partly (two screens remain, same command and rules) |
| O-07 | One word table and page names: Waiting to send, Offline | done |
| O-08 | Plain why / what to do / who per reason | done |
| O-09 | Indicator always visible + strip offline | done |
| O-10 | Deploy notes §8; static cache keeps old files | done (notes) |
| O-11 | Background Sync where supported | done (Android Chrome); iPhone sends on open |
| O-12 | Atomic sequence in IndexedDB, Web Locks, server clash fix | done |
| O-13 | FIFO per record on phone and server | done |
| O-14 | Plain words for old and signed-out work | done (policy unchanged) |
| O-15 | Shorter sentence, paper hint only for production | partly (forms with their own `useActionState` in quality/admin/closure unchanged) |
| O-16 | Offline data saved by itself | done |
| O-17 | Removing an unsent item works offline (audit sent later) | not done (low; still needs internet, says so) |
| O-18 | Stock moves removed from offline commands | done |
| O-19 | Lot lookup scoped to the organisation | done |
| O-20 | Registration under "For IT" | done |

## 10. Assumptions (also in `docs/PRD.md`)

| Id | Assumption | Default | Needs |
|---|---|---|---|
| A-OFF-10 | The offline tasks are weigh, count and print the paper record; put-away and stock moves stay online | as listed | owner, warehouse lead, QA |
| A-OFF-11 | A registered device is not required to work offline (`offline.require_registered_device`) | off | owner, IT, security |
| A-OFF-12 | Unsent work stays on the phone after sign-out, for that person only, until it is sent the next time they sign in on it (work older than 72 h then goes to the supervisor, A-OFF-09) | kept | owner, IT, security |
| A-OFF-13 | Offline data is refreshed by itself when older than 1 hour while online | 1 h | IT |
| A-OFF-14 | Background sending on Android Chrome only; iPhone/iPad send when the app is opened | as built | IT |
| A-OFF-15 | Work queued by one person is never sent while another is signed in; it waits for its owner | as built | owner |
