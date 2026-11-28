"use client";
/**
 * The two forms of "Send back to supplier" that show field errors next to their field. They take a render
 * function, so they must be client components (QA6 W-01: a server page may not pass a function to ActionForm).
 */
import { Field, Input, Select } from "@/ui/core";
import { ActionForm } from "@/ui/form";
import { MoreDetails } from "@/ui/guide";
import { ScanOrPick } from "@/ui/scan-or-pick";
import { addReturnLineAction, createReturnAction } from "../actions";

export function NewReturnForm({
  supplierId,
  reasons,
  receipts,
}: {
  supplierId: string;
  reasons: { code: string; label: string; requiresNote: boolean }[];
  receipts: { id: string; label: string }[];
}) {
  return (
    <ActionForm action={createReturnAction} hidden={{ supplierId }} submit="Start the return" pending="Starting…" variant="cta">
      {(fe) => (
        <>
          <Field label="Why does it go back?" htmlFor="reasonCode" error={fe.reasonCode}>
            <Select id="reasonCode" name="reasonCode" defaultValue={reasons.some((r) => r.code === "rejected_at_inspection") ? "rejected_at_inspection" : reasons[0]?.code} required>
              {reasons.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                  {r.requiresNote ? " (explain below)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Explain (needed for some reasons)" htmlFor="reasonNote" error={fe.reasonNote}>
            <Input id="reasonNote" name="reasonNote" />
          </Field>
          <MoreDetails>
            <Field label="From which delivery (optional)" htmlFor="goodsReceiptId" error={fe.goodsReceiptId}>
              <Select id="goodsReceiptId" name="goodsReceiptId" defaultValue="">
                <option value="">Not sure / several</option>
                {receipts.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Supplier's return number (optional)" htmlFor="supplierRmaReference">
              <Input id="supplierRmaReference" name="supplierRmaReference" />
            </Field>
          </MoreDetails>
        </>
      )}
    </ActionForm>
  );
}

export type ReturnLotChoice = { value: string; title: string; detail: string; code: string };

export function AddReturnLineForm({ returnId, lots, seePrices }: { returnId: string; lots: ReturnLotChoice[]; seePrices: boolean }) {
  return (
    <ActionForm action={addReturnLineAction} hidden={{ returnId }} submit="Add this lot" variant="secondary">
      {(fe) => (
        <>
          <ScanOrPick
            kind="lot"
            name="lotLocation"
            label="Which lot?"
            hint="Tap it, or scan its lot label."
            candidates={lots.map((l) => ({ ...l, codes: [l.code] }))}
            defaultValue={lots.length === 1 ? lots[0].value : null}
            onlyCandidates
            required
            error={fe.lotId ?? fe.lotLocation}
          />
          <Field label="How much goes back" htmlFor="qty" error={fe.qty ?? fe.qtyBase} hint="In the lot's unit (for example 25000 g), or type it with the unit: 25 kg.">
            <Input id="qty" name="qty" inputMode="decimal" required />
          </Field>
          <MoreDetails>
            <Field label="Unit (optional)" htmlFor="uom" hint="Empty = the lot's own unit.">
              <Input id="uom" name="uom" />
            </Field>
            {seePrices && (
              <Field label="Money back expected (₱) (optional)" htmlFor="creditExpectedAmount" hint="Empty = worked out from the order price." error={fe.creditExpectedAmount}>
                <Input id="creditExpectedAmount" name="creditExpectedAmount" inputMode="decimal" />
              </Field>
            )}
          </MoreDetails>
        </>
      )}
    </ActionForm>
  );
}
