"use client";
import { useState } from "react";
import { Button, Field, Input } from "@/ui/core";
import { ActionForm } from "@/ui/form";
import { allocateFormAction } from "../actions";
import { changeOrderLineAction, emailOrderConfirmationAction } from "../orders/actions";

/**
 * "Set aside the stock" with a confirm step (ADR-131, B-owner problem 13). When an order due earlier needs the same
 * products, the confirm question says so (owner decision: the earliest delivery date goes first).
 */
export function AllocateForm({ orderId, label = "Set aside the stock", confirm, shopShelfPieces = "0" }: { orderId: string; label?: string; confirm: string; /** QA round 6 S-02: free pieces of these products on the online shop shelf. */ shopShelfPieces?: string }) {
  return (
    <ActionForm action={allocateFormAction} hidden={{ orderId }} submit={label} variant="cta" size="lg" pending="Setting aside…" confirm={confirm}>
      {Number(shopShelfPieces) > 0 ? (
        <label className="flex min-h-[44px] items-start gap-2 text-[14px]" data-testid="include-shop-shelf">
          <input type="checkbox" name="includeShopShelf" value="1" className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            Also use the online shop shelf
            <span className="block text-[13px] text-fg-2">{shopShelfPieces} pcs there are kept for online orders and samples. Tick only if you agreed to use them for this order.</span>
          </span>
        </label>
      ) : null}
    </ActionForm>
  );
}

/** ⋯ on one line of a confirmed order: "Change how many" or "Cancel this line", each with a reason (ADR-131). */
export function LineChange({ lineId, productName, qty, sent }: { lineId: string; productName: string; qty: string; sent: string }) {
  const [mode, setMode] = useState<null | "change" | "cancel">(null);
  // ADR-132 §12 (browser walk): after saving, the form closes and says what changed; it never shows a second "Save".
  const [done, setDone] = useState<string | null>(null);
  if (!mode)
    return (
      <div className="mt-1 flex flex-wrap items-center gap-2" data-testid="line-change">
        {done && (
          <p role="status" className="w-full rounded-[6px] border border-[var(--ok-bd)] bg-[var(--ok-bg)] px-3 py-2 text-[14px] text-[var(--ok-fg)]">
            {done}
          </p>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={() => setMode("change")}>
          Change how many
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setMode("cancel")}>
          {Number(sent) > 0 ? "Cancel the rest" : "Cancel this line"}
        </Button>
      </div>
    );
  return (
    <ActionForm
      action={changeOrderLineAction}
      hidden={{ lineId, mode }}
      submit={mode === "cancel" ? (Number(sent) > 0 ? "Cancel the rest" : "Cancel this line") : "Save the new amount"}
      variant={mode === "cancel" ? "danger" : "primary"}
      pending="Saving…"
      onDone={(s) => {
        setDone(s.message ?? "Saved.");
        setMode(null);
      }}
      confirm={mode === "cancel" ? `Take ${productName} off this order${Number(sent) > 0 ? ` (keep the ${sent} already sent)` : ""}? Stock set aside for it is let go.` : undefined}
    >
      {(fe) => (
        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,140px)_minmax(0,1fr)]">
          {mode === "change" && (
            <Field label="How many now (pcs)" htmlFor={`q-${lineId}`} error={fe.qty} hint={Number(sent) > 0 ? `At least ${sent} (already sent).` : `Was ${qty}.`}>
              <Input id={`q-${lineId}`} name="qty" inputMode="numeric" defaultValue={qty} required pattern="\d+" />
            </Field>
          )}
          <Field label="Why (what the customer said)" htmlFor={`r-${lineId}`} error={fe.reason}>
            <Input id={`r-${lineId}`} name="reason" required minLength={3} maxLength={300} placeholder="e.g. Customer phoned: only 25" />
          </Field>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
            Keep it as it is
          </Button>
        </div>
      )}
    </ActionForm>
  );
}

/** "Email the order confirmation to <email>" (ADR-131). */
export function EmailConfirmation({ orderId, to, canShipFromText }: { orderId: string; to: string; canShipFromText: string }) {
  return <ActionForm action={emailOrderConfirmationAction} hidden={{ orderId, canShipFromText }} submit={`Email the confirmation to ${to}`} variant="secondary" pending="Sending…" />;
}
