"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea } from "@/ui/core";
import { DateInput } from "@/ui/date-input";
import { ActionForm } from "@/ui/form";
import {
  createProductRequestAction,
  linkRequestProductAction,
  linkRequestRecipeAction,
  makeRequestProductAction,
  moveProductRequestAction,
  productRequestAddCheckAction,
  productRequestCheckAction,
  productRequestMessageAction,
} from "./actions";

const KINDS = [
  ["soap", "Soap"],
  ["lotion", "Lotion"],
  ["cream", "Cream"],
  ["other", "Something else"],
] as const;
const CHANNELS = [
  ["phone", "By phone"],
  ["email", "By email"],
  ["visit", "In person"],
  ["message", "By chat message"],
  ["other", "Another way"],
] as const;

/** Sales writes down a request a customer made by phone, email or in person (ADR-145). */
export function NewRequestForm({ customers, today, preselect }: { customers: { id: string; name: string; code: string }[]; today: string; preselect: string | null }) {
  const [kind, setKind] = useState("");
  return (
    <ActionForm action={createProductRequestAction} submit="Save the request" pending="Saving…" variant="cta" size="lg" className="flex flex-col gap-4">
      {(fe) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Which customer?" htmlFor="customerId" error={fe.customerId}>
              <Select id="customerId" name="customerId" required defaultValue={preselect ?? ""}>
                <option value="" disabled>
                  Choose…
                </option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="How did they ask?" htmlFor="channel" error={fe.channel}>
              <Select id="channel" name="channel" required defaultValue="">
                <option value="" disabled>
                  Choose…
                </option>
                {CHANNELS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Who asked? (you may leave it empty)" htmlFor="contactName" error={fe.contactName}>
            <Input id="contactName" name="contactName" maxLength={120} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="What is it?" htmlFor="productKind" error={fe.productKind}>
              <Select id="productKind" name="productKind" required value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {KINDS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            {kind === "other" && (
              <Field label="What kind of product?" htmlFor="kindOther" error={fe.kindOther}>
                <Input id="kindOther" name="kindOther" maxLength={60} required />
              </Field>
            )}
          </div>
          <Field label="Short name" htmlFor="title" error={fe.title} hint="For example: Lavender bath bar.">
            <Input id="title" name="title" maxLength={120} required />
          </Field>
          <Field label="What they told you" htmlFor="description" error={fe.description}>
            <Textarea id="description" name="description" rows={4} maxLength={2000} required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Size and packaging" htmlFor="sizePackaging" error={fe.sizePackaging}>
              <Input id="sizePackaging" name="sizePackaging" maxLength={200} />
            </Field>
            <Field label="Scent, colour, other wishes" htmlFor="wishes" error={fe.wishes}>
              <Input id="wishes" name="wishes" maxLength={500} />
            </Field>
            <Field label="How many pieces?" htmlFor="qtyPieces" error={fe.qtyPieces}>
              <Input id="qtyPieces" name="qtyPieces" inputMode="numeric" maxLength={10} required />
            </Field>
            <Field label="Wanted by (may be empty)" htmlFor="wantedBy" error={fe.wantedBy}>
              <DateInput id="wantedBy" name="wantedBy" min={today} />
            </Field>
          </div>
          <Field label="Price per piece they hope for (may be empty)" htmlFor="targetUnitPrice" error={fe.targetUnitPrice}>
            <Input id="targetUnitPrice" name="targetUnitPrice" inputMode="decimal" maxLength={14} />
          </Field>
        </>
      )}
    </ActionForm>
  );
}

/** Words of each move button (the page shows only the moves this person may make). */
export const MOVE_BUTTON: Record<string, string> = {
  being_looked_at: "I'll look at it",
  price_offer_sent: "Send the price offer",
  sample_being_made: "Customer said yes: make a sample",
  sample_sent: "The sample is sent",
  sample_ok: "Customer says the sample is OK",
  product_made_ready: "Product made ready",
  done: "Mark done",
  declined: "Decline",
  withdrawn: "Customer takes it back",
};

/** One move. Some need words (why, what to change) and the offer needs its numbers; the service checks them again. */
export function MoveForm({ requestId, to, from, primary = false }: { requestId: string; to: string; from: string; primary?: boolean }) {
  const label = from === "sample_sent" && to === "sample_being_made" ? "Customer says not OK: make it again" : from === "price_offer_sent" && to === "being_looked_at" ? "Change the offer" : (MOVE_BUTTON[to] ?? "Save");
  const reason =
    to === "declined"
      ? { label: "Why can we not make it? (the customer reads this)", required: true }
      : to === "withdrawn"
        ? { label: "Why does the customer take it back?", required: true }
        : from === "sample_sent" && to === "sample_being_made"
          ? { label: "What does the customer want changed?", required: true }
          : from === "price_offer_sent" && to === "being_looked_at"
            ? { label: "What changes in the offer?", required: true }
            : to === "sample_sent"
              ? { label: "How was it sent? (may be empty)", required: false }
              : to === "sample_ok" || to === "sample_being_made"
                ? { label: "How did the customer say it? (may be empty)", required: false }
                : null;
  const confirm = to === "declined" ? "Decline this request? The customer reads the reason. This cannot be undone." : to === "withdrawn" ? "Mark that the customer takes this request back? This cannot be undone." : undefined;
  return (
    <ActionForm action={moveProductRequestAction} hidden={{ requestId, to }} submit={label} pending="Saving…" variant={to === "declined" || to === "withdrawn" ? "danger" : primary ? "cta" : "secondary"} confirm={confirm}>
      {(fe) => (
        <>
          {to === "price_offer_sent" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Price per piece (₱)" htmlFor={`o-price-${requestId}`} error={fe["offer.unitPrice"]}>
                <Input id={`o-price-${requestId}`} name="offer.unitPrice" inputMode="decimal" required />
              </Field>
              <Field label="Smallest order (pieces)" htmlFor={`o-moq-${requestId}`} error={fe["offer.moq"]}>
                <Input id={`o-moq-${requestId}`} name="offer.moq" inputMode="numeric" required />
              </Field>
              <Field label="Days to make" htmlFor={`o-days-${requestId}`} error={fe["offer.leadTimeDays"]}>
                <Input id={`o-days-${requestId}`} name="offer.leadTimeDays" inputMode="numeric" required />
              </Field>
              <div className="sm:col-span-3">
                <Field label="Note for the customer (may be empty)" htmlFor={`o-note-${requestId}`} error={fe["offer.note"]}>
                  <Input id={`o-note-${requestId}`} name="offer.note" maxLength={500} />
                </Field>
              </div>
            </div>
          )}
          {reason && (
            <Field label={reason.label} htmlFor={`reason-${to}-${requestId}`} error={fe.reason}>
              <Input id={`reason-${to}-${requestId}`} name="reason" maxLength={500} required={reason.required} />
            </Field>
          )}
        </>
      )}
    </ActionForm>
  );
}

/** A message to the customer (portal and email) or a note only staff see. */
export function StaffMessageForm({ requestId, canMessageCustomer }: { requestId: string; canMessageCustomer: boolean }) {
  return (
    <ActionForm action={productRequestMessageAction} hidden={{ requestId }} submit="Save" pending="Saving…" variant="secondary">
      {(fe) => (
        <>
          <Field label="Write" htmlFor={`m-${requestId}`} error={fe.body}>
            <Textarea id={`m-${requestId}`} name="body" rows={3} maxLength={2000} required />
          </Field>
          {canMessageCustomer ? (
            <Field label="Who reads it?" htmlFor={`to-${requestId}`}>
              <Select id={`to-${requestId}`} name="toCustomer" defaultValue="no">
                <option value="no">Only Bryel&apos;s Care staff (a note)</option>
                <option value="yes">The customer too (portal and email)</option>
              </Select>
            </Field>
          ) : (
            <p className="text-[12.5px] text-fg-2">Only Bryel&apos;s Care staff read your note. Sales writes to the customer.</p>
          )}
        </>
      )}
    </ActionForm>
  );
}

/** QA marks one checklist item. */
export function CheckForm({ requestId, checkId, status }: { requestId: string; checkId: string; status: string }) {
  const [choice, setChoice] = useState(status === "open" ? "done" : "open");
  return (
    <ActionForm action={productRequestCheckAction} hidden={{ requestId, checkId }} submit="Save" pending="Saving…" variant="secondary" className="flex flex-col gap-2 sm:flex-row sm:items-end">
      {(fe) => (
        <>
          <Field label="Mark it" htmlFor={`c-${checkId}`}>
            <Select id={`c-${checkId}`} name="status" value={choice} onChange={(e) => setChoice(e.target.value)}>
              {status !== "done" && <option value="done">Done</option>}
              {status !== "not_needed" && <option value="not_needed">Not needed</option>}
              {status !== "open" && <option value="open">Open again</option>}
            </Select>
          </Field>
          {choice !== "open" && (
            <Field label={choice === "not_needed" ? "Why not needed?" : "Note (may be empty)"} htmlFor={`cn-${checkId}`} error={fe.note}>
              <Input id={`cn-${checkId}`} name="note" maxLength={500} required={choice === "not_needed"} />
            </Field>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function AddCheckForm({ requestId }: { requestId: string }) {
  return (
    <ActionForm action={productRequestAddCheckAction} hidden={{ requestId }} submit="Add the check" pending="Adding…" variant="secondary">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Another check for this request" htmlFor={`ac-${requestId}`} error={fe.label}>
            <Input id={`ac-${requestId}`} name="label" maxLength={120} required />
          </Field>
          <Field label="Must be done first?" htmlFor={`acr-${requestId}`}>
            <Select id={`acr-${requestId}`} name="required" defaultValue="yes">
              <option value="yes">Yes, required</option>
              <option value="no">No, good to have</option>
            </Select>
          </Field>
        </div>
      )}
    </ActionForm>
  );
}

/** "Make the product": a draft in the product list (code given by the system), through the product service. */
export function MakeProductForm({ requestId, families, defaults }: { requestId: string; families: { value: string; label: string }[]; defaults: { name: string; family: string } }) {
  return (
    <ActionForm action={makeRequestProductAction} hidden={{ requestId }} submit="Make the product (draft)" pending="Making…" variant="secondary">
      {(fe) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Product name" htmlFor={`mp-n-${requestId}`} error={fe.name}>
            <Input id={`mp-n-${requestId}`} name="name" defaultValue={defaults.name} maxLength={160} required />
          </Field>
          <Field label="Product family" htmlFor={`mp-f-${requestId}`} error={fe.family}>
            <Select id={`mp-f-${requestId}`} name="family" defaultValue={defaults.family}>
              {families.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Size of one piece (grams)" htmlFor={`mp-s-${requestId}`} error={fe.sizeG}>
            <Input id={`mp-s-${requestId}`} name="sizeG" inputMode="decimal" required />
          </Field>
          <Field label="Pieces in one box" htmlFor={`mp-b-${requestId}`} error={fe.unitsPerBox}>
            <Input id={`mp-b-${requestId}`} name="unitsPerBox" inputMode="numeric" required />
          </Field>
          <Field label="Good for (months, QA confirms)" htmlFor={`mp-m-${requestId}`} error={fe.shelfLifeMonths}>
            <Input id={`mp-m-${requestId}`} name="shelfLifeMonths" inputMode="numeric" required />
          </Field>
        </div>
      )}
    </ActionForm>
  );
}

export function LinkProductForm({ requestId, products }: { requestId: string; products: { id: string; label: string }[] }) {
  return (
    <ActionForm action={linkRequestProductAction} hidden={{ requestId }} submit="Link this product" pending="Linking…" variant="secondary">
      {(fe) => (
        <Field label="Or link a product that is already in the list" htmlFor={`lp-${requestId}`} error={fe.productId}>
          <Select id={`lp-${requestId}`} name="productId" required defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </ActionForm>
  );
}

export function LinkRecipeForm({ requestId, recipes }: { requestId: string; recipes: { id: string; label: string }[] }) {
  return (
    <ActionForm action={linkRequestRecipeAction} hidden={{ requestId }} submit="Link the recipe" pending="Linking…" variant="secondary">
      {(fe) => (
        <Field label="Recipe of this product" htmlFor={`lr-${requestId}`} error={fe.formulaId}>
          <Select id={`lr-${requestId}`} name="formulaId" required defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </ActionForm>
  );
}

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** Staff add a file; "for the customer too" needs the sales step permission (the route checks it). */
export function StaffFileUpload({ requestId, canShowCustomer }: { requestId: string; canShowCustomer: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const key = useRef<string>(newKey());
  const [kind, setKind] = useState("reference_photo");
  const [visible, setVisible] = useState(canShowCustomer ? "yes" : "no");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send() {
    const file = input.current?.files?.[0];
    if (!file) return setMsg({ ok: false, text: "Choose a photo or a PDF first." });
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("fileKind", kind);
    fd.set("visibleToCustomer", visible);
    try {
      const res = await fetch(`/api/v1/product-requests/${requestId}/files`, { method: "POST", body: fd, headers: { "Idempotency-Key": key.current } });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || !body.ok) setMsg({ ok: false, text: body.message ?? "The file was not saved. Try again." });
      else {
        setMsg({ ok: true, text: `Added: ${file.name}` });
        key.current = newKey();
        if (input.current) input.current.value = "";
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: "No connection. The file was not saved. Try again." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="What is it?" htmlFor={`fk-${requestId}`}>
          <Select id={`fk-${requestId}`} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="reference_photo">Reference photo</option>
            <option value="label_artwork">Label artwork</option>
            <option value="other">Something else (test report…)</option>
          </Select>
        </Field>
        <Field label="Who sees it?" htmlFor={`fv-${requestId}`}>
          <Select id={`fv-${requestId}`} value={visible} onChange={(e) => setVisible(e.target.value)}>
            <option value="no">Only staff</option>
            {canShowCustomer && <option value="yes">The customer too</option>}
          </Select>
        </Field>
        <Field label="Photo or PDF" htmlFor={`fi-${requestId}`} hint="JPEG, PNG, WebP or PDF (10 MB photos, 25 MB PDFs).">
          <input ref={input} id={`fi-${requestId}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="min-h-[44px] text-[14px]" onChange={() => (key.current = newKey())} />
        </Field>
      </div>
      <div>
        <Button type="button" variant="secondary" onClick={send} disabled={busy}>
          {busy ? "Adding…" : "Add the file"}
        </Button>
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-[13px] text-[var(--ok-fg)]" : "text-[13px] text-[var(--bad-fg)]"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
