"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea } from "@/ui/core";
import { DateInput } from "@/ui/date-input";
import { ActionForm } from "@/ui/form";
import { portalAnswerProductRequest, portalAskForProduct } from "../../product-request-actions";

const KINDS = [
  ["soap", "Soap"],
  ["lotion", "Lotion"],
  ["cream", "Cream"],
  ["other", "Something else"],
] as const;

/** "Ask for a new product" (ADR-145): what it is, the size, the wishes, how many, by when, a price you hope for. */
export function AskForm({ today }: { today: string }) {
  const [kind, setKind] = useState("");
  return (
    <ActionForm action={portalAskForProduct} submit="Send my request" pending="Sending…" variant="cta" size="lg" className="flex flex-col gap-4">
      {(fe) => (
        <>
          <Field label="1. What is it?" htmlFor="productKind" error={fe.productKind}>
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
            <Field label="What kind of product?" htmlFor="kindOther" error={fe.kindOther} hint="For example: shampoo bar, lip balm, body scrub.">
              <Input id="kindOther" name="kindOther" maxLength={60} required />
            </Field>
          )}
          <Field label="2. Give it a short name" htmlFor="title" error={fe.title} hint="For example: Lavender bath bar.">
            <Input id="title" name="title" maxLength={120} required />
          </Field>
          <Field label="3. Tell us about it" htmlFor="description" error={fe.description} hint="What is it for? Who uses it? Anything it must or must not have.">
            <Textarea id="description" name="description" rows={4} maxLength={2000} required />
          </Field>
          <Field label="4. Size and packaging" htmlFor="sizePackaging" error={fe.sizePackaging} hint="For example: 100 g bar in a paper box, or 250 mL pump bottle.">
            <Input id="sizePackaging" name="sizePackaging" maxLength={200} />
          </Field>
          <Field label="5. Scent, colour and other wishes" htmlFor="wishes" error={fe.wishes} hint="For example: lavender scent, light purple, no added colour.">
            <Textarea id="wishes" name="wishes" rows={2} maxLength={500} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="6. How many pieces?" htmlFor="qtyPieces" error={fe.qtyPieces} hint="About how many you would order, like 1000.">
              <Input id="qtyPieces" name="qtyPieces" inputMode="numeric" pattern="[0-9,]*" maxLength={10} required />
            </Field>
            <Field label="7. Wanted by (you may leave it empty)" htmlFor="wantedBy" error={fe.wantedBy}>
              <DateInput id="wantedBy" name="wantedBy" min={today} />
            </Field>
          </div>
          <Field label="8. Price per piece you hope for (you may leave it empty)" htmlFor="targetUnitPrice" error={fe.targetUnitPrice} hint="In pesos, like 55.00. Our sales team sends you a price offer.">
            <Input id="targetUnitPrice" name="targetUnitPrice" inputMode="decimal" maxLength={14} />
          </Field>
          <p className="text-[13px] text-fg-2">You can add a photo or your label artwork on the next page, after you send the request.</p>
        </>
      )}
    </ActionForm>
  );
}

/** Write a message to Bryel's Care about the request. */
export function MessageForm({ requestId }: { requestId: string }) {
  return (
    <ActionForm action={portalAnswerProductRequest} hidden={{ requestId, action: "message" }} submit="Send message" pending="Sending…" variant="secondary">
      {(fe) => (
        <Field label="Write to Bryel's Care" htmlFor="msg-body" error={fe.body}>
          <Textarea id="msg-body" name="body" rows={3} maxLength={2000} required />
        </Field>
      )}
    </ActionForm>
  );
}

/** "Yes, make a sample" on a price offer. */
export function SayYesForm({ requestId }: { requestId: string }) {
  return (
    <ActionForm action={portalAnswerProductRequest} hidden={{ requestId, action: "yes_make_sample" }} submit="Yes, make a sample" pending="Sending…" variant="cta" confirm="Say yes to this price offer and ask Bryel's Care to make a sample?">
      {(fe) => (
        <Field label="A note for us (you may leave it empty)" htmlFor="yes-body" error={fe.body}>
          <Input id="yes-body" name="body" maxLength={500} />
        </Field>
      )}
    </ActionForm>
  );
}

/** The sample: OK, or what to change. */
export function SampleAnswerForms({ requestId }: { requestId: string }) {
  const [notOk, setNotOk] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {!notOk ? (
        <>
          <ActionForm action={portalAnswerProductRequest} hidden={{ requestId, action: "sample_ok" }} submit="The sample is OK" pending="Sending…" variant="cta" confirm="Tell Bryel's Care the sample is OK? We then get the product ready.">
            {(fe) => (
              <Field label="A note for us (you may leave it empty)" htmlFor="ok-body" error={fe.body}>
                <Input id="ok-body" name="body" maxLength={500} />
              </Field>
            )}
          </ActionForm>
          <Button type="button" variant="secondary" onClick={() => setNotOk(true)}>
            Not OK: change something
          </Button>
        </>
      ) : (
        <ActionForm action={portalAnswerProductRequest} hidden={{ requestId, action: "sample_not_ok" }} submit="Send what to change" pending="Sending…" variant="cta">
          {(fe) => (
            <>
              <Field label="What should we change in the sample?" htmlFor="notok-body" error={fe.body} hint="For example: the scent is too strong, the colour should be lighter.">
                <Textarea id="notok-body" name="body" rows={3} maxLength={2000} required />
              </Field>
              <Button type="button" variant="ghost" onClick={() => setNotOk(false)}>
                Back
              </Button>
            </>
          )}
        </ActionForm>
      )}
    </div>
  );
}

/** Take the request back (only while nothing is decided). */
export function WithdrawForm({ requestId }: { requestId: string }) {
  return (
    <ActionForm action={portalAnswerProductRequest} hidden={{ requestId, action: "withdraw" }} submit="Take my request back" pending="Sending…" variant="danger" confirm="Take this request back? Bryel's Care stops working on it. This cannot be undone.">
      {(fe) => (
        <Field label="Why? (you may leave it empty)" htmlFor="wd-body" error={fe.body}>
          <Input id="wd-body" name="body" maxLength={500} />
        </Field>
      )}
    </ActionForm>
  );
}

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/**
 * Add a photo or label artwork (JPEG, PNG, WebP or PDF; 10 MB photos, 25 MB PDFs — the shared upload rules). Sent to
 * the portal route with an idempotency key, so a double tap stores one file. `endpoint` is the request's files route.
 */
export function FileUpload({ endpoint, kinds }: { endpoint: string; kinds: readonly (readonly [string, string])[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const key = useRef<string>(newKey());
  const [kind, setKind] = useState<string>(kinds[0][0]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send() {
    const file = input.current?.files?.[0];
    if (!file) {
      setMsg({ ok: false, text: "Choose a photo or a PDF first." });
      return;
    }
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("fileKind", kind);
    try {
      const res = await fetch(endpoint, { method: "POST", body: fd, headers: { "Idempotency-Key": key.current } });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: { message?: string }; message?: string };
      if (!res.ok || !body.ok) setMsg({ ok: false, text: body.error?.message ?? body.message ?? "The file was not saved. Try again." });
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="What is it?" htmlFor="file-kind">
          <Select id="file-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Photo or PDF" htmlFor="file-input" hint="JPEG, PNG, WebP or PDF. Photos up to 10 MB, PDFs up to 25 MB.">
          <input ref={input} id="file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="min-h-[44px] text-[14px]" onChange={() => (key.current = newKey())} />
        </Field>
      </div>
      <div>
        <Button type="button" variant="secondary" onClick={send} disabled={busy}>
          {busy ? "Adding…" : "Add the file"}
        </Button>
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-[13px] text-[var(--ok-fg)]" : "text-[13px] text-[var(--bad-fg)]"} data-form-error={msg.ok ? undefined : ""}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
