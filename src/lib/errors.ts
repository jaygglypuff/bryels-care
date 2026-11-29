import type { NextActors } from "./next-actors-words";
import { reportErrorInBackground } from "@/lib/log/error-reporter";

/** Typed domain errors mapped to HTTP codes and form messages (architecture §5). */
export type ErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "state"
  | "separation_of_duties"
  | "insufficient_stock"
  | "blocked_lot"
  | "out_of_tolerance"
  | "setup_required"
  | "reauth_required"
  | "too_large"
  | "read_only"
  | "rate_limited";

export class DomainError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const HTTP_STATUS: Record<ErrorCode, number> = {
  validation: 422,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  state: 409,
  separation_of_duties: 409,
  insufficient_stock: 409,
  blocked_lot: 409,
  out_of_tolerance: 422,
  setup_required: 503,
  reauth_required: 401,
  too_large: 413,
  read_only: 503,
  rate_limited: 429,
};

/**
 * `needs`: the permission a refused step needs, so the form can name who can do it (ADR-073 "who can do this").
 * `next`: after a hand-off, who does the next step by name and role (`nextActors`, docs/NEXT_APPROVER.md).
 */
/** `tone: "warn"` (round 5): a refusal that is not an error ("90 °C is above the 75 °C limit…"), shown in amber. */
export type ActionState = { ok: boolean; message?: string; tone?: "warn"; fieldErrors?: Record<string, string>; needs?: { permission: string; siteId: string | null }; next?: NextActors | null } | null;

/**
 * The words a person reads: a leading machine tag such as "SEPARATION_OF_DUTIES: " (kept in the thrown
 * message for logs and API clients) is dropped, and the sentence starts with a capital (plain words, ADR-088).
 */
export function userMessage(message: string): string {
  const m = message.replace(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+:\s*/, "");
  return m ? m[0].toUpperCase() + m.slice(1) : message;
}

/** Converts thrown errors into a form-friendly state for server actions. */
export function toActionState(e: unknown): ActionState {
  if (e instanceof DomainError) {
    // Validation errors may carry a field map (details.fieldErrors), every issue (details.issues)
    // or name one field (details.field).
    const fieldErrors: Record<string, string> = {};
    const fe = e.details?.fieldErrors;
    if (fe && typeof fe === "object") Object.assign(fieldErrors, fe as Record<string, string>);
    const issues = Array.isArray(e.details?.issues) ? (e.details.issues as { path: string; message: string }[]) : [];
    for (const i of issues) fieldErrors[i.path || "form"] ??= i.message;
    // QA round 6 S-04 (ADR-140): the field line drops the machine tag too ("OVER_APPLICATION: …").
    if (typeof e.details?.field === "string") fieldErrors[e.details.field] ??= userMessage(e.message);
    const needs =
      (e.code === "forbidden" || e.code === "separation_of_duties") && typeof e.details?.permission === "string"
        ? { permission: e.details.permission, siteId: typeof e.details.siteId === "string" ? e.details.siteId : null }
        : null;
    return { ok: false, message: issues.length > 1 ? "Check the highlighted fields." : userMessage(e.message), ...(Object.keys(fieldErrors).length ? { fieldErrors } : {}), ...(needs ? { needs } : {}) };
  }
  if (e && typeof e === "object" && "issues" in e) {
    const issues = (e as { issues: { path: (string | number)[]; message: string }[] }).issues;
    const fieldErrors: Record<string, string> = {};
    for (const i of issues) fieldErrors[String(i.path[0] ?? "form")] = i.message;
    return { ok: false, message: "Check the highlighted fields.", fieldErrors };
  }
  reportErrorInBackground(e, { routeType: "action" });
  return { ok: false, message: "Something went wrong. The change was not saved." };
}
