"use client";
import { useId, useState, useSyncExternalStore } from "react";
import type { ActionState } from "@/lib/errors";
import { Button, Field, Input } from "@/ui/core";
import { ActionForm, FormMessage, SubmitButton, useInPlaceAction } from "@/ui/form";
import { decideApprovalAction } from "./actions";
import { useClientKey } from "@/ui/use-client-key";


/**
 * Approve and Reject / Send back on one row of "To approve" (ADR-075). Approve is two taps inside the
 * page (no browser popup): the first shows "Approve ₱350.00 expense claim from Tess?" with
 * [Yes, approve] and [Cancel]. The server re-checks permission, site, step and same-person rules.
 * From 1280 px the same item also shows in the side panel (the row copy is hidden by CSS), so every id here
 * comes from `useId()`: the two copies never share a field id, and each control names the item it decides.
 */
/**
 * QA round 6 S-31 (ADR-140): the result of a decision is announced here, at the top of the list, and not inside the
 * decided item's own controls. The decided item leaves the list in the same refresh, so a message kept in its form
 * either vanished (phone rows) or stayed under the NEXT item in the side panel next to an open "Yes, approve" for it.
 * One small store per browser tab; the server renders an empty live region.
 */
type Decided = { message: string; at: number };
let decided: Decided | null = null;
const listeners = new Set<() => void>();
export function announceDecision(message: string) {
  decided = { message, at: Date.now() };
  for (const l of listeners) l();
}
export const lastDecision = () => decided;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function DecisionNotice() {
  const d = useSyncExternalStore(subscribe, lastDecision, () => null);
  return (
    <div role="status" aria-live="polite" data-testid="approval-decided">
      {d && <p className="rounded-[8px] border border-[var(--ok-bd)] bg-[var(--ok-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--ok-fg)]">{d.message}</p>}
    </div>
  );
}

const DONE_WORD: Record<string, string> = { Reject: "Rejected", "Send back": "Sent back", "Say no": "Said no" };

/** Wraps the decide action: on success the result names the decided item and is announced (S-31). */
function announcing(what: string, rejectLabel: string) {
  return async (prev: ActionState, fd: FormData): Promise<ActionState> => {
    const r = await decideApprovalAction(prev, fd);
    if (r?.ok) {
      const approve = fd.get("decision") === "approve";
      const said = approve ? (r.message && r.message !== "Approved." ? r.message : `Approved: ${what}.`) : `${DONE_WORD[rejectLabel] ?? rejectLabel}: ${what}.`;
      announceDecision(`${said} It has left the list.`);
    }
    return r;
  };
}

export function InlineDecision({ kind, entityId, what, rejectLabel, primary = true }: { kind: string; entityId: string; what: string; rejectLabel: string; /** Round 4: only the first row's Approve is green (one next step). */ primary?: boolean }) {
  const [asking, setAsking] = useState(false);
  const decide = announcing(what, rejectLabel);
  const [state, dispatch] = useInPlaceAction(decide);
  // One key per row: a double tap or a retry of "Yes, approve" returns the first result (production orders).
  const idempotencyKey = useClientKey(); // after hydration (ADR-125, ADR-132 §10)
  const uid = useId();
  const noteId = `note-${entityId}-${uid}`;
  return (
    <div className="flex w-full flex-col gap-2 md:w-72">
      {!asking ? (
        <Button type="button" variant={primary ? "primary" : "secondary"} className="w-full" onClick={() => setAsking(true)} data-testid="approve-button" aria-label={`Approve ${what}`}>
          Approve
        </Button>
      ) : (
        <form action={dispatch} className="flex flex-col gap-2 rounded-[8px] border border-line bg-surface-2 p-3">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="entityId" value={entityId} />
          <input type="hidden" name="decision" value="approve" />
          {idempotencyKey && <input type="hidden" name="idempotencyKey" value={idempotencyKey} />}
          <p className="text-[14px] font-medium" role="status">
            Approve {what}?
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <SubmitButton variant="primary" className="w-full sm:flex-1" pendingText="Approving…" autoFocus>
              Yes, approve
            </SubmitButton>
            <Button type="button" variant="secondary" className="w-full sm:flex-1" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <FormMessage state={state} />
      {rejectLabel && (
        <details className="w-full">
          <summary className="min-h-[44px] cursor-pointer text-[14px] leading-[44px] text-primary-text">{rejectLabel}…</summary>
          <ActionForm action={decide} hidden={{ kind, entityId, decision: "reject" }} submit={rejectLabel} pending="Saving…" variant="danger" className="mt-2 flex flex-col gap-2" messageBelow>
            {(fe) => (
              <Field label="Why?" htmlFor={noteId} error={fe.note}>
                <Input id={noteId} name="note" required minLength={3} maxLength={500} placeholder="Tell the person what to change" />
              </Field>
            )}
          </ActionForm>
        </details>
      )}
    </div>
  );
}
