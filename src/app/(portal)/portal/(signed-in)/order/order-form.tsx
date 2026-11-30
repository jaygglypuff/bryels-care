"use client";
import { DateInput } from "@/ui/date-input";
import Decimal from "decimal.js";
import { Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import type { PortalCatalogItem } from "@/modules/portal";
import { Field, Input, Select, Textarea, cx } from "@/ui/core";
import { FormMessage, SubmitButton, useInPlaceAction } from "@/ui/form";
import { Panel } from "@/ui/kit";
import { portalPlaceOrder } from "../../actions";
import { LineChoices, extraOf, wordsOf } from "@/ui/line-choices";
import { fmtMoney } from "@/lib/qty";

/** One line of the form: a catalogue product, the pieces and (ADR-144) the customer's choices. */
type Row = { key: number; productId: string; qty: string; choices: Record<string, string> };
export type PortalPrefillLine = { productId: string; qty: string; choices?: Record<string, string> };

type Address = { id: string; label: string; text: string; isDefault: boolean };

// ADR-143 R6 (one money format): "₱1,234.56", the same as the option prices and the staff screens.
const fmt = (d: Decimal, currency: string) => fmtMoney(d.toFixed(2), { currency });
const dateWords = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function priceFor(item: PortalCatalogItem, qty: Decimal): Decimal | null {
  const hit = [...item.priceBreaks].reverse().find((b) => new Decimal(b.minQty).lte(qty));
  return hit ? new Decimal(hit.unitAmount) : null;
}

/**
 * The order form (ADR-043 pattern: `useInPlaceAction` adds the idempotency key, so a double tap or a retry places one
 * order; the server action opens the new order). ADR-139: each product says its price, lower prices from a number of
 * pieces, the minimum and the usual days to get ready, with − / + buttons a box at a time; the summary lists what is in
 * the order, where it goes and what happens next. The estimate uses decimal arithmetic for the customer's information
 * only — the server prices the order.
 */
export function OrderForm({ catalogue, addresses, fallbackAddress, today, prefill }: { catalogue: PortalCatalogItem[]; addresses: Address[]; fallbackAddress: string | null; today: string; prefill: PortalPrefillLine[] }) {
  const [state, action] = useInPlaceAction(portalPlaceOrder);
  // ADR-144: one row per product, more rows for a product with choices ("Add another … with other choices").
  const [rows, setRows] = useState<Row[]>(() => {
    let k = 0;
    return catalogue.flatMap((item) => {
      const pre = prefill.filter((l) => l.productId === item.productId);
      return pre.length ? pre.map((l) => ({ key: ++k, productId: item.productId, qty: l.qty, choices: l.choices ?? {} })) : [{ key: ++k, productId: item.productId, qty: "", choices: {} }];
    });
  });
  const byId = useMemo(() => {
    return new Map(catalogue.map((c) => [c.productId, c]));
  }, [catalogue]);
  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = (productId: string) =>
    setRows((rs) => {
      const at = rs.map((r) => r.productId).lastIndexOf(productId);
      const next = { key: Math.max(0, ...rs.map((r) => r.key)) + 1, productId, qty: "", choices: {} };
      return [...rs.slice(0, at + 1), next, ...rs.slice(at + 1)];
    });
  const fe = state?.fieldErrors ?? {};
  const currency = catalogue[0]?.currency ?? "PHP";
  const chosen = useMemo(() => {
    const out: { row: Row; item: PortalCatalogItem; q: Decimal; unit: Decimal | null; words: string }[] = [];
    for (const row of rows) {
      const item = byId.get(row.productId);
      const raw = row.qty.trim();
      if (!item || !/^\d+$/.test(raw) || /^0+$/.test(raw)) continue;
      const q = new Decimal(raw);
      const base = priceFor(item, q);
      out.push({ row, item, q, unit: base ? base.plus(extraOf(item.choiceGroups, row.choices)) : null, words: wordsOf(item.choiceGroups, row.choices) });
    }
    return out;
  }, [rows, byId]);
  const total = chosen.reduce((t, c) => (c.unit ? t.plus(c.unit.times(c.q)) : t), new Decimal(0));
  const leadDays = chosen.reduce((m, c) => Math.max(m, c.item.leadTimeDays ?? 0), 0);
  const earliest = leadDays > 0 ? addDays(today, leadDays) : today;
  const defaultAddress = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? "";
  // Controlled, so a refused order keeps what was typed (React resets uncontrolled fields after an action).
  const [head, setHead] = useState({ requestedDeliveryOn: "", shipToAddressId: defaultAddress, customerPoNumber: "", note: "" });
  const bind = (k: keyof typeof head) => ({ name: k, value: head[k], onChange: (e: { target: { value: string } }) => setHead((h) => ({ ...h, [k]: e.target.value })) });
  const step = (row: Row, item: PortalCatalogItem, dir: 1 | -1) => {
    const box = Math.max(1, item.unitsPerBox || 1);
    const now = Number(row.qty.trim() || "0");
    const next = dir > 0 ? (Math.floor(now / box) + 1) * box : Math.max(0, (Math.ceil(now / box) - 1) * box);
    setRow(row.key, { qty: next ? String(next) : "" });
  };
  const early = head.requestedDeliveryOn && head.requestedDeliveryOn < earliest;

  return (
    <form action={action} className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
      <Panel title="1. How many pieces?" flush>
        <ul className="flex flex-col divide-y divide-line">
          {rows.map((row, i) => {
            const item = byId.get(row.productId)!;
            const raw = row.qty.trim();
            const q = /^\d+$/.test(raw) ? new Decimal(raw) : null;
            const base = q && q.gt(0) ? priceFor(item, q) : null;
            const unit = base ? base.plus(extraOf(item.choiceGroups, row.choices)) : null;
            const again = rows.filter((r) => r.productId === row.productId);
            const isLastOfItem = again[again.length - 1]?.key === row.key;
            const nth = again.findIndex((r) => r.key === row.key);
            const belowMoq = q && q.gt(0) && item.moq && q.lt(item.moq);
            const err = fe[`lines.${i}.qty`] ?? fe[`lines.${i}.productId`];
            const box = item.unitsPerBox || 0;
            return (
              <li key={row.key} className="flex flex-col gap-3 px-4 py-3" data-testid="portal-product">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <input type="hidden" name={`lines.${i}.productId`} value={item.productId} />
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-fg">
                    {item.name}
                    {nth > 0 ? <span className="ml-1 text-[13px] font-normal text-fg-2">(another one with other choices)</span> : null}
                  </p>
                  <p className="text-[12.5px] text-fg-2">
                    Code {item.sku}
                    {item.customerItemCode ? ` · your code ${item.customerItemCode}` : ""}
                    {box ? ` · ${box} pcs in a box` : ""}
                  </p>
                  <p className="mt-1 text-[14px] text-fg">
                    <span className="font-semibold">{fmt(new Decimal(item.priceBreaks[0]?.unitAmount ?? "0"), item.currency)}</span> a piece
                    {item.priceBreaks.slice(1).map((b) => (
                      <span key={b.minQty} className="block text-[13px] text-fg-2">
                        {fmt(new Decimal(b.unitAmount), item.currency)} a piece when you order {b.minQty} or more
                      </span>
                    ))}
                  </p>
                  {(item.moq || item.leadTimeDays) && (
                    <p className="mt-0.5 text-[13px] text-fg-2">
                      {item.moq ? `Your minimum: ${item.moq} pcs` : ""}
                      {item.moq && item.leadTimeDays ? " · " : ""}
                      {item.leadTimeDays ? `Usually ready in ${item.leadTimeDays} days` : ""}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-stretch gap-1 sm:w-[190px]">
                  <label htmlFor={`qty-${i}`} className="text-[12.5px] font-medium text-fg-2">
                    Pieces of {item.name}
                  </label>
                  <div className="flex items-stretch gap-1">
                    <button type="button" onClick={() => step(row, item, -1)} aria-label={`Fewer ${item.name}${box ? ` (one box less)` : ""}`} className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-[6px] border border-line-strong bg-surface text-fg hover:bg-surface-2">
                      <Minus size={16} aria-hidden />
                    </button>
                    <Input
                      id={`qty-${i}`}
                      name={`lines.${i}.qty`}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="0"
                      className="min-w-0 text-center tabular"
                      value={row.qty}
                      onChange={(e) => setRow(row.key, { qty: e.target.value.replace(/[^0-9]/g, "").slice(0, 7) })}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `qty-${i}-err` : belowMoq ? `qty-${i}-moq` : undefined}
                    />
                    <button type="button" onClick={() => step(row, item, 1)} aria-label={`More ${item.name}${box ? ` (one box more)` : ""}`} className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-[6px] border border-line-strong bg-surface text-fg hover:bg-surface-2">
                      <Plus size={16} aria-hidden />
                    </button>
                  </div>
                  {unit && q && (
                    <p className="text-right text-[12.5px] text-fg-2 tabular">
                      {fmt(unit, item.currency)} × {q.toString()} = <span className="font-medium text-fg">{fmt(unit.times(q), item.currency)}</span>
                    </p>
                  )}
                  {belowMoq && !err && (
                    <p id={`qty-${i}-moq`} className="text-[12.5px] text-[var(--warn-fg)]">
                      Less than your minimum of {item.moq} pcs. You can still send it; Bryel&apos;s Care may call you about it.
                    </p>
                  )}
                  {err && (
                    <p id={`qty-${i}-err`} role="alert" className="text-[12.5px] text-[var(--bad-fg)]">
                      {err}
                    </p>
                  )}
                </div>
                </div>
                {item.choiceGroups.length > 0 && (
                  <>
                    <LineChoices groups={item.choiceGroups} value={row.choices} onChange={(choices) => setRow(row.key, { choices })} errors={fe} errorPrefix={`lines.${i}.choices.`} idPrefix={`ch-${row.key}`} namePrefix={`lines.${i}.choice.`} legend="Your choices" />
                    <div className="flex flex-wrap gap-3">
                      {isLastOfItem && (
                        <button type="button" onClick={() => addRow(item.productId)} className="min-h-[44px] text-left text-[14px] font-medium text-primary-text hover:underline">
                          + Another {item.name} with other choices
                        </button>
                      )}
                      {nth > 0 && (
                        <button type="button" onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))} className="min-h-[44px] text-left text-[14px] text-fg-2 hover:underline">
                          Remove this one
                        </button>
                      )}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="2. When and where?">
          <div className="flex flex-col gap-3">
            <Field label="The day you need it" htmlFor="requestedDeliveryOn" error={fe.requestedDeliveryOn} hint={leadDays ? `These products are usually ready in ${leadDays} days: ${dateWords(earliest)} or later.` : "Today or later."}>
              <DateInput id="requestedDeliveryOn" min={today} required {...bind("requestedDeliveryOn")} />
            </Field>
            {early && <p className="-mt-1 text-[12.5px] text-[var(--warn-fg)]">That is sooner than usual. You can still send it; Bryel&apos;s Care tells you if the day cannot be met.</p>}
            {addresses.length > 0 ? (
              <Field label="Deliver to" htmlFor="shipToAddressId" error={fe.shipToAddressId}>
                <Select id="shipToAddressId" {...bind("shipToAddressId")}>
                  {addresses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} — {a.text}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="text-[13px]">
                <p className="font-medium text-fg">Deliver to</p>
                <p className="text-fg-2" data-testid="portal-deliver-to">
                  {fallbackAddress ?? "Bryel's Care calls you to agree the address."}
                </p>
                {fallbackAddress && <p className="mt-0.5 text-[12.5px] text-muted">Another address? Write it in the note below.</p>}
              </div>
            )}
            <Field label="Your PO number (if you use one)" htmlFor="customerPoNumber" error={fe.customerPoNumber}>
              <Input id="customerPoNumber" maxLength={60} autoComplete="off" {...bind("customerPoNumber")} />
            </Field>
            <Field label="Note to Bryel's Care (if any)" htmlFor="note" error={fe.note}>
              <Textarea id="note" maxLength={500} rows={3} {...bind("note")} />
            </Field>
          </div>
        </Panel>
        <Panel title="3. Check and send" className="lg:sticky lg:top-4" testId="portal-summary">
          {chosen.length === 0 ? (
            <p className="text-[13px] text-fg-2">Nothing yet. Type how many pieces you need on the left (on a phone: above).</p>
          ) : (
            <ul className="mb-2 flex flex-col gap-1 text-[13px]">
              {chosen.map((c) => (
                <li key={c.row.key} className="flex justify-between gap-2">
                  <span className="min-w-0">
                    {c.q.toString()} × {c.item.name}
                    {c.words && <span className="block text-[12.5px] text-fg-2">{c.words}</span>}
                  </span>
                  <span className="shrink-0 tabular">{c.unit ? fmt(c.unit.times(c.q), c.item.currency) : "—"}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-baseline justify-between border-t border-line pt-2 text-[13px] text-fg-2">
            <span>Total before tax</span>
            <span className={cx("font-display text-stat tabular", chosen.length ? "text-fg" : "text-muted")}>{fmt(total, currency)}</span>
          </p>
          <p className="mb-3 mt-1 text-[12.5px] text-fg-2">This is an estimate from your agreed prices. The order page shows the final amount.</p>
          <FormMessage state={state} />
          <div className="mt-3">
            <SubmitButton size="lg" variant="cta" className="w-full" pendingText="Sending your order…" disabled={chosen.length === 0}>
              Place order
            </SubmitButton>
          </div>
          <p className="mt-3 text-[12.5px] text-fg-2">
            <span className="font-semibold text-fg">What happens next:</span> Bryel&apos;s Care checks your order. Most orders are confirmed at once; some wait for a check{chosen.some((c) => c.words) ? " (an order with your choices is always checked first)" : ""}. You see it under My orders.
          </p>
        </Panel>
      </div>
    </form>
  );
}
