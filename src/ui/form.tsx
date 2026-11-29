"use client";
import { useFormStatus } from "react-dom";
import { useActionState, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import type { ActionState } from "@/lib/errors";
import { browserOnline, isNoConnection, noInternetState } from "@/lib/offline/words";
import { Button, cx, type ButtonVariant } from "./core";
import { WhoCanHelp } from "./who-can-help";
import { NextApprover } from "./next-approver";

export function SubmitButton({ children, pendingText = "Saving…", onClick, ...rest }: ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  // A button's name/value (e.g. decision=approved) is copied into a hidden field before submitting: some
  // browsers (iPad Safari) leave the clicked button out of the form data once it disables itself.
  const carryValue = (e: MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    const b = e.currentTarget;
    if (!rest.name || b.form == null) return;
    let field = b.form.querySelector<HTMLInputElement>(`input[type="hidden"][data-submitter="${rest.name}"]`);
    if (!field) {
      field = document.createElement("input");
      field.type = "hidden";
      field.name = rest.name;
      field.dataset.submitter = rest.name;
      b.form.appendChild(field);
    }
    field.value = String(rest.value ?? "");
  };
  const { name: _name, ...button } = rest;
  return (
    <Button type="submit" disabled={pending || rest.disabled} onClick={carryValue} {...button}>
      {pending ? pendingText : children}
    </Button>
  );
}

/**
 * QA6 W-05: keep what the person typed after a server error.
 *
 * React 19 resets every form whose `action` is a function once the action's transition commits, by calling the
 * native `form.reset()` after the new DOM is in place. `reset()` fires a cancelable `reset` event first, so one
 * document listener cancels it when the committed form now shows an error: the server's message
 * (`FormMessage`, role="alert") or a field error (`data-field-error`). A successful save still resets the form
 * (React's default, so "add another" forms come back empty). A form that must always reset may opt out with
 * `data-keep-typed="off"`; a form that calls `reset()` itself clears its old message first.
 */
export const KEEP_TYPED_ERROR_SELECTOR = '[role="alert"], [data-form-error], [data-field-error]';

/** Whether a reset of this form must be cancelled (exported for the unit test; takes the DOM form). */
export function keepTypedOnReset(form: Pick<HTMLFormElement, "getAttribute" | "querySelector">): boolean {
  if (form.getAttribute("data-keep-typed") === "off") return false;
  return form.querySelector(KEEP_TYPED_ERROR_SELECTOR) != null;
}

let keepTypedInstalled = false;
function installKeepTyped() {
  if (keepTypedInstalled || typeof document === "undefined") return;
  keepTypedInstalled = true;
  document.addEventListener(
    "reset",
    (e) => {
      const form = e.target;
      if (typeof HTMLFormElement !== "undefined" && form instanceof HTMLFormElement && keepTypedOnReset(form)) e.preventDefault();
    },
    true,
  );
}
installKeepTyped();

/**
 * ADR-143 R19 (QA6 P-12): a field's error is shown once, at the field. The form's message is left out when it only
 * repeats an error already shown under a field of the same form. Pure (unit tested).
 */
export function formMessageShown(message: string | null | undefined, fieldErrorTexts: readonly string[]): boolean {
  if (!message) return false;
  const m = message.trim();
  return !fieldErrorTexts.some((t) => t.trim() === m);
}

export function FormMessage({ state }: { state: ActionState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [repeat, setRepeat] = useState(false);
  const message = state?.message;
  const failed = !!state && !state.ok;
  useLayoutEffect(() => {
    const form = ref.current?.closest("form");
    if (!failed || !form || !message) return setRepeat(false);
    const texts = [...form.querySelectorAll<HTMLElement>("[data-field-error]")].map((e) => e.textContent ?? "");
    setRepeat(!formMessageShown(message, texts));
  }, [message, failed, state]);
  if (!state?.message) return null;
  return (
    <div
      ref={ref}
      hidden={repeat || undefined}
      role={state.ok ? "status" : "alert"}
      data-form-error={state.ok ? undefined : ""}
      data-tone={state.ok ? "ok" : (state.tone ?? "bad")}
      className={cx(
        "rounded-[6px] border px-3 py-2",
        state.tone === "warn" && !state.ok ? "text-[15px]" : "text-[13px]",
        state.ok
          ? "border-[var(--ok-bd)] bg-[var(--ok-bg)] text-[var(--ok-fg)]"
          : state.tone === "warn"
            ? "border-[var(--warn-bd)] bg-[var(--warn-bg)] text-[var(--warn-fg)]"
            : "border-[var(--bad-bd)] bg-[var(--bad-bg)] text-[var(--bad-fg)]",
      )}
    >
      {state.message}
      {state.ok && state.next && <NextApprover next={state.next} />}
      {!state.ok && state.needs && <WhoCanHelp permission={state.needs.permission} siteId={state.needs.siteId} />}
    </div>
  );
}

export type FormAction<S extends ActionState = ActionState> = (prev: S, fd: FormData) => Promise<S>;

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/**
 * `useActionState` for an in-place server action (ADR-043, docs/ux-system.md "Rules: 5.8a").
 *
 * - Puts an `idempotencyKey` into the form data at submit: the same payload again (a retry or a
 *   double tap) reuses the key, any other payload gets a new one, and a success clears it. The
 *   form is not re-rendered to rotate the key.
 * - Does not refresh anything. The server action calls `refreshCurrentPage()`, so its response
 *   carries the re-rendered page and React commits the result and the fresh data together; the
 *   submit button stays pending until both are on screen.
 */
export function useInPlaceAction<S extends ActionState>(action: FormAction<S>, initial = null as Awaited<S>) {
  const last = useRef<{ payload: string; key: string } | null>(null);
  return useActionState<S, FormData>(async (prev, fd) => {
    fd.delete("idempotencyKey");
    const payload = JSON.stringify([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `${v.name}:${v.size}`]));
    if (!last.current || last.current.payload !== payload) last.current = { payload, key: newKey() };
    fd.set("idempotencyKey", last.current.key);
    let r: S;
    try {
      r = await action(prev, fd);
    } catch (e) {
      // ADR-134 item 3: no internet is a plain message, never an error page. The key is kept, so "try again" is the same save.
      if (isNoConnection(e, browserOnline())) return noInternetState() as S;
      throw e;
    }
    if (r?.ok) last.current = null;
    return r;
  }, initial);
}

/**
 * The shared in-place form: hidden fields, optional fields (a render function receives the server's
 * field errors), an optional confirm, one submit button with pending text, and the server's message.
 * The server re-checks every rule; this component only submits and shows the outcome.
 */
export function ActionForm<S extends ActionState = ActionState>({
  action,
  hidden = {},
  submit,
  pending = "Saving…",
  variant = "primary",
  size = "md",
  confirm,
  children,
  className = "flex flex-col gap-3",
  messageBelow = false,
  onDone,
}: {
  action: FormAction<S>;
  hidden?: Record<string, string | null | undefined>;
  submit: string;
  pending?: string;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  /** Asked on the page before submitting ("Yes, continue" / "Back"); going back sends nothing (ADR-083, no browser pop-ups). */
  confirm?: string;
  children?: ReactNode | ((fieldErrors: Record<string, string>) => ReactNode);
  /** Replaces the default layout classes. */
  className?: string;
  /** Show the server's message under the button instead of above it. */
  messageBelow?: boolean;
  /** Called once per successful save (ADR-132: a small form that closes itself after saving shows no second "Save"). */
  onDone?: (state: NonNullable<S>) => void;
}) {
  const [state, dispatch] = useInPlaceAction<S>(action);
  const doneFor = useRef<S | null>(null);
  useEffect(() => {
    if (state?.ok && onDone && doneFor.current !== state) {
      doneFor.current = state;
      onDone(state as NonNullable<S>);
    }
  }, [state, onDone]);
  const fe = state?.fieldErrors ?? {};
  const message = <FormMessage state={state} />;
  const formRef = useRef<HTMLFormElement>(null);
  // In-page confirmation: the first submit only asks; "Yes" submits for real (the browser still validates the fields first).
  const [asking, setAsking] = useState(false);
  const confirmed = useRef(false);
  return (
    <form
      ref={formRef}
      action={dispatch}
      className={className}
      onSubmit={(e) => {
        if (!confirm) return;
        if (confirmed.current) {
          confirmed.current = false;
          setAsking(false);
          return;
        }
        e.preventDefault();
        setAsking(true);
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      {typeof children === "function" ? children(fe) : children}
      {!messageBelow && message}
      {asking ? (
        <div role="alertdialog" aria-label="Please confirm" className="flex flex-col gap-3 rounded-[8px] border border-[var(--warn-bd)] bg-[var(--warn-bg)] p-3.5">
          <p className="text-[14px] font-medium text-fg">{confirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={variant === "danger" ? "danger" : "cta"}
              size={size}
              onClick={() => {
                confirmed.current = true;
                formRef.current?.requestSubmit();
              }}
            >
              Yes, continue
            </Button>
            <Button type="button" variant="secondary" size={size} onClick={() => setAsking(false)}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <SubmitButton variant={variant} size={size} pendingText={pending}>
            {submit}
          </SubmitButton>
        </div>
      )}
      {messageBelow && message}
    </form>
  );
}

/**
 * QA6 P-04 (ADR-141, ADR-083): the on-page "Yes, continue / Back" question for a plain <form> that used a browser
 * pop-up (window.confirm). A blocked pop-up (installed app, some phone browsers) made the button do nothing.
 *   const ask = useOnPageConfirm();
 *   <form ref={ask.ref} onSubmit={ask.onSubmit("Stop this lot?")}> … {ask.prompt} <SubmitButton …/> </form>
 * The first submit only asks (the browser still checks the fields first); "Yes, continue" submits for real; "Back"
 * sends nothing. `null` as the question submits at once.
 */
export function useOnPageConfirm(opts: { danger?: boolean } = {}) {
  const ref = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const [asking, setAsking] = useState<string | null>(null);
  const onSubmit = (question: string | null) => (e: { preventDefault: () => void }) => {
    if (!question) return;
    if (confirmed.current) {
      confirmed.current = false;
      setAsking(null);
      return;
    }
    e.preventDefault();
    setAsking(question);
  };
  const prompt = asking ? (
    <div role="alertdialog" aria-label="Please confirm" className="flex flex-col gap-3 rounded-[8px] border border-[var(--warn-bd)] bg-[var(--warn-bg)] p-3.5">
      <p className="text-[14px] font-medium text-fg">{asking}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={opts.danger ? "danger" : "cta"}
          onClick={() => {
            confirmed.current = true;
            ref.current?.requestSubmit();
          }}
        >
          Yes, continue
        </Button>
        <Button type="button" variant="secondary" onClick={() => setAsking(null)}>
          Back
        </Button>
      </div>
    </div>
  ) : null;
  return { ref, onSubmit, prompt, asking: asking !== null };
}
