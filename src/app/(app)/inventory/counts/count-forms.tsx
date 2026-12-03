"use client";
import { DateInput } from "@/ui/date-input";
import { useEffect, useState } from "react";
import type { ActionState } from "@/lib/errors";
import { OfflineRefused, syncAgent } from "@/lib/offline/agent";
import type { OutboxEntry } from "@/lib/offline/store";
import { NO_INTERNET_SAVE, browserOnline, isNoConnection, savedOnPhone } from "@/lib/offline/words";
import { OutboxChip, useSync } from "@/ui/sync-status";
import { fmtFriendly } from "@/lib/units";
import { Button, Field, Input, Select, Textarea } from "@/ui/core";
import { FormMessage } from "@/ui/form";
import { QtyUnitInput } from "@/ui/qty-unit-input";
import { MoreDetails } from "@/ui/guide";
import { ScanOrPick } from "@/ui/scan-or-pick";
import { useActionForm } from "../_kit/forms";
import { approveCountAction, planCountAction, recordCountAction, recountAction, rejectLinesAction } from "./actions";
import { useRenewableClientKey } from "@/ui/use-client-key";

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export function PlanCountForm({ locations, counters, kinds }: { locations: { id: string; code: string; name: string; kind: string }[]; counters: { id: string; name: string }[]; kinds: readonly string[] }) {
  const { state, pending, onSubmit } = useActionForm(planCountAction);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[14px] font-medium">Which shelves? (nobody can move stock on them until the count is finished)</legend>
        {fe.locationIds && <p className="mb-1 text-[12px] text-[var(--bad-fg)]">{fe.locationIds}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {locations.map((l) => (
            <label key={l.id} className="flex min-h-[44px] items-center gap-2 rounded-[6px] border border-line px-2 text-[14px]">
              <input type="checkbox" name="locationIds" value={l.id} className="size-5 shrink-0 accent-[var(--primary)]" />
              <span className="min-w-0 break-words"><span className="font-medium">{l.name}</span> <span className="font-mono text-[12px] text-muted">{l.code}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[13px] font-medium">Who counts (they cannot approve this count)</legend>
        {counters.length === 0 ? (
          <p className="text-[13px] text-muted">No users at this site may enter counts. Anyone with count rights can count when no counter is chosen.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {counters.map((c) => (
              <label key={c.id} className="flex min-h-[44px] items-center gap-2 rounded-[6px] border border-line px-2 text-[14px]">
                <input type="checkbox" name="counterUserIds" value={c.id} className="size-5 accent-[var(--primary)]" /> {c.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <MoreDetails>
        <Field label="A few shelves or everything?" htmlFor="countKind">
          <Select id="countKind" name="countKind" defaultValue="cycle">
            {kinds.map((k) => (
              <option key={k} value={k}>{k === "cycle" ? "A few shelves" : k === "full" ? "Everything" : k}</option>
            ))}
          </Select>
        </Field>
        <Field label="Day of the count" htmlFor="scheduledFor" error={fe.scheduledFor} hint="Empty: today.">
          <DateInput id="scheduledFor" name="scheduledFor" />
        </Field>
        <label className="flex min-h-[44px] items-center gap-2 text-[14px]">
          <input type="checkbox" name="isBlind" defaultChecked className="size-5 accent-[var(--primary)]" /> Counters do not see how much should be there (better counts)
        </label>
        <Field label="Notes" htmlFor="notes">
          <Textarea id="notes" name="notes" maxLength={500} />
        </Field>
      </MoreDetails>
      <FormMessage state={state} />
      <Button type="submit" variant="cta" size="lg" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Planning…" : "Plan the count"}
      </Button>
    </form>
  );
}

export type ShelfLine ={ lotNumber: string | null; itemName: string | null; baseUom: string | null; counted: boolean; mine: string | null; unlabelled: boolean; description: string | null };

/**
 * Count one shelf (usability test 2026-10-30): "Shelf B-01: scan each sack and type how much". The lots
 * expected on the shelf are listed (without amounts when counting without seeing the expected amount);
 * the amount box has a unit picker (kg/g, L/mL, pcs) and the server converts to the lot's base unit.
 * Every option is at least 44 px tall.
 *
 * ADR-146 (audit O-06): with no internet the amount is saved on this phone (the offline command
 * `inventory.stock_count.record`, same label and unit as typed) and sent when Wi-Fi is back; the server
 * checks it again exactly like this form. What waits for this shelf is listed under the form.
 */
export function ShelfCountForm({ countId, siteId, userId, location, lines }: { countId: string; siteId: string; userId: string; location: { id: string; code: string }; lines: ShelfLine[] }) {
  const [key, renewKey] = useRenewableClientKey();
  const s = useSync(userId);
  const [waiting, setWaiting] = useState<OutboxEntry[]>([]);
  const recordKey = `count:${countId}:${location.id}`;
  useEffect(() => {
    if (s.ready) void syncAgent().waiting(recordKey).then(setWaiting);
  }, [s.ready, s.stats, recordKey]);
  const saveForLater = async (fd: FormData): Promise<ActionState> => {
    const lotCode = String(fd.get("lotCode") ?? "").trim();
    const unlabelled = String(fd.get("unlabelled") ?? "").trim();
    const qtyText = String(fd.get("qty") ?? "").trim();
    const uom = String(fd.get("qtyUom") ?? "").trim();
    const via = String(fd.get("lotVia") ?? "").trim();
    if (!/^\d{1,12}(\.\d{1,6})?$/.test(qtyText)) return { ok: false, message: "Type how much there is (a number).", fieldErrors: { qty: "Type a number." } };
    if (!lotCode && unlabelled.length < 3) return { ok: false, message: "Scan the lot label, or describe the item with no label.", fieldErrors: { lotCode: "Scan or type the lot." } };
    try {
      await syncAgent().enqueue({
        type: "inventory.stock_count.record",
        siteId,
        payload: { countId, locationId: location.id, lotId: null, lotRef: lotCode || null, qtyUom: uom && uom !== "*" ? uom : null, unlabelledDescription: lotCode ? null : unlabelled, qty: qtyText, note: null, lotVia: lotCode && (via === "scan" || via === "typed" || via === "tap") ? via : null },
        summary: `Count ${location.code} · ${lotCode ? lotCode.replace(/^BC:LOT:/i, "") : `no label: ${unlabelled}`} · ${qtyText}${uom && uom !== "*" ? ` ${uom}` : ""}`,
        idempotencyKey: String(fd.get("idempotencyKey") ?? "") || null,
      });
      return { ok: true, message: savedOnPhone(`Count of ${location.code}`) };
    } catch (e) {
      if (e instanceof OfflineRefused) return { ok: false, tone: "warn", message: `Not saved. ${e.message} What you typed is still here.` };
      return { ok: false, tone: "warn", message: NO_INTERNET_SAVE };
    }
  };
  const { state, pending, onSubmit } = useActionForm(async (prev, fd) => {
    if (!browserOnline()) return saveForLater(fd);
    try {
      return await recordCountAction(countId, prev, fd);
    } catch (e) {
      if (isNoConnection(e, browserOnline())) return saveForLater(fd);
      throw e;
    }
  });
  const [mode, setMode] = useState<"lot" | "unlabelled">("lot");
  const [lotCode, setLotCode] = useState("");
  const [qty, setQty] = useState("");
  useEffect(() => {
    if (state?.ok) {
      renewKey();
      setLotCode("");
      setQty("");
    }
  }, [state]);
  const fe = state?.fieldErrors ?? {};
  const typed = lotCode.trim().toUpperCase().replace(/^BC:LOT:/, "");
  const known = lines.find((l) => l.lotNumber && l.lotNumber === typed);
  // The lots expected on this shelf, as buttons by name (never type a lot number; ADR-088).
  const expected = lines.filter((l, i) => l.lotNumber && lines.findIndex((x) => x.lotNumber === l.lotNumber) === i);
  const baseUom = mode === "lot" && known?.baseUom ? known.baseUom : "*";
  const id = (f: string) => `${f}-${location.code}`;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid={`shelf-form-${location.code}`}>
      {key && <input type="hidden" name="idempotencyKey" value={key} />}
      <input type="hidden" name="locationId" value={location.id} />
      {lines.some((l) => l.unlabelled) && (
        <ul className="divide-y divide-line rounded-[8px] border border-line text-[14px]" aria-label={`Found without a label on ${location.code}`}>
          {lines.filter((l) => l.unlabelled).map((l, i) => (
            <li key={`${l.lotNumber ?? "x"}-${i}`} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                {l.unlabelled ? (
                  <span className="font-medium">No label: {l.description}</span>
                ) : (
                  <>
                    <span className="font-medium">{l.itemName}</span> <span className="font-mono text-[12px] text-muted">{l.lotNumber}</span>
                  </>
                )}
              </span>
              <span className={l.counted ? "font-medium text-[var(--ok-fg)]" : "text-muted"}>{l.mine ? `You counted ${l.mine}` : l.counted ? "Counted" : "Not counted yet"}</span>
            </li>
          ))}
        </ul>
      )}
      <div role="radiogroup" aria-label="Does it have a label?" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[8px] border border-line px-3 text-[14px] has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
          <input type="radio" name={id("mode")} checked={mode === "lot"} onChange={() => setMode("lot")} className="size-5 accent-[var(--primary)]" /> It has a label
        </label>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[8px] border border-line px-3 text-[14px] has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
          <input type="radio" name={id("mode")} checked={mode === "unlabelled"} onChange={() => setMode("unlabelled")} className="size-5 accent-[var(--primary)]" /> No label (I found it here)
        </label>
      </div>
      {mode === "lot" ? (
        <ScanOrPick
          kind="lot"
          name="lotCode"
          viaName="lotVia"
          submit="code"
          id={id("lot")}
          label="What are you counting?"
          candidates={expected.map((l) => ({ value: l.lotNumber!, title: l.itemName ?? l.lotNumber!, detail: `lot ${l.lotNumber}${l.mine ? ` · you counted ${l.mine}` : l.counted ? " · counted" : ""}`, code: l.lotNumber!, codes: [l.lotNumber!] }))}
          candidatesLabel={`What should be on ${location.code}`}
          value={lotCode}
          onChange={(v) => setLotCode(v ?? "")}
          error={fe.lotCode}
        />
      ) : (
        <Field label="What is it? (QA will find out)" htmlFor={id("unlabelled")}>
          <Input id={id("unlabelled")} name="unlabelled" maxLength={300} placeholder="e.g. white 5 kg pail, no label, behind the rack" className="min-h-[52px]" />
        </Field>
      )}
      <Field label={known?.itemName ? `How much ${known.itemName} is there?` : "How much is there?"} htmlFor={id("qty")} error={fe.qty}>
        <QtyUnitInput id={id("qty")} name="qty" unitName="qtyUom" baseUom={baseUom} qty={qty} onQtyChange={setQty} required big />
      </Field>
      <FormMessage state={state} />
      <Button type="submit" variant="cta" size="lg" disabled={pending}>
        {pending ? "Saving…" : `Save this amount for ${location.code}`}
      </Button>
      {waiting.length > 0 && (
        <ul className="divide-y divide-line rounded-[8px] border border-[var(--warn-bd)] bg-[var(--warn-bg)] text-[14px]" aria-label={`Saved on this phone for ${location.code}`} data-testid={`shelf-waiting-${location.code}`}>
          {waiting.map((e) => (
            <li key={e.id} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 break-words">{e.summary}</span>
              <OutboxChip entry={e} />
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function RecountForm({ countId, lineId, label, baseUom }: { countId: string; lineId: string; label: string; baseUom: string | null }) {
  const [key] = useRenewableClientKey();
  const { state, pending, onSubmit } = useActionForm(recountAction.bind(null, countId, lineId));
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      {key && <input type="hidden" name="idempotencyKey" value={key} />}
      <Field label={`Count again: ${label}`} htmlFor={`rc-${lineId}`} error={state?.fieldErrors?.qty}>
        <QtyUnitInput id={`rc-${lineId}`} name="qty" unitName="qtyUom" baseUom={baseUom ?? "*"} required />
      </Field>
      <div>
        <Button type="submit" variant="secondary" size="lg" disabled={pending || state?.ok}>
          {pending ? "Saving…" : "Save the new count"}
        </Button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/** "-1500" g → "−1.5 kg"; differences get a sign. */
function amt(v: string, uom: string, signed = false) {
  if (!/^-?\d/.test(v)) return v;
  const neg = v.startsWith("-");
  const t = uom ? fmtFriendly(neg ? v.slice(1) : v, uom) : v.replace(/^-/, "");
  return `${neg ? "−" : signed && Number(v) !== 0 ? "+" : ""}${t}`;
}

type ReviewLine = { id: string; label: string; expected: string; first: string; recount: string | null; final: string; variance: string; pct: string | null; reasonCode: string | null; auto: boolean; uom: string };

/** Differences review (ux §9.6): expected, counted, counted again, difference, reason per line; approve or send back. */
export function ApproveForm({ countId, lines, reasons, step }: { countId: string; lines: ReviewLine[]; reasons: readonly { code: string; label: string }[]; step: 1 | 2 }) {
  const { state, pending, onSubmit, confirmBox } = useActionForm(approveCountAction.bind(null, countId), step === 2 ? "Give the second OK for these differences?" : undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {/* One card per line (phone 390 px: no table to scroll sideways; ADR-088). */}
      <ul className="flex flex-col gap-2" aria-label="Differences to check">
        {lines.map((l) => (
          <li key={l.id} className="rounded-[8px] border border-line p-3" data-testid="count-review-line">
            <p className="text-[15px] font-semibold">{l.label}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] tabular sm:grid-cols-4">
              <div><dt className="text-muted">Should be</dt><dd>{amt(l.expected, l.uom)}</dd></div>
              <div><dt className="text-muted">Counted</dt><dd>{amt(l.first, l.uom)}</dd></div>
              <div><dt className="text-muted">Counted again</dt><dd>{l.recount ? amt(l.recount, l.uom) : "—"}</dd></div>
              <div>
                <dt className="text-muted">Difference</dt>
                <dd className="font-semibold">
                  {amt(l.variance, l.uom, true)}
                  {l.pct ? ` (${Number(l.pct).toFixed(1)} %)` : ""}
                </dd>
              </div>
            </dl>
            <div className="mt-2 text-[13px]">
              {l.auto ? (
                <span className="text-muted">Small difference: OK by the rule.</span>
              ) : step === 1 ? (
                <>
                  <label htmlFor={`reason_${l.id}`} className="mb-1 block font-medium">Why is it different?</label>
                  <Select id={`reason_${l.id}`} name={`reason_${l.id}`} defaultValue={l.reasonCode ?? ""} aria-label={`Reason for ${l.label}`} className="w-full sm:max-w-[320px]">
                    <option value="">Choose…</option>
                    {reasons.map((r) => (
                      <option key={r.code} value={r.code}>{r.label}</option>
                    ))}
                  </Select>
                  {fe[`reason_${l.id}`] && <p className="text-[12px] text-[var(--bad-fg)]">{fe[`reason_${l.id}`]}</p>}
                </>
              ) : (
                <span>Why: {reasons.find((r) => r.code === l.reasonCode)?.label ?? (l.reasonCode ?? "—").replace(/_/g, " ")}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Field label="Note (optional)" htmlFor="note">
        <Input id="note" name="note" maxLength={500} />
      </Field>
      <FormMessage state={state} />
      {confirmBox ?? (
        <Button type="submit" variant="cta" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Approving…" : step === 2 ? "Give second OK" : "Approve the differences"}
        </Button>
      )}
    </form>
  );
}

export function RejectLinesForm({ countId, lines }: { countId: string; lines: { id: string; label: string }[] }) {
  const { state, pending, onSubmit } = useActionForm(rejectLinesAction.bind(null, countId));
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Ask to count some lines again
      </Button>
    );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-[8px] border border-line p-3">
      <div className="flex flex-col gap-1">
        {lines.map((l) => (
          <label key={l.id} className="flex min-h-[44px] items-center gap-2 text-[14px]">
            <input type="checkbox" name="lineIds" value={l.id} className="size-5 accent-[var(--primary)]" /> {l.label}
          </label>
        ))}
      </div>
      <Field label="Why count again?" htmlFor="rj-reason" error={state?.fieldErrors?.reason}>
        <Input id="rj-reason" name="reason" required minLength={3} maxLength={300} />
      </Field>
      <FormMessage state={state} />
      <div className="flex gap-2">
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Sending…" : "Send back"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Back</Button>
      </div>
    </form>
  );
}
