"use client";
import { DateInput } from "@/ui/date-input";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import Decimal from "decimal.js";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { Button, Card, CardTitle, Field, Input, Select, Textarea, cx } from "@/ui/core";
import { FormMessage } from "@/ui/form";
import { MoreDetails } from "@/ui/guide";
import { NamePicker } from "../name-picker";
import { Chip } from "@/ui/status";
import { fmtDate, fmtMoney, fmtQty } from "@/lib/qty";
import type { ActionState } from "@/lib/errors";
import { createOrderAction } from "../actions";
import { useActionForm } from "../use-action-form";
import type { OrderEntryProductExtras } from "@/modules/sales";
import { LineChoices, choicesExtra, choicesSummary, offeredFor } from "./line-choices";

type CustomerOpt = { id: string; code: string; name: string; status?: string; shipToAddress: string; minShelfLifeDays: number; addresses?: { id: string; label: string; text: string; isDefaultShipTo: boolean; isDefaultBillTo: boolean }[] };
/** Per customer id, per product id: price breaks in force today (only for users who may see prices). */
export type PriceBooks = Record<string, Record<string, { minQtyUnits: string; unitAmount: string; code: string; kind: string }[]>>;
export type OrderFormInitial = { orderId: string; customerId: string; customerPoNumber: string; requestedDeliveryOn: string; notes: string; shipToAddressId: string; billToAddressId: string; lines: { productId: string; qtyUnits: string; unitPrice: string; choices?: Record<string, string> }[] };

function listPrice(book: PriceBooks[string] | undefined, productId: string, qty: string): string | null {
  const breaks = book?.[productId];
  if (!breaks?.length) return null;
  const n = Number(qty || "0");
  let hit: (typeof breaks)[number] | null = null;
  for (const b of breaks) if (Number(b.minQtyUnits) <= n) hit = b;
  return (hit ?? breaks[0]).unitAmount;
}
type ProductOpt = { id: string; skuCode: string; name: string; available: string };
type Line = { key: number; productId: string; qtyUnits: string; unitPrice: string; choices: Record<string, string> };

const safeD = (v: string) => {
  try {
    return v.trim() ? new Decimal(v.trim()) : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
};

/** Product choice with the name first and the free stock in plain words (owner mockup review). */
export function productOptionLabel(p: ProductOpt): string {
  const n = safeD(p.available);
  return n.gt(0) ? `${p.name} (${fmtQty(n, "", 0)} in stock)` : `${p.name} (none in stock — will be made)`;
}

const STEPS = [
  { n: 1, label: "Customer" },
  { n: 2, label: "Products" },
  { n: 3, label: "Check and save" },
] as const;
type Step = 1 | 2 | 3;

/** Which step holds a field the server rejected (so the form opens there). */
function stepOfField(f: string): Step {
  if (f.startsWith("lines")) return 2;
  if (f === "notes" || f === "form") return 3;
  return 1;
}

export function NewOrderForm({
  customers,
  products,
  today,
  initialCustomerId,
  siteName,
  priceBooks,
  pricesVisible = true,
  initial,
  action,
  extras = {},
}: {
  customers: CustomerOpt[];
  products: ProductOpt[];
  today: string;
  initialCustomerId?: string;
  siteName: string;
  priceBooks?: PriceBooks;
  pricesVisible?: boolean;
  initial?: OrderFormInitial;
  action?: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  /** ADR-144: per product, who may buy it and the choices on the line. */
  extras?: Record<string, OrderEntryProductExtras>;
}) {
  const { state, pending, onSubmit } = useActionForm(action ?? createOrderAction);
  // A new order is a three-step wizard (1 Customer · 2 Products · 3 Check & send); editing a draft keeps
  // the single page. Every field stays in the one form, so the server action and its rules are unchanged.
  const wizard = !initial;
  const [step, setStep] = useState<Step>(1);
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState(initial?.customerId ?? initialCustomerId ?? "");
  const [lines, setLines] = useState<Line[]>(initial ? initial.lines.map((l, i) => ({ key: i + 1, ...l, choices: l.choices ?? {} })) : [{ key: 1, productId: "", qtyUnits: "", unitPrice: "", choices: {} }]);
  const [nextKey, setNextKey] = useState((initial?.lines.length ?? 1) + 1);
  // Controlled fields so values survive a failed submit (React resets uncontrolled forms after an action).
  const [po, setPo] = useState(initial?.customerPoNumber ?? "");
  const [deliveryOn, setDeliveryOn] = useState(initial?.requestedDeliveryOn ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [shipToId, setShipToId] = useState(initial?.shipToAddressId ?? "");
  const [billToId, setBillToId] = useState(initial?.billToAddressId ?? "");
  const fe = { ...stepErrors, ...(state?.fieldErrors ?? {}) };
  const customer = customers.find((c) => c.id === customerId);
  const book = priceBooks?.[customerId];
  const addresses = customer?.addresses ?? [];
  const shipTo = addresses.find((a) => a.id === shipToId) ?? addresses.find((a) => a.isDefaultShipTo);
  const sortedProducts = useMemo(() => [...products].sort((a, b) => a.name.localeCompare(b.name)), [products]);
  /** Price shown: what the user typed, else the list price plus the chosen options (the server resolves it again). */
  const effectivePrice = (l: Line) => {
    if (l.unitPrice.trim()) return l.unitPrice;
    const lp = listPrice(book, l.productId, l.qtyUnits);
    return lp ? safeD(lp).plus(choicesExtra(extras[l.productId], l.choices, customerId)).toFixed(2) : "";
  };

  const total = useMemo(() => lines.reduce((s, l) => s.plus(safeD(l.qtyUnits).times(safeD(effectivePrice(l)))), new Decimal(0)), [lines, book]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const payload = JSON.stringify(lines.map(({ productId, qtyUnits, unitPrice, choices }) => ({ productId, qtyUnits, unitPrice, choices: Object.fromEntries(Object.entries(choices).filter(([, v]) => v.trim())) })));

  // The server rejected something: open the step that holds the first field in error.
  useEffect(() => {
    if (!wizard || !state || state.ok) return;
    const keys = Object.keys(state.fieldErrors ?? {});
    if (keys.length) setStep(Math.min(...keys.map(stepOfField)) as Step);
  }, [state, wizard]);

  /** Client checks before moving on (the server checks everything again on save). */
  const check = (s: Step): Record<string, string> => {
    const e: Record<string, string> = {};
    if (s === 1) {
      if (!customerId) e.customerId = "Choose the customer.";
      if (!deliveryOn) e.requestedDeliveryOn = "Choose the delivery date the customer asked for.";
      else if (deliveryOn < today) e.requestedDeliveryOn = "The delivery date cannot be in the past.";
    }
    if (s === 2) {
      lines.forEach((l, i) => {
        if (!l.productId) e[`lines.${i}.productId`] = "Choose a product.";
        // ADR-144: "Only for Isla Spa Supplies" and required choices (the server checks both again).
        const x = extras[l.productId];
        if (x?.onlyFor && customerId && !x.onlyFor.customerIds.includes(customerId)) e[`lines.${i}.productId`] = `${x.onlyFor.words}: not for ${customer?.name ?? "this customer"}.`;
        for (const g of offeredFor(x, customerId)) if (g.required && !(l.choices[g.id] ?? "").trim()) e[`lines.${i}.choices.${g.id}`] = g.kind === "text" ? `Type the ${g.name.toLowerCase()}.` : `Choose the ${g.name.toLowerCase()}.`;
        if (!/^[1-9]\d*$/.test(l.qtyUnits.trim())) e[`lines.${i}.qtyUnits`] = "Enter how many pieces (a whole number).";
        // ADR-131 (bug C-B21): a line with no usual price and no typed price would make a ₱0.00 order; stop here.
        if (pricesVisible && l.productId && !(safeD(effectivePrice(l)).gt(0))) e[`lines.${i}.unitPrice`] = "Type the price agreed with the customer (there is no usual price yet).";
      });
    }
    return e;
  };
  const go = (to: Step) => {
    if (to > step) {
      for (let s = step; s < to; s++) {
        const e = check(s as Step);
        if (Object.keys(e).length) {
          setStepErrors(e);
          setStep(s as Step);
          return;
        }
      }
    }
    setStepErrors({});
    setStep(to);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    if (wizard && step < 3) {
      e.preventDefault();
      go((step + 1) as Step);
      return;
    }
    onSubmit(e);
  };
  const show = (s: Step) => !wizard || step === s;

  return (
    <form onSubmit={submit} noValidate={wizard} className="flex flex-col gap-4">
      <input type="hidden" name="lines" value={payload} />
      {initial && <input type="hidden" name="orderId" value={initial.orderId} />}
      {initial && <input type="hidden" name="customerId" value={initial.customerId} />}

      {wizard && (
        <nav aria-label="Steps">
          <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[13px] sm:gap-x-2 sm:text-[14px]">
            {STEPS.map((s, i) => (
              <li key={s.n} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => (s.n < step ? go(s.n) : undefined)}
                  aria-current={step === s.n ? "step" : undefined}
                  disabled={s.n > step}
                  className={cx(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] px-1 font-medium disabled:cursor-default sm:px-2",
                    step === s.n ? "text-fg" : s.n < step ? "text-primary-text hover:underline" : "text-muted",
                  )}
                >
                  <span className={cx("inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[13px] font-semibold", step === s.n ? "bg-cta text-white" : s.n < step ? "bg-primary-soft text-primary-text" : "bg-surface-2 text-muted")}>{s.n}</span>
                  {s.label}
                </button>
                {i < STEPS.length - 1 && <span className="text-muted" aria-hidden>·</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div hidden={!show(1)}>
        <Card>
          <CardTitle>Customer</CardTitle>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Customer" htmlFor="customerId" error={fe.customerId}>
              <NamePicker
                id="customerId"
                name={initial ? undefined : "customerId"}
                value={customerId}
                disabled={!!initial}
                required
                placeholder="Choose the customer…"
                searchLabel="Type part of the customer's name"
                options={customers.map((c) => ({ value: c.id, label: c.name, also: `${c.code} ${c.shipToAddress ?? ""}`, detail: c.shipToAddress ?? undefined }))}
                onChange={(v) => {
                  setCustomerId(v);
                  setShipToId("");
                  setBillToId("");
                }}
              />
            </Field>
            <div className="rounded-[8px] border border-line bg-surface-2 px-3 py-2 text-[13px]" aria-live="polite">
              {customer ? (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Deliver to</p>
                  <p className="text-fg">{shipTo?.text ?? customer.shipToAddress}</p>
                  {customer.status === "on_hold" && (
                    <p className="mt-1.5">
                      <Chip tone="hold">Stopped: unpaid bills. The order will need approval</Chip>
                    </p>
                  )}
                  <p className="mt-1.5">
                    <Chip tone="info">Wants at least {customer.minShelfLifeDays} days before expiry</Chip>
                  </p>
                </>
              ) : (
                <p className="text-muted">Choose the customer to see where it goes.</p>
              )}
            </div>
            <Field label="Deliver by" htmlFor="requestedDeliveryOn" error={fe.requestedDeliveryOn}>
              <DateInput id="requestedDeliveryOn" name="requestedDeliveryOn" min={today} required value={deliveryOn} onChange={(e) => setDeliveryOn(e.target.value)} />
            </Field>
            <div className="md:col-span-2">
              <MoreDetails open={!!(fe.customerPoNumber || fe.shipToAddressId || fe.billToAddressId)}>
            {addresses.length > 1 && (
              <>
                <Field label="Deliver to" htmlFor="shipToAddressId" error={fe.shipToAddressId}>
                  <Select id="shipToAddressId" name="shipToAddressId" value={shipToId} onChange={(e) => setShipToId(e.target.value)}>
                    <option value="">The usual address</option>
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} — {a.text}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Bill to" htmlFor="billToAddressId" error={fe.billToAddressId}>
                  <Select id="billToAddressId" name="billToAddressId" value={billToId} onChange={(e) => setBillToId(e.target.value)}>
                    <option value="">The usual billing address</option>
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <Field label="Customer's order no." htmlFor="customerPoNumber" error={fe.customerPoNumber} hint="Optional — the number on the customer's purchase order">
              <Input id="customerPoNumber" name="customerPoNumber" maxLength={60} autoComplete="off" value={po} onChange={(e) => setPo(e.target.value)} />
            </Field>
              </MoreDetails>
            </div>
          </div>
        </Card>
      </div>

      <div hidden={!show(2)}>
        <Card>
          <CardTitle
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setLines((ls) => [...ls, { key: nextKey, productId: "", qtyUnits: "", unitPrice: "", choices: {} }]);
                  setNextKey((k) => k + 1);
                }}
              >
                <Plus size={14} aria-hidden /> Add a product
              </Button>
            }
          >
            {wizard ? `Products for ${customer?.name ?? "the customer"}` : "Products"}
          </CardTitle>
          {fe.lines && <p className="mb-3 text-[12px] text-[var(--bad-fg)]">{fe.lines}</p>}
          <ol className="flex flex-col gap-3">
            {lines.map((l, i) => {
              const p = products.find((x) => x.id === l.productId);
              const over = p && l.qtyUnits && safeD(l.qtyUnits).gt(p.available);
              return (
                <li key={l.key} className="rounded-[8px] border border-line p-3">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
                    <div className="col-span-2 md:col-span-1">
                      <Field label={`Product ${i + 1}`} htmlFor={`p-${l.key}`} error={fe[`lines.${i}.productId`]}>
                        <NamePicker
                          id={`p-${l.key}`}
                          value={l.productId}
                          required
                          placeholder="Choose a product…"
                          searchLabel="Type part of the product name"
                          options={sortedProducts
                            .filter((x) => !extras[x.id]?.onlyFor || !customerId || extras[x.id]!.onlyFor!.customerIds.includes(customerId) || x.id === l.productId)
                            .map((x) => ({ value: x.id, label: extras[x.id]?.onlyFor ? `${productOptionLabel(x)} · ${extras[x.id]!.onlyFor!.words}` : productOptionLabel(x), also: x.skuCode }))}
                          onChange={(v) => update(l.key, { productId: v, choices: {} })}
                        />
                      </Field>
                      {p && (
                        <p className="mt-1 text-[12px] text-muted">
                          Free on the shelf at {siteName}: <span className="font-medium text-fg tabular">{fmtQty(p.available, "pcs", 0)}</span> <span className="font-mono">· {p.skuCode}</span>
                        </p>
                      )}
                    </div>
                    <Field label="How many (pcs)" htmlFor={`q-${l.key}`} error={fe[`lines.${i}.qtyUnits`]}>
                      <Input id={`q-${l.key}`} inputMode="numeric" pattern="[0-9]*" value={l.qtyUnits} onChange={(e) => update(l.key, { qtyUnits: e.target.value })} required />
                    </Field>
                    {pricesVisible ? (
                      <Field
                        label="Price each (₱)"
                        htmlFor={`u-${l.key}`}
                        error={fe[`lines.${i}.unitPrice`]}
                        hint={
                          listPrice(book, l.productId, l.qtyUnits)
                            ? choicesExtra(extras[l.productId], l.choices, customerId).gt(0)
                              ? `Usual price ₱${listPrice(book, l.productId, l.qtyUnits)} + ${fmtMoney(choicesExtra(extras[l.productId], l.choices, customerId))} for the choices: leave empty to use it`
                              : `Usual price ₱${listPrice(book, l.productId, l.qtyUnits)}: leave empty to use it`
                            : l.productId && customerId
                              ? "No usual price yet: type the agreed price"
                              : undefined
                        }
                      >
                        <Input id={`u-${l.key}`} inputMode="decimal" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} placeholder={listPrice(book, l.productId, l.qtyUnits) ?? "0.00"} />
                      </Field>
                    ) : (
                      <p className="pt-6 text-[12px] text-muted">The usual price is used</p>
                    )}
                    <div className="col-span-2 flex items-center justify-between gap-2 md:col-span-1 md:flex-col md:items-end md:pt-6">
                      <span className="text-[13px] font-medium tabular">{pricesVisible ? fmtMoney(safeD(l.qtyUnits).times(safeD(effectivePrice(l)))) : ""}</span>
                      {lines.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                          <Trash2 size={14} /> Remove
                        </Button>
                      )}
                    </div>
                  </div>
                  <LineChoices extras={extras[l.productId]} customerId={customerId} value={l.choices} errors={fe} errorPrefix={`lines.${i}.choices.`} idPrefix={`c-${l.key}`} pricesVisible={pricesVisible} onChange={(choices) => update(l.key, { choices })} />
                  {over && (
                    <p className="mt-2 text-[12px] text-[var(--warn-fg)]">
                      More than is free on the shelf now. You can still save the order; when the stock is set aside you will see what is missing, and you can have it made for this order.
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-3 flex justify-end border-t border-line pt-3 text-[14px]">
            <span className="text-muted">Order value&nbsp;</span>
            <span className="font-semibold tabular">{pricesVisible ? fmtMoney(total) : "—"}</span>
          </div>
        </Card>
      </div>

      {wizard && step === 3 && (
        <Card aria-labelledby="review-h">
          <h2 id="review-h" className="font-display text-[18px] font-semibold text-fg">Check the order</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">
            <div>
              <dt className="text-[12px] text-muted">Customer</dt>
              <dd className="font-medium text-fg">{customer?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Deliver by</dt>
              <dd className="font-medium text-fg">{deliveryOn ? fmtDate(deliveryOn) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Deliver to</dt>
              <dd className="text-fg">{shipTo?.text ?? customer?.shipToAddress ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-muted">Customer&apos;s order no.</dt>
              <dd className="text-fg">{po || "—"}</dd>
            </div>
          </dl>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {lines.map((l) => {
              const p = products.find((x) => x.id === l.productId);
              return (
                <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-[14px]">
                  <span className="min-w-0">
                    <span className="font-medium text-fg">{p?.name ?? "—"}</span> × {fmtQty(safeD(l.qtyUnits), "pcs", 0)}
                    {choicesSummary(extras[l.productId], l.choices) && <span className="block text-[13px] text-fg-2">{choicesSummary(extras[l.productId], l.choices)}</span>}
                  </span>
                  {pricesVisible && <span className="tabular">{fmtMoney(safeD(l.qtyUnits).times(safeD(effectivePrice(l))))}</span>}
                </li>
              );
            })}
          </ul>
          {pricesVisible && (
            <p className="mt-2 flex justify-end gap-2 text-[15px]">
              <span className="text-muted">Order value</span>
              <span className="font-semibold tabular">{fmtMoney(total)}</span>
            </p>
          )}
          <p className="mt-3 text-[13px] text-fg-2">Saving keeps the order as a draft. On the next screen you send it; it may need approval (for example when the customer has unpaid bills).</p>
          {lines.some((l) => choicesSummary(extras[l.productId], l.choices)) && <p className="mt-1 text-[13px] text-fg-2">This order has customer choices, so a sales check comes before it is confirmed.</p>}
        </Card>
      )}

      <div hidden={!show(3)}>
        <MoreDetails open={!!fe.notes} title="Add a note (you can skip this)">
          <Field label="Note" htmlFor="notes" error={fe.notes} hint="For example delivery instructions or who to call on site">
            <Textarea id="notes" name="notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </MoreDetails>
      </div>

      <FormMessage state={state} />
      <div className="flex gap-2">
        {wizard && step > 1 && (
          <Button type="button" variant="secondary" size="lg" onClick={() => go((step - 1) as Step)}>
            <ArrowLeft size={16} aria-hidden /> Back
          </Button>
        )}
        {/* Distinct keys: React must not turn the clicked "Next" button into the submit button during the
            same click, or the browser would submit the form the moment step 3 opens. */}
        {wizard && step < 3 ? (
          <Button key="next" type="button" variant="cta" size="lg" className="flex-1 sm:flex-none" onClick={() => go((step + 1) as Step)}>
            Next: {STEPS.find((s) => s.n === step + 1)?.label} <ArrowRight size={16} aria-hidden />
          </Button>
        ) : (
          <Button key="submit" type="submit" variant="cta" size="lg" className="flex-1 sm:flex-none" disabled={pending}>
            {pending ? "Saving…" : initial ? "Save the draft" : "Save the order"}
          </Button>
        )}
      </div>
    </form>
  );
}
