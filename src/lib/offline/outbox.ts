/**
 * The outbox (ADR-146, docs/offline/design.md §4; server side docs/offline-sync.md §4).
 *
 * - One outbox per person (their own IndexedDB). Every entry keeps its UUIDv7 id and idempotency key for life, so a
 *   resend after a lost answer is harmless; a second tap with the same form key finds the first entry.
 * - FIFO per person by `sequence`; an entry waits while an earlier entry of the same record (`recordKey`) is not decided
 *   (FIFO per record). Independent records do not wait for each other; a refused entry does not block later ones.
 * - Only entries owned by the person signed in are sent (`owner`); the server holds anything else (`OTHER_PERSON`).
 * - Transport failures back off on the A-OFF-08 schedule (±20 %) and become `failed` after `maxAttempts`; a server
 *   decision is final (`synced` or `conflict`) and is never resent.
 *
 * Pure orchestration over the store and an injected transport, unit-tested with fake-indexeddb and a fake clock.
 */
import { uuidv7 } from "uuidv7";
import { canQueueOffline, retryDelayMs } from "./policy";
import { OFFLINE_COMMANDS, SYNC_BATCH_MAX, recordKeyOf, type AuthSnapshot, type OfflineCommandType, type SyncCommandWire, type SyncItemResult } from "./protocol";
import { type OfflineDb, type OutboxEntry, type OutboxStatus, META, getSnapshot, log, setMeta } from "./store";

export class OfflineRefused extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "OfflineRefused";
  }
}

export type EnqueueInput<T extends OfflineCommandType = OfflineCommandType> = {
  type: T;
  payload: Record<string, unknown>;
  siteId: string;
  summary: string;
  dependsOn?: string | null;
  /** The form's own key (a UUID): a second tap with the same key returns the first entry instead of a second one. */
  idempotencyKey?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Saves one command for later after the same checks the server re-runs (offline time limit, sign-in, task list, place,
 * permission, payload shape). Throws OfflineRefused with the plain reason. `sequence` reserves the device's next
 * number (atomic, `nextDeviceSequence`).
 */
export async function enqueue(db: OfflineDb, input: EnqueueInput, deps: { now: Date; sequence: () => number | Promise<number> }): Promise<OutboxEntry> {
  const snapshot = await getSnapshot(db);
  const decision = canQueueOffline(snapshot, input.type, input.siteId, deps.now);
  if (!decision.ok) throw new OfflineRefused(decision.code, decision.message);
  const parsed = OFFLINE_COMMANDS[input.type].payload.safeParse(input.payload);
  if (!parsed.success) throw new OfflineRefused("validation", parsed.error.issues[0]?.message ?? "Check what you typed.");
  const s = snapshot as AuthSnapshot;
  const key = input.idempotencyKey && UUID.test(input.idempotencyKey) ? input.idempotencyKey : null;
  if (key) {
    const same = await db.outbox.where("idempotencyKey").equals(key).first();
    if (same) return same;
  }
  const sequence = await deps.sequence();
  const now = deps.now.toISOString();
  const id = uuidv7();
  const payload = parsed.data as Record<string, unknown>;
  const entry: OutboxEntry = {
    id,
    idempotencyKey: key ?? crypto.randomUUID(),
    type: input.type,
    payload,
    siteId: input.siteId,
    summary: input.summary.slice(0, 300),
    createdAt: now,
    sequence,
    recordKey: recordKeyOf(input.type, payload, id),
    dependsOn: input.dependsOn ?? null,
    authSnapshotIssuedAt: s.issuedAt,
    authSnapshotSessionId: s.sessionId,
    authSnapshotUserId: s.userId,
    status: "pending",
    attempts: 0,
    nextAttemptAt: deps.now.getTime(),
    lastError: null,
    errorCode: null,
    reasonCode: null,
    conflictId: null,
    appliedEntityNumber: null,
    receivedAt: null,
    updatedAt: now,
  };
  await db.transaction("rw", db.outbox, async () => {
    if (key && (await db.outbox.where("idempotencyKey").equals(key).count())) return;
    await db.outbox.add(entry);
  });
  return (key ? await db.outbox.where("idempotencyKey").equals(key).first() : null) ?? entry;
}

/** After a crash or a closed tab, commands that were in flight go back to pending (the server answers a resend from its stored result). */
export async function recoverInterrupted(db: OfflineDb) {
  await db.outbox.where("status").equals("syncing").modify({ status: "pending" });
}

export function toWire(e: OutboxEntry): SyncCommandWire {
  return {
    id: e.id,
    idempotencyKey: e.idempotencyKey,
    type: e.type,
    payload: e.payload,
    siteId: e.siteId,
    clientCreatedAt: e.createdAt,
    clientSequence: e.sequence,
    dependsOn: e.dependsOn,
    authSnapshotIssuedAt: e.authSnapshotIssuedAt,
    authSnapshotSessionId: e.authSnapshotSessionId,
    authSnapshotUserId: e.authSnapshotUserId,
  };
}

const UNDECIDED: OutboxStatus[] = ["pending", "syncing", "failed"];
const keyOf = (e: OutboxEntry) => e.recordKey ?? `cmd:${e.id}`;

/**
 * Due commands in order (FIFO per person, held per record). `owner`: only that person's entries are ever taken. A
 * command whose dependency already failed is closed locally as `dependency_failed` and not sent.
 */
export async function dueBatch(db: OfflineDb, now: Date, max = SYNC_BATCH_MAX, owner: string | null = null): Promise<OutboxEntry[]> {
  const open = (await db.outbox.where("status").anyOf(UNDECIDED).toArray()).sort((a, b) => a.sequence - b.sequence);
  const held = new Set<string>();
  const out: OutboxEntry[] = [];
  for (const e of open) {
    if (out.length >= max) break;
    if (owner && e.authSnapshotUserId !== owner) continue;
    const key = keyOf(e);
    if (e.status !== "pending" || e.nextAttemptAt > now.getTime() || held.has(key)) {
      // An earlier one of this record is not decided: later ones of the same record wait (FIFO per record).
      held.add(key);
      continue;
    }
    if (e.dependsOn) {
      const dep = await db.outbox.get(e.dependsOn);
      if (dep && dep.status === "conflict") {
        await db.outbox.update(e.id, { status: "conflict", reasonCode: "dependency_failed", errorCode: "DEPENDENCY_FAILED", lastError: "An earlier one was not saved, so this one was not sent.", updatedAt: now.toISOString() });
        continue;
      }
      if (dep && dep.status !== "synced" && !out.some((x) => x.id === dep.id)) {
        held.add(key);
        continue;
      }
    }
    out.push(e);
  }
  return out;
}

export type Policy = AuthSnapshot["policy"];
export const DEFAULT_POLICY: Policy = { retryScheduleSeconds: [5, 30, 120, 600, 1800], maxAttempts: 20, maxQueueAgeHours: 72, snapshotMaxAgeHours: 12, fullRefreshAfterHours: 24, clockSkewFlagMinutes: 10 };
export type TransportResult =
  | { kind: "ok"; results: SyncItemResult[]; snapshot: AuthSnapshot; permissionsChanged: boolean; serverTime?: string }
  | { kind: "unauthenticated" }
  | { kind: "transient"; message: string }
  | { kind: "refused"; status: number; message: string };
export type Transport = (commands: SyncCommandWire[]) => Promise<TransportResult>;

async function backoff(db: OfflineDb, ids: string[], now: Date, policy: Policy, message: string, random: () => number) {
  for (const id of ids) {
    const e = await db.outbox.get(id);
    if (!e) continue;
    const attempts = e.attempts + 1;
    const failed = attempts >= policy.maxAttempts;
    await db.outbox.update(id, {
      status: (failed ? "failed" : "pending") as OutboxStatus,
      attempts,
      nextAttemptAt: failed ? Number.MAX_SAFE_INTEGER : now.getTime() + retryDelayMs(attempts, policy.retryScheduleSeconds, random()),
      lastError: message,
      updatedAt: now.toISOString(),
    });
  }
}

export type FlushSummary = { sent: number; synced: number; conflicts: number; retrying: number; failed: number; needsSignIn: boolean; otherPerson: boolean; transportError: string | null; permissionsChanged: boolean };

/** How long a command waits when another person is signed in (it is kept for its owner, not retried as an error). */
const OTHER_PERSON_WAIT_MS = 5 * 60_000;

/**
 * Sends due commands until none is due or the transport fails. `owner` = the person signed in (null: whoever owns the
 * store; the server still holds another person's work). Never removes a command: decided rows are pruned later.
 */
export async function flush(db: OfflineDb, deps: { transport: Transport; now: () => Date; random?: () => number; maxBatches?: number; owner?: string | null }): Promise<FlushSummary> {
  const random = deps.random ?? Math.random;
  const sum: FlushSummary = { sent: 0, synced: 0, conflicts: 0, retrying: 0, failed: 0, needsSignIn: false, otherPerson: false, transportError: null, permissionsChanged: false };
  for (let i = 0; i < (deps.maxBatches ?? 20); i++) {
    const now = deps.now();
    const batch = await dueBatch(db, now, SYNC_BATCH_MAX, deps.owner ?? null);
    if (!batch.length) break;
    const snapshot = await getSnapshot(db);
    const policy: Policy = snapshot?.policy ?? DEFAULT_POLICY;
    const ids = batch.map((e) => e.id);
    await db.outbox.where("id").anyOf(ids).modify({ status: "syncing", updatedAt: now.toISOString() });
    sum.sent += batch.length;
    let res: TransportResult;
    try {
      res = await deps.transport(batch.map(toWire));
    } catch (e) {
      res = { kind: "transient", message: e instanceof Error ? e.message : "no connection" };
    }
    const at = deps.now();
    if (res.kind === "unauthenticated") {
      await db.outbox.where("id").anyOf(ids).modify({ status: "pending", lastError: "Sign in again to send it.", updatedAt: at.toISOString() });
      sum.needsSignIn = true;
      break;
    }
    if (res.kind === "transient") {
      await backoff(db, ids, at, policy, `Could not reach the server (${res.message}).`, random);
      sum.transportError = res.message;
      const after = await db.outbox.where("id").anyOf(ids).toArray();
      sum.failed += after.filter((e) => e.status === "failed").length;
      sum.retrying += after.filter((e) => e.status === "pending").length;
      break;
    }
    if (res.kind === "refused") {
      // HTTP 4xx (other than 401/408/429) for the whole batch: decided on the device, never resent (§4.1).
      await db.outbox.where("id").anyOf(ids).modify({ status: "conflict", errorCode: `HTTP_${res.status}`, lastError: res.message, updatedAt: at.toISOString() });
      sum.conflicts += ids.length;
      break;
    }
    if (res.snapshot?.userId && snapshot?.userId && res.snapshot.userId === snapshot.userId) await setMeta(db, META.snapshot, res.snapshot);
    await setMeta(db, META.lastSyncAt, at.toISOString());
    if (res.permissionsChanged) {
      sum.permissionsChanged = true;
      await setMeta(db, META.permissionsChanged, at.toISOString());
    }
    const received = res.serverTime ?? at.toISOString();
    const retry: string[] = [];
    const heldForOwner: string[] = [];
    for (const r of res.results) {
      const base = { errorCode: r.errorCode ?? null, lastError: r.errorMessage ?? null, reasonCode: r.reasonCode ?? null, conflictId: r.conflictId ?? null, updatedAt: at.toISOString() };
      if (r.status === "applied") {
        await db.outbox.update(r.id, { ...base, status: "synced", appliedEntityNumber: r.appliedEntityNumber ?? null, lastError: null, receivedAt: received });
        sum.synced++;
      } else if (r.status === "retry" && r.errorCode === "OTHER_PERSON") {
        heldForOwner.push(r.id);
      } else if (r.status === "retry") {
        retry.push(r.id);
      } else {
        await db.outbox.update(r.id, { ...base, status: "conflict", receivedAt: received });
        sum.conflicts++;
      }
    }
    // Commands the server did not answer stay pending (e.g. cut short); they are resent next time.
    const answered = new Set(res.results.map((r) => r.id));
    const unanswered = ids.filter((id) => !answered.has(id));
    if (retry.length) {
      await backoff(db, retry, at, policy, "The server asked to try again a bit later.", random);
      sum.retrying += retry.length;
    }
    if (heldForOwner.length) {
      // Another person is signed in: keep it for its owner, untouched (no attempt counted).
      await db.outbox.where("id").anyOf(heldForOwner).modify({ status: "pending", nextAttemptAt: at.getTime() + OTHER_PERSON_WAIT_MS, lastError: "Waiting for the person who saved it to sign in.", updatedAt: at.toISOString() });
      sum.otherPerson = true;
    }
    if (unanswered.length) await db.outbox.where("id").anyOf(unanswered).modify({ status: "pending", updatedAt: at.toISOString() });
    if (sum.otherPerson) break;
  }
  if (sum.sent) await log(db, "flush", `sent ${sum.sent}, saved ${sum.synced}, refused ${sum.conflicts}, retrying ${sum.retrying}, failed ${sum.failed}${sum.otherPerson ? ", held for owner" : ""}${sum.transportError ? ` (${sum.transportError})` : ""}`, deps.now());
  return sum;
}

/** "Send now": commands that were tried many times get a fresh budget; everything waiting is due now. */
export async function resetForSyncNow(db: OfflineDb, now: Date) {
  await db.outbox.where("status").equals("failed").modify({ status: "pending", attempts: 0, nextAttemptAt: now.getTime(), updatedAt: now.toISOString() });
  await db.outbox.where("status").equals("pending").modify({ nextAttemptAt: now.getTime() });
}

/** On an `online` event the schedule restarts from the first wait (§4.1) without resetting failed ones. */
export async function restartSchedule(db: OfflineDb, now: Date) {
  await db.outbox.where("status").equals("pending").modify({ nextAttemptAt: now.getTime() });
}

export type OutboxStats = Record<OutboxStatus, number> & { oldestPendingAt: string | null };
export async function outboxStats(db: OfflineDb): Promise<OutboxStats> {
  const all = await db.outbox.toArray();
  const s: OutboxStats = { pending: 0, syncing: 0, synced: 0, failed: 0, conflict: 0, oldestPendingAt: null };
  for (const e of all) {
    s[e.status]++;
    if ((e.status === "pending" || e.status === "failed" || e.status === "syncing") && (!s.oldestPendingAt || e.createdAt < s.oldestPendingAt)) s.oldestPendingAt = e.createdAt;
  }
  return s;
}

/** Commands the server has not decided yet (shown before sign-out). */
export async function unsentCommands(db: OfflineDb): Promise<OutboxEntry[]> {
  return (await db.outbox.where("status").anyOf(UNDECIDED).toArray()).sort((a, b) => a.sequence - b.sequence);
}

/** Lines of a record with work waiting on the phone (the Weigh page reads this so a saved line never looks open). */
export async function waitingFor(db: OfflineDb, recordKey: string): Promise<OutboxEntry[]> {
  return (await db.outbox.where("recordKey").equals(recordKey).toArray()).filter((e) => UNDECIDED.includes(e.status)).sort((a, b) => a.sequence - b.sequence);
}

/** Sent and refused rows are kept for a day on the phone so the person can see them, then pruned (refused ones stay on the server list). */
export async function pruneSynced(db: OfflineDb, now: Date, keepMs = 24 * 3_600_000) {
  const cutoff = new Date(now.getTime() - keepMs).toISOString();
  const old = await db.outbox.where("status").anyOf(["synced", "conflict"]).filter((e) => e.updatedAt < cutoff).primaryKeys();
  await db.outbox.bulkDelete(old);
}
