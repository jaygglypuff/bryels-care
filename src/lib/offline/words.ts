/**
 * ADR-146: every word a person reads about working with no internet, in one place (grade-5 words, ADR-088). Isomorphic
 * and pure: the top-bar indicator, the strip, the Waiting to send page, the No internet page, the Weigh and Count saves
 * and the forms that cannot work offline all read from here. `tests/unit/offline/offline-words.test.ts` bans the old
 * technical words ("sync", "conflict", "queue", "snapshot", "workflow", …) from these strings.
 */
import type { ActionState } from "@/lib/errors";
import type { SyncConflictReason } from "./protocol";

/** What a form says when a save cannot reach the server and the task is not one of the offline tasks. */
export const NO_INTERNET_SAVE = "No internet. Nothing was saved. What you typed is still here. Try again when Wi-Fi is back. Making a batch? Write it on the paper batch record and type it in later.";

/** True when the error means the request never reached the server (or the browser says it is offline). */
export function isNoConnection(e: unknown, online: boolean): boolean {
  if (!online) return true;
  if (!(e instanceof TypeError)) return false;
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(e.message);
}

/** False only when the browser says it is offline (Node and old browsers: treated as online). */
export function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function noInternetState(): ActionState {
  return { ok: false, tone: "warn", message: NO_INTERNET_SAVE };
}

/**
 * Wraps a server action for `useActionState`: a lost connection becomes the plain "No internet. Nothing was saved."
 * state; every other error is thrown as before (the page's error boundary).
 */
export function withNoInternet<S extends ActionState>(action: (prev: S, fd: FormData) => Promise<S>): (prev: S, fd: FormData) => Promise<S> {
  return async (prev, fd) => {
    try {
      return await action(prev, fd);
    } catch (e) {
      if (isNoConnection(e, browserOnline())) return noInternetState() as S;
      throw e;
    }
  };
}

// ------------------------------------------------------------------------------------------------ names

export const PAGE_WAITING = "Waiting to send";
/** The static page a phone shows when a page cannot load (the owner's word: "Offline"). */
export const PAGE_NO_INTERNET = "Offline";

const things = (n: number) => (n === 1 ? "1 thing" : `${n} things`);

// ------------------------------------------------------------------------------------------------ the indicator

export type IndicatorInput = {
  supported: boolean;
  online: boolean;
  sending: boolean;
  needsSignIn: boolean;
  /** Not sent yet (waiting, being sent, or tried many times). */
  waiting: number;
  /** Tried many times without reaching the server. */
  stuck: number;
  /** The server said no; open on the person's list. */
  problems: number;
};
export type Tone = "ok" | "info" | "warn" | "bad";
export type Indicator = { short: string; text: string; tone: Tone; strip: string | null };

/**
 * The one connection line (top bar, every page) and the strip under it. `short` fits a 390 px phone, `text` is the
 * full words, `strip` is the sentence shown under the top bar when something needs the person's eyes (null = no strip).
 */
export function indicator(s: IndicatorInput): Indicator {
  if (!s.supported) return { short: s.online ? "Online" : "Offline", text: s.online ? "Online" : "Offline", tone: s.online ? "ok" : "warn", strip: s.online ? null : "Offline — this browser cannot save work for later. Use Chrome, Safari or Edge." };
  if (s.problems) {
    const t = s.problems === 1 ? "1 could not be saved" : `${s.problems} could not be saved`;
    return { short: `${s.problems} not saved`, text: t, tone: "bad", strip: `${t}. Open Waiting to send to see why and what to do.` };
  }
  if (s.needsSignIn && s.waiting) return { short: `Sign in · ${s.waiting}`, text: `Sign in to send ${s.waiting}`, tone: "warn", strip: `Sign in again. ${things(s.waiting)} on this phone will be sent then.` };
  if (!s.online) {
    return { short: s.waiting ? `Offline · ${s.waiting}` : "Offline", text: s.waiting ? `Offline · ${s.waiting} waiting to send` : "Offline", tone: "warn", strip: s.waiting ? `Offline — ${things(s.waiting)} will be sent when Wi-Fi is back.` : "Offline — weighing and counting still work; they are sent when Wi-Fi is back." };
  }
  if (s.stuck) return { short: `${s.waiting} waiting`, text: `${s.waiting} waiting to send`, tone: "warn", strip: `${things(s.stuck)} could not be sent after many tries. Open Waiting to send and tap Send now.` };
  if (s.sending && s.waiting) return { short: `Sending ${s.waiting}`, text: `Sending ${s.waiting}…`, tone: "info", strip: null };
  if (s.waiting) return { short: `${s.waiting} waiting`, text: `${s.waiting} waiting to send`, tone: "info", strip: null };
  return { short: "Online", text: "Online", tone: "ok", strip: null };
}

// ------------------------------------------------------------------------------------------------ one item

export type ItemState = "pending" | "syncing" | "synced" | "failed" | "conflict";
export const ITEM_WORD: Record<ItemState, { word: string; tone: Tone }> = {
  pending: { word: "Waiting to send", tone: "info" },
  syncing: { word: "Sending…", tone: "info" },
  synced: { word: "Sent", tone: "ok" },
  failed: { word: "Tried many times", tone: "warn" },
  conflict: { word: "Could not save", tone: "bad" },
};

export type Who = "you" | "supervisor";
export type Explained = { why: string; todo: string; who: Who };

/**
 * Why the server said no and what to do, in plain words, by the reason code (and the error code where it says more).
 * `who` = who acts next: the person (do it again right), or the supervisor (something changed; they decide).
 */
export function explain(reason: SyncConflictReason | string | null | undefined, errorCode?: string | null): Explained {
  switch (errorCode) {
    case "ONLINE_ONLY":
      return { why: "This cannot be saved without internet.", todo: "Do it again on the screen when Wi-Fi is back.", who: "you" };
    case "QUEUE_AGE_EXCEEDED":
      return { why: "It waited on the phone for more than 3 days.", todo: "Your supervisor checks it and saves it if it is right.", who: "supervisor" };
    case "AUTH_SNAPSHOT_EXPIRED":
      return { why: "The phone was without internet too long before you did this.", todo: "Your supervisor checks it and saves it if it is right.", who: "supervisor" };
    case "SESSION_REVOKED":
    case "SESSION_EXPIRED":
    case "SESSION_UNKNOWN":
      return { why: "You were signed out (by the system or an administrator) before it was sent.", todo: "Your supervisor checks it and saves it if it is right.", who: "supervisor" };
    case "DEVICE_NOT_ACTIVE":
      return { why: "This phone was stopped by an administrator.", todo: "Ask IT. Your supervisor checks this one.", who: "supervisor" };
    case "DEVICE_NOT_ALLOWED":
      return { why: "This phone is not set up for work without internet.", todo: "Ask IT to set up the phone. Your supervisor checks this one.", who: "supervisor" };
    case "PERMISSIONS_CHANGED":
      return { why: "You may not do this any more at this place.", todo: "Ask your supervisor. They check this one.", who: "supervisor" };
  }
  switch (reason) {
    case "validation_failed":
      return { why: "Something in it was not right.", todo: "Do it again on the screen, with the right lot and amount.", who: "you" };
    case "permission_denied":
      return { why: "You may not do this at this place.", todo: "Ask your supervisor.", who: "supervisor" };
    case "site_not_allowed":
      return { why: "This place is not one of yours any more.", todo: "Ask your supervisor.", who: "supervisor" };
    case "state_changed":
      return { why: "Someone changed it while you had no internet (for example it was already weighed).", todo: "Your supervisor compares the two and keeps the right one.", who: "supervisor" };
    case "stock_not_eligible":
      return { why: "That lot may not be used now (QA stopped it, or it expired).", todo: "Do not use it. Tell your supervisor; they decide.", who: "supervisor" };
    case "insufficient_stock":
      return { why: "There is not that much of the lot at that place.", todo: "Your supervisor checks the stock.", who: "supervisor" };
    case "out_of_tolerance":
      return { why: "The weight is outside the allowed range.", todo: "Your supervisor and QA look at it. A problem report was opened.", who: "supervisor" };
    case "wrong_lot":
      return { why: "That lot is not the one for this ingredient.", todo: "Tell your supervisor now. Do not use more of that lot.", who: "supervisor" };
    case "duplicate_key_mismatch":
      return { why: "The phone sent it twice in a wrong way.", todo: "Your supervisor checks it.", who: "supervisor" };
    case "dependency_failed":
      return { why: "An earlier one was not saved, so this one waits.", todo: "Your supervisor checks both.", who: "supervisor" };
    case "auth_snapshot_expired":
      return { why: "It waited on the phone too long.", todo: "Your supervisor checks it and saves it if it is right.", who: "supervisor" };
    case "session_revoked":
      return { why: "You were signed out before it was sent.", todo: "Your supervisor checks it and saves it if it is right.", who: "supervisor" };
    case "count_closed":
      return { why: "The count was already finished.", todo: "Your supervisor decides if it needs a new count.", who: "supervisor" };
    default:
      return { why: "It could not be saved.", todo: "Your supervisor checks it.", who: "supervisor" };
  }
}

/** Short reason words for lists (supervisor list, the person's list). */
export const REASON_WORD: Record<SyncConflictReason, string> = {
  validation_failed: "Not right",
  permission_denied: "Not allowed",
  site_not_allowed: "Not your place",
  state_changed: "Changed meanwhile",
  stock_not_eligible: "Lot may not be used",
  insufficient_stock: "Not enough stock",
  out_of_tolerance: "Weight outside the range",
  wrong_lot: "Wrong lot",
  duplicate_key_mismatch: "Sent twice",
  dependency_failed: "An earlier one failed",
  auth_snapshot_expired: "Waited too long",
  session_revoked: "Signed out before sending",
  count_closed: "Count already finished",
  other: "Other",
};

/** Status words of the supervisor's record (`sync_conflicts.status`). */
export const CHECK_STATUS_WORD: Record<string, string> = {
  open: "Your supervisor is checking it",
  resolved_applied: "Saved by your supervisor",
  resolved_amended: "Saved with a change",
  resolved_discarded: "Not saved (supervisor)",
  escalated: "Sent to QA or a stock correction",
};

/** Why the phone cannot save this task for later (the refusal before queueing), in plain words. */
export const CANNOT_SAVE_FOR_LATER: Record<string, string> = {
  no_snapshot: "This phone has not been online with you signed in yet. Open the app once with Wi-Fi.",
  snapshot_expired: "This phone has been without internet too long. Connect to Wi-Fi to go on. What is saved stays.",
  session_expired: "You were signed out. Connect to Wi-Fi and sign in. What is saved stays.",
  site_not_allowed: "This place is not one of yours.",
  workflow_not_allowed: "This cannot be done without internet here. Write it on the paper batch record, or wait for Wi-Fi.",
  device_not_registered: "This phone is not set up for work without internet. Ask IT, or write it on the paper batch record.",
  device_blocked: "An administrator stopped this phone. Ask IT.",
  permission_missing: "You may not do this at this place.",
  not_offline_capable: "This needs internet.",
};

export function savedOnPhone(what: string): string {
  return `${what}: saved on this phone. It will be sent when Wi-Fi is back.`;
}

export function signOutWarning(n: number): { title: string; body: string } {
  return {
    title: `${things(n)} not sent yet`,
    body: `${n === 1 ? "It stays" : "They stay"} on this phone for you. ${n === 1 ? "It is" : "They are"} sent the next time you sign in on this phone with Wi-Fi. Nobody else can see or send ${n === 1 ? "it" : "them"}.`,
  };
}

/** "Saved on this phone 08:14" style freshness, given the formatted time. */
export function freshness(timeText: string | null, stale: boolean): string {
  if (!timeText) return "Not saved on this phone yet";
  return `Saved on this phone ${timeText}${stale ? " · may be old" : ""}`;
}
