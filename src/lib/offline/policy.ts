/**
 * Device-side offline rules (docs/offline-sync.md §1 rule 5, §4.1). Pure functions: no IndexedDB,
 * no fetch, no clock of their own, so the unit tests drive them with fixed times.
 */
import { BUILT_OFFLINE_WORKFLOWS, OFFLINE_COMMANDS, type AuthSnapshot, type OfflineCommandType, type OfflineWorkflow } from "./protocol";
import { CANNOT_SAVE_FOR_LATER } from "./words";

export const DEFAULT_RETRY_SCHEDULE_SECONDS = [5, 30, 120, 600, 1800];
export const TRANSPORT_TIMEOUT_MS = 30_000;
const HOUR = 3_600_000;

/**
 * Wait before the next send after `attempts` failed attempts (A-OFF-08): the schedule's entry for
 * this attempt, the last entry repeating, jittered ±20 %. `random` in [0, 1).
 */
export function retryDelayMs(attempts: number, scheduleSeconds: readonly number[] = DEFAULT_RETRY_SCHEDULE_SECONDS, random: number = Math.random()): number {
  const schedule = scheduleSeconds.length ? scheduleSeconds : DEFAULT_RETRY_SCHEDULE_SECONDS;
  const base = schedule[Math.min(Math.max(attempts, 1), schedule.length) - 1] * 1000;
  const jitter = 0.8 + 0.4 * Math.min(Math.max(random, 0), 0.999999);
  return Math.round(base * jitter);
}

/** HTTP answers that mean "the server did not decide": resend the same batch later (§4.1). */
export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export type QueueCode = "no_snapshot" | "snapshot_expired" | "session_expired" | "workflow_not_allowed" | "device_not_registered" | "device_blocked" | "permission_missing" | "site_not_allowed" | "not_offline_capable";
export type QueueDecision = { ok: true } | { ok: false; code: QueueCode; message: string };

const no = (code: QueueCode): QueueDecision => ({ ok: false, code, message: CANNOT_SAVE_FOR_LATER[code] });

/**
 * May this be saved on the phone for later, now? Mirrors what the server re-checks when it arrives; a "no" here only
 * prevents work the server would refuse anyway (A-OFF-02 offline time limit, expired sign-in, the task list, the place,
 * the permission there). ADR-146: a registered device is needed only when `requireRegisteredDevice` is on; a device an
 * administrator suspended or removed is always refused.
 */
export function canQueueOffline(snapshot: AuthSnapshot | null, type: string, siteId: string, now: Date): QueueDecision {
  if (!snapshot) return no("no_snapshot");
  if (!(type in OFFLINE_COMMANDS)) return no("not_offline_capable");
  const def = OFFLINE_COMMANDS[type as OfflineCommandType];
  if (now.getTime() > new Date(snapshot.expiresAt).getTime()) return no("snapshot_expired");
  if (snapshot.sessionExpiresAt && now.getTime() > new Date(snapshot.sessionExpiresAt).getTime()) return no("session_expired");
  if (!snapshot.sites.some((s) => s.id === siteId)) return no("site_not_allowed");
  const workflow: OfflineWorkflow = def.workflow;
  if (!BUILT_OFFLINE_WORKFLOWS.includes(workflow) || !(snapshot.siteWorkflows[siteId] ?? []).includes(workflow)) return no("workflow_not_allowed");
  const device = snapshot.device;
  if (device && (device.status === "suspended" || device.status === "removed")) return no("device_blocked");
  if (snapshot.requireRegisteredDevice) {
    const granted = device && device.status === "active" && device.siteId === siteId ? device.allowedWorkflows : [];
    if (!granted.includes(workflow)) return no("device_not_registered");
  }
  if (!(snapshot.permissions[siteId] ?? []).includes(def.permission)) return no("permission_missing");
  return { ok: true };
}

/**
 * Hours left before a queued command needs review (A-OFF-09), or null when far away. The device
 * warns from the last quarter of the window (at least 12 h before).
 */
export function queueAgeWarning(clientCreatedAt: string, now: Date, maxQueueAgeHours: number): { hoursLeft: number; expired: boolean } | null {
  const age = now.getTime() - new Date(clientCreatedAt).getTime();
  const limit = maxQueueAgeHours * HOUR;
  const left = limit - age;
  if (left <= 0) return { hoursLeft: 0, expired: true };
  if (left <= Math.max(limit / 4, 12 * HOUR)) return { hoursLeft: Math.ceil(left / HOUR), expired: false };
  return null;
}

/** ADR-146 (A-OFF-13): offline data is saved again by itself while online when older than this. */
export const REFERENCE_AUTO_REFRESH_MS = 60 * 60_000;

/** True when cached reference data is older than the full-refresh window (A-OFF-01). */
export function isReferenceStale(refreshedAt: string | null | undefined, now: Date, fullRefreshAfterHours: number): boolean {
  if (!refreshedAt) return true;
  return now.getTime() - new Date(refreshedAt).getTime() > fullRefreshAfterHours * HOUR;
}
