"use client";
import { useState } from "react";
import { Field, Textarea } from "@/ui/core";
import { ActionForm } from "@/ui/form";
import { decideSupplierQualityAction } from "../../actions";

const WORDS: Record<string, { label: string; hint: string }> = {
  approved: { label: "Approved: we may buy from them", hint: "Purchasing may order the items QA said yes to." },
  conditional: { label: "Approved with conditions", hint: "We may buy, with the conditions you write below (for example a CoA with every delivery)." },
  suspended: { label: "Stopped: do not buy", hint: "No new orders, and deliveries from them cannot be received." },
};

/**
 * QA6 W-04: QA's decision on a supplier (masterdata.supplier.approve). The choices are the allowed next states
 * (SUPPLIER_QUALITY_TRANSITIONS); "with conditions" and "stopped" need the reason. The server checks it all again.
 */
export function SupplierQualityForm({ supplierId, choices, primary }: { supplierId: string; choices: string[]; primary: boolean }) {
  const [status, setStatus] = useState(choices[0] ?? "approved");
  const needsReason = status !== "approved";
  return (
    <ActionForm action={decideSupplierQualityAction} hidden={{ supplierId }} submit="Save the QA decision" variant={primary ? "cta" : "secondary"} pending="Saving…">
      {(fe) => (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[13px] font-medium text-fg">What did QA decide?</legend>
            {choices.map((c) => (
              <label key={c} className="flex min-h-[44px] items-start gap-3 rounded-[6px] border border-line px-3 py-2 text-[14px]">
                <input type="radio" name="status" value={c} checked={status === c} onChange={() => setStatus(c)} className="mt-1 size-5 shrink-0" />
                <span>
                  <span className="block font-medium">{WORDS[c]?.label ?? c}</span>
                  <span className="block text-[13px] text-fg-2">{WORDS[c]?.hint}</span>
                </span>
              </label>
            ))}
            {fe.status && (
              <p data-field-error="" className="text-[12px] text-[var(--bad-fg)]">
                {fe.status}
              </p>
            )}
          </fieldset>
          <Field label={status === "suspended" ? "Why do we stop buying from them?" : status === "conditional" ? "The conditions" : "What you checked (optional)"} htmlFor={`sq-reason-${supplierId}`} error={fe.reason}>
            <Textarea id={`sq-reason-${supplierId}`} name="reason" rows={2} maxLength={500} required={needsReason} minLength={needsReason ? 5 : undefined} placeholder={status === "approved" ? "e.g. questionnaire, CoA and a sample checked" : undefined} />
          </Field>
        </>
      )}
    </ActionForm>
  );
}
