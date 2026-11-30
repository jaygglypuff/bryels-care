import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { db, type DbOrTx } from "@/db/client";
import { customers, productChoiceGroups, productChoiceValueCustomers, productChoiceValues, products, salesOrderLines, type OrderLineChoice } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { audit } from "@/lib/audit";
import { DomainError } from "@/lib/errors";
import { choicesWords } from "@/lib/choices-words";
import { canSeePrices, isUuid, money } from "./crm-support";
import { onlyForWords, productCustomerRules } from "./product-customers";

/**
 * ADR-144 §2 products with choices (owner 2026-11-30: "customers may have products that are customizable").
 *
 * Staff define choice groups on a product (Scent, Colour, Label, Size/packaging): a name, required or optional, and
 * either "pick one" of allowed values or a typed text with a maximum length ("Text on the label"). A value may add an
 * extra price per piece (decimal money; `sales.price_list.edit`, audited) and may be limited to some customers
 * (`sales.product_customer.admin`). Groups and values need `masterdata.product.edit`.
 *
 * History is never rewritten: an order line stores a snapshot of the chosen groups, values, typed text and extra
 * prices (`sales_order_lines.choices`, choices/v1). A group or value used on any order line keeps its words: it can
 * be retired and a new one added, never renamed (a price change is allowed; lines keep the price they were sold at).
 *
 * `resolveLineChoices` is the one server-side check used by staff order entry and the portal: required groups,
 * values offered to this customer, text length; it returns the snapshot, the extra per piece and a key (the same
 * product may be on two lines of one order with different choices).
 */

export type ChoiceKind = "pick_one" | "text";
export type ChoiceInput = Record<string, string | null | undefined>;

/** One group as offered to a customer (only active values this customer may pick). */
export type OfferedChoiceGroup = {
  id: string;
  name: string;
  kind: ChoiceKind;
  required: boolean;
  maxLength: number | null;
  values: { id: string; label: string; extraAmount: string }[];
};

const NAME_MAX = 60;
const clean = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

/* ------------------------------------------------------------------ reads used by order entry and the portal */

/** The choice groups offered for these products to this customer (products without groups are absent). */
export async function offeredChoices(q: DbOrTx, organizationId: string, productIds: string[], customerId: string | null): Promise<Map<string, OfferedChoiceGroup[]>> {
  const ids = [...new Set(productIds.filter(isUuid))];
  const out = new Map<string, OfferedChoiceGroup[]>();
  if (!ids.length) return out;
  const groups = await q
    .select()
    .from(productChoiceGroups)
    .where(and(eq(productChoiceGroups.organizationId, organizationId), inArray(productChoiceGroups.productId, ids), eq(productChoiceGroups.status, "active")))
    .orderBy(asc(productChoiceGroups.sortOrder), asc(productChoiceGroups.createdAt));
  if (!groups.length) return out;
  const values = await q
    .select()
    .from(productChoiceValues)
    .where(and(inArray(productChoiceValues.groupId, groups.map((g) => g.id)), eq(productChoiceValues.status, "active")))
    .orderBy(asc(productChoiceValues.sortOrder), asc(productChoiceValues.createdAt));
  const limited = values.filter((v) => v.onlyForListedCustomers).map((v) => v.id);
  const allowed = new Set<string>();
  if (limited.length && customerId) {
    for (const r of await q.select({ valueId: productChoiceValueCustomers.valueId }).from(productChoiceValueCustomers).where(and(inArray(productChoiceValueCustomers.valueId, limited), eq(productChoiceValueCustomers.customerId, customerId)))) allowed.add(r.valueId);
  }
  for (const g of groups) {
    const vs = values.filter((v) => v.groupId === g.id && (!v.onlyForListedCustomers || allowed.has(v.id)));
    // A pick-one group with nothing this customer may pick is not offered (and so cannot be required of them).
    if (g.kind === "pick_one" && vs.length === 0) continue;
    const list = out.get(g.productId) ?? [];
    list.push({ id: g.id, name: g.name, kind: g.kind as ChoiceKind, required: g.required, maxLength: g.maxLength, values: vs.map((v) => ({ id: v.id, label: v.label, extraAmount: money(v.extraAmount) })) });
    out.set(g.productId, list);
  }
  return out;
}

export type ResolvedChoices = { choices: OrderLineChoice[] | null; extra: Decimal; key: string | null };

/**
 * Checks the choices of one order line against what is offered to the customer and builds the snapshot. Field
 * errors are keyed `choices.<groupId>` (callers prefix the line). Unknown groups or values are refused (a browser
 * cannot send a value of another product, a retired value or one limited to other customers).
 */
export function resolveLineChoices(groups: OfferedChoiceGroup[] | undefined, input: ChoiceInput | null | undefined): { ok: true; value: ResolvedChoices } | { ok: false; errors: Record<string, string> } {
  const given = Object.fromEntries(Object.entries(input ?? {}).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")) as Record<string, string>;
  const errors: Record<string, string> = {};
  const offered = groups ?? [];
  for (const k of Object.keys(given)) if (!offered.some((g) => g.id === k)) errors[`choices.${k}`] = "This choice is not offered for this product.";
  const choices: OrderLineChoice[] = [];
  let extra = new Decimal(0);
  for (const g of offered) {
    const raw = given[g.id];
    if (raw === undefined) {
      if (g.required) errors[`choices.${g.id}`] = g.kind === "text" ? `Type the ${g.name.toLowerCase()}.` : `Choose the ${g.name.toLowerCase()}.`;
      continue;
    }
    if (g.kind === "pick_one") {
      const v = g.values.find((x) => x.id === raw);
      if (!v) {
        errors[`choices.${g.id}`] = `Choose one of the ${g.name.toLowerCase()} options.`;
        continue;
      }
      choices.push({ groupId: g.id, group: g.name, kind: "pick_one", valueId: v.id, value: v.label, extraAmount: money(v.extraAmount) });
      extra = extra.plus(v.extraAmount);
    } else {
      const text = clean(String(raw));
      if (!text) {
        if (g.required) errors[`choices.${g.id}`] = `Type the ${g.name.toLowerCase()}.`;
        continue;
      }
      if (g.maxLength && text.length > g.maxLength) {
        errors[`choices.${g.id}`] = `At most ${g.maxLength} letters (now ${text.length}).`;
        continue;
      }
      choices.push({ groupId: g.id, group: g.name, kind: "text", valueId: null, value: text, extraAmount: "0.00" });
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!choices.length) return { ok: true, value: { choices: null, extra: new Decimal(0), key: null } };
  const key = choices
    .map((c) => `${c.groupId}=${c.valueId ?? `t:${c.value.toLowerCase()}`}`)
    .sort()
    .join("|");
  return { ok: true, value: { choices, extra, key } };
}

/** "Scent: Lavender · Label: 'For Isla Spa'" (src/lib/choices-words.ts, shared with production and the screens). */
export { choicesWords };

/* ------------------------------------------------------------------ staff view of a product's choices */

async function used(q: DbOrTx, key: "groupId" | "valueId", id: string) {
  const [r] = await q.select({ n: sql<number>`1` }).from(salesOrderLines).where(sql`${salesOrderLines.choices} @> ${JSON.stringify([{ [key]: id }])}::jsonb`).limit(1);
  return !!r;
}

/** The product page's "Choices" (masterdata.product.view). Extra prices need sales.price_list.view (masked). */
export async function productChoices(ctx: AuthContext, productId: string, opts: { includeRetired?: boolean } = {}) {
  ctx.require("masterdata.product.view");
  const p = await loadProduct(db, ctx, productId);
  const groups = await db
    .select()
    .from(productChoiceGroups)
    .where(and(eq(productChoiceGroups.productId, p.id), eq(productChoiceGroups.organizationId, ctx.organizationId), opts.includeRetired ? sql`true` : eq(productChoiceGroups.status, "active")))
    .orderBy(asc(productChoiceGroups.sortOrder), asc(productChoiceGroups.createdAt));
  const values = groups.length
    ? await db
        .select()
        .from(productChoiceValues)
        .where(and(inArray(productChoiceValues.groupId, groups.map((g) => g.id)), opts.includeRetired ? sql`true` : eq(productChoiceValues.status, "active")))
        .orderBy(asc(productChoiceValues.sortOrder), asc(productChoiceValues.createdAt))
    : [];
  const limits = values.length
    ? await db
        .select({ valueId: productChoiceValueCustomers.valueId, id: customers.id, name: customers.name })
        .from(productChoiceValueCustomers)
        .innerJoin(customers, eq(customers.id, productChoiceValueCustomers.customerId))
        .where(inArray(productChoiceValueCustomers.valueId, values.map((v) => v.id)))
        .orderBy(asc(customers.name))
    : [];
  const usedRows = groups.length
    ? await db.execute<{ id: string }>(sql`select distinct x->>'groupId' as id from sales_order_lines l, jsonb_array_elements(l.choices) x where l.choices is not null and x->>'groupId' in (${sql.join(groups.map((g) => sql`${g.id}`), sql`, `)})
                                         union select distinct x->>'valueId' from sales_order_lines l, jsonb_array_elements(l.choices) x where l.choices is not null and x->>'groupId' in (${sql.join(groups.map((g) => sql`${g.id}`), sql`, `)})`)
    : [];
  const usedIds = new Set([...usedRows].map((r) => r.id));
  const prices = canSeePrices(ctx);
  const seeNames = ctx.can("masterdata.customer.view");
  return {
    productId: p.id,
    canEdit: ctx.can("masterdata.product.edit") && p.status !== "discontinued",
    canPrice: ctx.can("sales.price_list.edit"),
    canLimit: ctx.can("sales.product_customer.admin"),
    seesPrices: prices,
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      kind: g.kind as ChoiceKind,
      required: g.required,
      maxLength: g.maxLength,
      status: g.status,
      used: usedIds.has(g.id),
      values: values
        .filter((v) => v.groupId === g.id)
        .map((v) => {
          const names = limits.filter((l) => l.valueId === v.id);
          return {
            id: v.id,
            label: v.label,
            status: v.status,
            used: usedIds.has(v.id),
            ...(prices ? { extraAmount: money(v.extraAmount) } : {}),
            onlyForListedCustomers: v.onlyForListedCustomers,
            customers: seeNames ? names.map((n) => ({ id: n.id, name: n.name })) : [],
            onlyForWords: v.onlyForListedCustomers ? (seeNames ? onlyForWords(names.map((n) => n.name)) : "Only for some customers") : null,
          };
        }),
    })),
  };
}

/** Product ids (of these) that have at least one active choice group: the product list says "Has choices". */
export async function productsWithChoices(ctx: AuthContext, productIds: string[]): Promise<Set<string>> {
  ctx.require("masterdata.product.view");
  const ids = productIds.filter(isUuid);
  if (!ids.length) return new Set();
  const rows = await db.selectDistinct({ id: productChoiceGroups.productId }).from(productChoiceGroups).where(and(eq(productChoiceGroups.organizationId, ctx.organizationId), inArray(productChoiceGroups.productId, ids), eq(productChoiceGroups.status, "active")));
  return new Set(rows.map((r) => r.id));
}

/* ------------------------------------------------------------------ staff commands */

async function loadProduct(q: DbOrTx, ctx: AuthContext, productId: string) {
  if (!isUuid(productId)) throw new DomainError("not_found", "Product not found.");
  const [p] = await q.select().from(products).where(and(eq(products.id, productId), eq(products.organizationId, ctx.organizationId))).limit(1);
  if (!p) throw new DomainError("not_found", "Product not found.");
  return p;
}

async function loadGroup(q: DbOrTx, ctx: AuthContext, groupId: string) {
  if (!isUuid(groupId)) throw new DomainError("not_found", "Choice not found.");
  const [r] = await q
    .select({ g: productChoiceGroups, p: products })
    .from(productChoiceGroups)
    .innerJoin(products, eq(products.id, productChoiceGroups.productId))
    .where(and(eq(productChoiceGroups.id, groupId), eq(productChoiceGroups.organizationId, ctx.organizationId)))
    .for("update", { of: productChoiceGroups })
    .limit(1);
  if (!r) throw new DomainError("not_found", "Choice not found.");
  return r;
}

async function loadValue(q: DbOrTx, ctx: AuthContext, valueId: string) {
  if (!isUuid(valueId)) throw new DomainError("not_found", "Option not found.");
  const [r] = await q
    .select({ v: productChoiceValues, g: productChoiceGroups, p: products })
    .from(productChoiceValues)
    .innerJoin(productChoiceGroups, eq(productChoiceGroups.id, productChoiceValues.groupId))
    .innerJoin(products, eq(products.id, productChoiceGroups.productId))
    .where(and(eq(productChoiceValues.id, valueId), eq(productChoiceValues.organizationId, ctx.organizationId)))
    .for("update", { of: productChoiceValues })
    .limit(1);
  if (!r) throw new DomainError("not_found", "Option not found.");
  return r;
}

function checkName(raw: unknown, field: string, what: string) {
  const v = clean(String(raw ?? ""));
  if (!v) throw new DomainError("validation", `Type the ${what}.`, { field, fieldErrors: { [field]: `Type the ${what}.` } });
  if (v.length > NAME_MAX) throw new DomainError("validation", `At most ${NAME_MAX} letters.`, { field, fieldErrors: { [field]: `At most ${NAME_MAX} letters.` } });
  return v;
}

function checkAmount(raw: unknown, field = "extraAmount") {
  const s = String(raw ?? "").trim() || "0";
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) throw new DomainError("validation", "Extra price in pesos, up to 2 decimals (0 for none).", { field, fieldErrors: { [field]: "Pesos, up to 2 decimals (0 for none)." } });
  return money(s);
}

function checkMaxLength(raw: unknown) {
  const s = String(raw ?? "").trim() || "40";
  if (!/^\d{1,3}$/.test(s) || Number(s) < 1 || Number(s) > 200) throw new DomainError("validation", "Longest text: a number from 1 to 200.", { field: "maxLength", fieldErrors: { maxLength: "A number from 1 to 200." } });
  return Number(s);
}

const dupName = (e: unknown) => e instanceof Error && /product_choice_(groups_active_name|values_active_label)_uq/.test(`${e.message} ${(e as { cause?: { message?: string } }).cause?.message ?? ""}`);

/** Adds a choice group ("Scent", pick one; "Text on the label", typed, max length) to a product. */
export async function addChoiceGroup(ctx: AuthContext, productId: string, input: { name: string; kind: string; required?: boolean; maxLength?: string | number | null }) {
  ctx.require("masterdata.product.edit");
  const name = checkName(input.name, "name", "name of the choice");
  if (input.kind !== "pick_one" && input.kind !== "text") throw new DomainError("validation", "Choose how the customer chooses.", { field: "kind", fieldErrors: { kind: "Choose one." } });
  const maxLength = input.kind === "text" ? checkMaxLength(input.maxLength) : null;
  return db
    .transaction(async (tx) => {
      const p = await loadProduct(tx, ctx, productId);
      if (p.status === "discontinued") throw new DomainError("state", `${p.name} is no longer made.`);
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(productChoiceGroups).where(eq(productChoiceGroups.productId, p.id));
      if (n >= 12) throw new DomainError("validation", "At most 12 choices on one product.", { field: "name" });
      const [g] = await tx.insert(productChoiceGroups).values({ organizationId: ctx.organizationId, productId: p.id, name, kind: input.kind, required: input.required ?? true, maxLength, sortOrder: n, createdBy: ctx.userId, updatedBy: ctx.userId }).returning();
      await audit(tx, ctx, { action: "masterdata.product_choice.group_added", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, after: { groupId: g.id, name, kind: g.kind, required: g.required, maxLength } });
      return g;
    })
    .catch((e) => {
      if (dupName(e)) throw new DomainError("conflict", `This product already has a choice called "${name}".`, { field: "name", fieldErrors: { name: "Already there. Use another name." } });
      throw e;
    });
}

/** Changes a group. The name and kind of a group used on an order never change (retire it and add a new one). */
export async function updateChoiceGroup(ctx: AuthContext, groupId: string, input: { name?: string; required?: boolean; maxLength?: string | number | null }) {
  ctx.require("masterdata.product.edit");
  return db.transaction(async (tx) => {
    const { g, p } = await loadGroup(tx, ctx, groupId);
    if (g.status !== "active") throw new DomainError("state", `"${g.name}" is stopped.`);
    const name = input.name === undefined ? g.name : checkName(input.name, "name", "name of the choice");
    if (name !== g.name && (await used(tx, "groupId", g.id))) throw new DomainError("state", `"${g.name}" is on customer orders, so its name stays. Stop it and add a new choice instead.`, { field: "name", fieldErrors: { name: "Used on orders: the name stays." } });
    const maxLength = g.kind === "text" && input.maxLength !== undefined ? checkMaxLength(input.maxLength) : g.maxLength;
    const required = input.required ?? g.required;
    await tx.update(productChoiceGroups).set({ name, required, maxLength, updatedBy: ctx.userId, updatedAt: new Date() }).where(eq(productChoiceGroups.id, g.id));
    await audit(tx, ctx, { action: "masterdata.product_choice.group_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, before: { groupId: g.id, name: g.name, required: g.required, maxLength: g.maxLength }, after: { groupId: g.id, name, required, maxLength } });
  });
}

/** Stops a group: new orders no longer offer it; orders that have it keep it. */
export async function retireChoiceGroup(ctx: AuthContext, groupId: string, reason: string) {
  ctx.require("masterdata.product.edit");
  const why = clean(reason ?? "");
  if (why.length < 3) throw new DomainError("validation", "Say why it stops.", { field: "reason", fieldErrors: { reason: "Say why (at least 3 letters)." } });
  return db.transaction(async (tx) => {
    const { g, p } = await loadGroup(tx, ctx, groupId);
    if (g.status !== "active") return;
    const now = new Date();
    await tx.update(productChoiceGroups).set({ status: "retired", retiredAt: now, retiredBy: ctx.userId, updatedBy: ctx.userId, updatedAt: now }).where(eq(productChoiceGroups.id, g.id));
    await audit(tx, ctx, { action: "masterdata.product_choice.group_retired", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, reason: why, before: { groupId: g.id, name: g.name, status: "active" }, after: { status: "retired" } });
  });
}

/** Adds an option to a pick-one group. An extra price above 0 needs sales.price_list.edit. */
export async function addChoiceValue(ctx: AuthContext, groupId: string, input: { label: string; extraAmount?: string | null }) {
  ctx.require("masterdata.product.edit");
  const label = checkName(input.label, "label", "option");
  const extraAmount = checkAmount(input.extraAmount);
  if (new Decimal(extraAmount).gt(0)) ctx.require("sales.price_list.edit");
  return db
    .transaction(async (tx) => {
      const { g, p } = await loadGroup(tx, ctx, groupId);
      if (g.status !== "active") throw new DomainError("state", `"${g.name}" is stopped.`);
      if (g.kind !== "pick_one") throw new DomainError("validation", `"${g.name}" is typed by the customer; it has no options.`);
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(productChoiceValues).where(eq(productChoiceValues.groupId, g.id));
      if (n >= 40) throw new DomainError("validation", "At most 40 options in one choice.", { field: "label" });
      const [v] = await tx.insert(productChoiceValues).values({ organizationId: ctx.organizationId, groupId: g.id, label, extraAmount, sortOrder: n, createdBy: ctx.userId, updatedBy: ctx.userId }).returning();
      await audit(tx, ctx, { action: "masterdata.product_choice.value_added", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, after: { groupId: g.id, group: g.name, valueId: v.id, label, extraAmount } });
      return v;
    })
    .catch((e) => {
      if (dupName(e)) throw new DomainError("conflict", `"${label}" is already an option.`, { field: "label", fieldErrors: { label: "Already there." } });
      throw e;
    });
}

/** Renames an option that no order used yet. */
export async function renameChoiceValue(ctx: AuthContext, valueId: string, label: string) {
  ctx.require("masterdata.product.edit");
  const next = checkName(label, "label", "option");
  return db.transaction(async (tx) => {
    const { v, g, p } = await loadValue(tx, ctx, valueId);
    if (v.label === next) return;
    if (await used(tx, "valueId", v.id)) throw new DomainError("state", `"${v.label}" is on customer orders, so its name stays. Stop it and add a new option instead.`, { field: "label", fieldErrors: { label: "Used on orders: the name stays." } });
    await tx.update(productChoiceValues).set({ label: next, updatedBy: ctx.userId, updatedAt: new Date() }).where(eq(productChoiceValues.id, v.id));
    await audit(tx, ctx, { action: "masterdata.product_choice.value_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, before: { valueId: v.id, group: g.name, label: v.label }, after: { label: next } });
  });
}

/** Sets the extra price per piece of an option (sales.price_list.edit). Orders already written keep their price. */
export async function setChoiceValuePrice(ctx: AuthContext, valueId: string, amount: string, reason?: string | null) {
  ctx.require("sales.price_list.edit");
  const extraAmount = checkAmount(amount);
  return db.transaction(async (tx) => {
    const { v, g, p } = await loadValue(tx, ctx, valueId);
    if (new Decimal(v.extraAmount).eq(extraAmount)) return;
    await tx.update(productChoiceValues).set({ extraAmount, updatedBy: ctx.userId, updatedAt: new Date() }).where(eq(productChoiceValues.id, v.id));
    await audit(tx, ctx, { action: "sales.product_choice.price_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, reason: reason?.trim() || null, before: { valueId: v.id, group: g.name, label: v.label, extraAmount: money(v.extraAmount) }, after: { extraAmount } });
  });
}

/** Stops an option; orders that have it keep it. */
export async function retireChoiceValue(ctx: AuthContext, valueId: string, reason: string) {
  ctx.require("masterdata.product.edit");
  const why = clean(reason ?? "");
  if (why.length < 3) throw new DomainError("validation", "Say why it stops.", { field: "reason", fieldErrors: { reason: "Say why (at least 3 letters)." } });
  return db.transaction(async (tx) => {
    const { v, g, p } = await loadValue(tx, ctx, valueId);
    if (v.status !== "active") return;
    const now = new Date();
    await tx.update(productChoiceValues).set({ status: "retired", retiredAt: now, retiredBy: ctx.userId, updatedBy: ctx.userId, updatedAt: now }).where(eq(productChoiceValues.id, v.id));
    await audit(tx, ctx, { action: "masterdata.product_choice.value_retired", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, reason: why, before: { valueId: v.id, group: g.name, label: v.label, status: "active" }, after: { status: "retired" } });
  });
}

/**
 * Limits an option to some customers (`customerIds`), or opens it to every customer again (`null`).
 * sales.product_customer.admin. An empty list = offered to nobody.
 */
export async function setChoiceValueCustomers(ctx: AuthContext, valueId: string, customerIds: string[] | null) {
  ctx.require("sales.product_customer.admin");
  const ids = customerIds === null ? null : [...new Set(customerIds)];
  if (ids && ids.some((id) => !isUuid(id))) throw new DomainError("validation", "Choose customers from the list.", { field: "customerIds" });
  return db.transaction(async (tx) => {
    const { v, g, p } = await loadValue(tx, ctx, valueId);
    const before = await tx.select({ customerId: productChoiceValueCustomers.customerId }).from(productChoiceValueCustomers).where(eq(productChoiceValueCustomers.valueId, v.id));
    if (ids && ids.length) {
      const found = await tx.select({ id: customers.id }).from(customers).where(and(inArray(customers.id, ids), eq(customers.organizationId, ctx.organizationId)));
      if (found.length !== ids.length) throw new DomainError("not_found", "Customer not found.");
    }
    await tx.delete(productChoiceValueCustomers).where(eq(productChoiceValueCustomers.valueId, v.id));
    if (ids && ids.length) await tx.insert(productChoiceValueCustomers).values(ids.map((customerId) => ({ organizationId: ctx.organizationId, valueId: v.id, customerId, createdBy: ctx.userId })));
    await tx.update(productChoiceValues).set({ onlyForListedCustomers: ids !== null, updatedBy: ctx.userId, updatedAt: new Date() }).where(eq(productChoiceValues.id, v.id));
    await audit(tx, ctx, {
      action: "sales.product_choice.customers_changed",
      entityType: "product",
      entityId: p.id,
      entityNumber: p.skuCode,
      siteId: null,
      before: { valueId: v.id, group: g.name, label: v.label, onlyForListedCustomers: v.onlyForListedCustomers, customerIds: before.map((b) => b.customerId) },
      after: { onlyForListedCustomers: ids !== null, customerIds: ids ?? [] },
    });
  });
}

/* ------------------------------------------------------------------ staff order entry */

export type OrderEntryProductExtras = {
  /** "Only for these customers": the customers it is for (null = every customer) and the words. */
  onlyFor: { customerIds: string[]; words: string } | null;
  groups: (Omit<OfferedChoiceGroup, "values"> & { values: { id: string; label: string; extraAmount: string; customerIds: string[] | null }[] })[];
};

/**
 * What the staff order form needs per product (sales.sales_order.create): who may buy it and the choices with the
 * customers each limited option is for, so the form shows only what the chosen customer may pick. The server checks
 * everything again on save (assertProductsForCustomer, resolveLineChoices).
 */
export async function orderEntryProductExtras(ctx: AuthContext, productIds: string[]): Promise<Record<string, OrderEntryProductExtras>> {
  ctx.require("sales.sales_order.create");
  const ids = [...new Set(productIds.filter(isUuid))];
  const out: Record<string, OrderEntryProductExtras> = {};
  if (!ids.length) return out;
  const rules = await productCustomerRules(db, ctx.organizationId, ids);
  const groups = await db
    .select()
    .from(productChoiceGroups)
    .where(and(eq(productChoiceGroups.organizationId, ctx.organizationId), inArray(productChoiceGroups.productId, ids), eq(productChoiceGroups.status, "active")))
    .orderBy(asc(productChoiceGroups.sortOrder), asc(productChoiceGroups.createdAt));
  const values = groups.length
    ? await db.select().from(productChoiceValues).where(and(inArray(productChoiceValues.groupId, groups.map((g) => g.id)), eq(productChoiceValues.status, "active"))).orderBy(asc(productChoiceValues.sortOrder), asc(productChoiceValues.createdAt))
    : [];
  const limited = values.filter((v) => v.onlyForListedCustomers).map((v) => v.id);
  const limits = limited.length ? await db.select().from(productChoiceValueCustomers).where(inArray(productChoiceValueCustomers.valueId, limited)) : [];
  const prices = canSeePrices(ctx);
  for (const id of ids) {
    const rule = rules.get(id);
    const gs = groups.filter((g) => g.productId === id);
    if (!rule && !gs.length) continue;
    out[id] = {
      onlyFor: rule ? { customerIds: [...rule.customerIds], words: onlyForWords(rule.customerNames) } : null,
      groups: gs.map((g) => ({
        id: g.id,
        name: g.name,
        kind: g.kind as ChoiceKind,
        required: g.required,
        maxLength: g.maxLength,
        values: values
          .filter((v) => v.groupId === g.id)
          .map((v) => ({ id: v.id, label: v.label, extraAmount: prices ? money(v.extraAmount) : "0.00", customerIds: v.onlyForListedCustomers ? limits.filter((l) => l.valueId === v.id).map((l) => l.customerId) : null })),
      })),
    };
  }
  return out;
}
