import "server-only";
import { and, asc, eq, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db/client";
import { customers, priceListLines, priceLists, productCustomers, products, quoteLines, quotes, salesOrderLines, salesOrders } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import { audit } from "@/lib/audit";
import { DomainError } from "@/lib/errors";
import { isUuid } from "./crm-support";

/**
 * ADR-144 §1 "Only for these customers" (owner 2026-11-30). A product with `only_for_listed_customers` is sold only to
 * the customers in `product_customers` (switched on with nobody listed = sold to nobody, so removing the last customer
 * never opens it to everyone). Enforced here for every staff document that adds a product for a customer (customer
 * order, price offer, customer price list) and by the portal catalogue (`allowedProductIds`), so a portal order by
 * product id is refused too. Existing documents are never changed; the product page lists them as a warning.
 *
 * Changes need `sales.product_customer.admin` (S); each add, remove and switch is an audit event on the product.
 * Products and customers are organization records: every query is scoped by the caller's organization.
 */

export type ProductCustomerRule = { only: boolean; customerIds: Set<string>; customerNames: string[] };

/** "Only for Isla Spa Supplies", "Only for Isla Spa Supplies and Luntian", "Only for 3 customers", "Only for: nobody yet". */
export function onlyForWords(names: string[]): string {
  if (names.length === 0) return "Only for: nobody yet";
  if (names.length === 1) return `Only for ${names[0]}`;
  if (names.length === 2) return `Only for ${names[0]} and ${names[1]}`;
  return `Only for ${names.length} customers`;
}

/** The rules of these products (products that are open to all are absent from the map). */
export async function productCustomerRules(q: DbOrTx, organizationId: string, productIds: string[]): Promise<Map<string, ProductCustomerRule>> {
  const ids = [...new Set(productIds.filter(isUuid))];
  const out = new Map<string, ProductCustomerRule>();
  if (!ids.length) return out;
  const only = await q
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.organizationId, organizationId), inArray(products.id, ids), eq(products.onlyForListedCustomers, true)));
  if (!only.length) return out;
  for (const p of only) out.set(p.id, { only: true, customerIds: new Set(), customerNames: [] });
  const rows = await q
    .select({ productId: productCustomers.productId, customerId: productCustomers.customerId, name: customers.name })
    .from(productCustomers)
    .innerJoin(customers, eq(customers.id, productCustomers.customerId))
    .where(and(eq(productCustomers.organizationId, organizationId), inArray(productCustomers.productId, only.map((p) => p.id))))
    .orderBy(asc(customers.name));
  for (const r of rows) {
    const rule = out.get(r.productId)!;
    rule.customerIds.add(r.customerId);
    rule.customerNames.push(r.name);
  }
  return out;
}

/** Whether a customer may buy a product under its rule (no rule = everyone). */
export const mayBuy = (rule: ProductCustomerRule | undefined, customerId: string) => !rule || rule.customerIds.has(customerId);

/**
 * Refuses products that are only for other customers (staff documents). The message names the customers the product
 * is for, so the sales person knows why ("Only for Isla Spa Supplies: Spa Body Oil."). Field errors per line index.
 */
export async function assertProductsForCustomer(q: DbOrTx, organizationId: string, customerId: string, lines: { productId: string }[]) {
  const rules = await productCustomerRules(q, organizationId, lines.map((l) => l.productId));
  if (!rules.size) return;
  const names = new Map((await q.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, [...rules.keys()]))).map((p) => [p.id, p.name]));
  const fieldErrors: Record<string, string> = {};
  const msgs: string[] = [];
  lines.forEach((l, i) => {
    const rule = rules.get(l.productId);
    if (mayBuy(rule, customerId)) return;
    const msg = `${onlyForWords(rule!.customerNames)}: ${names.get(l.productId) ?? "this product"} cannot be sold to this customer.`;
    fieldErrors[`lines.${i}.productId`] = msg;
    msgs.push(msg);
  });
  if (msgs.length) throw new DomainError("validation", msgs.join(" "), { fieldErrors, code: "PRODUCT_ONLY_FOR_OTHERS" });
}

/** The product ids of this organization a customer may NOT buy (for catalogue and option lists). */
export async function productsNotForCustomer(q: DbOrTx, organizationId: string, customerId: string): Promise<Set<string>> {
  const rows = await q
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.organizationId, organizationId),
        eq(products.onlyForListedCustomers, true),
        sql`not exists (select 1 from ${productCustomers} pc where pc.product_id = ${products.id} and pc.customer_id = ${customerId})`,
      ),
    );
  return new Set(rows.map((r) => r.id));
}

async function loadProduct(q: DbOrTx, ctx: AuthContext, productId: string, lock = false) {
  if (!isUuid(productId)) throw new DomainError("not_found", "Product not found.");
  const base = q.select().from(products).where(and(eq(products.id, productId), eq(products.organizationId, ctx.organizationId))).limit(1);
  const [p] = lock ? await base.for("update") : await base;
  if (!p) throw new DomainError("not_found", "Product not found.");
  return p;
}

async function loadCustomer(q: DbOrTx, ctx: AuthContext, customerId: string) {
  if (!isUuid(customerId)) throw new DomainError("not_found", "Customer not found.");
  const [c] = await q.select({ id: customers.id, name: customers.name, code: customers.code }).from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, ctx.organizationId))).limit(1);
  if (!c) throw new DomainError("not_found", "Customer not found.");
  return c;
}

/** Adds a customer to a product's list and switches the product to "Only for these customers" (idempotent per pair). */
export async function addProductCustomer(ctx: AuthContext, productId: string, customerId: string) {
  ctx.require("sales.product_customer.admin");
  return db.transaction(async (tx) => {
    const p = await loadProduct(tx, ctx, productId, true);
    const c = await loadCustomer(tx, ctx, customerId);
    const inserted = await tx.insert(productCustomers).values({ organizationId: ctx.organizationId, productId: p.id, customerId: c.id, createdBy: ctx.userId }).onConflictDoNothing().returning({ id: productCustomers.id });
    if (!p.onlyForListedCustomers) {
      await tx.update(products).set({ onlyForListedCustomers: true }).where(eq(products.id, p.id));
      await audit(tx, ctx, { action: "sales.product_customer.mode_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, before: { onlyForListedCustomers: false }, after: { onlyForListedCustomers: true } });
    }
    if (inserted.length) {
      await audit(tx, ctx, { action: "sales.product_customer.added", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, after: { customerId: c.id, customerName: c.name } });
    }
    return { added: inserted.length > 0 };
  });
}

/** Takes a customer off a product's list (reason kept in the audit). The product stays "only for" the others. */
export async function removeProductCustomer(ctx: AuthContext, productId: string, customerId: string, reason?: string | null) {
  ctx.require("sales.product_customer.admin");
  return db.transaction(async (tx) => {
    const p = await loadProduct(tx, ctx, productId, true);
    const c = await loadCustomer(tx, ctx, customerId);
    const removed = await tx.delete(productCustomers).where(and(eq(productCustomers.productId, p.id), eq(productCustomers.customerId, c.id))).returning();
    if (!removed.length) throw new DomainError("not_found", `${c.name} is not on the list of ${p.name}.`);
    await audit(tx, ctx, { action: "sales.product_customer.removed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, reason: reason?.trim() || null, before: { customerId: c.id, customerName: c.name, addedAt: removed[0].createdAt }, after: null });
    return { removed: true };
  });
}

/** Switches "Only for these customers" on or off. Off (everyone may buy it again) needs a reason; the list is kept. */
export async function setProductOnlyForCustomers(ctx: AuthContext, productId: string, on: boolean, reason?: string | null) {
  ctx.require("sales.product_customer.admin");
  const why = reason?.trim() ?? "";
  if (!on && why.length < 3) throw new DomainError("validation", "Say why every customer may buy it again.", { field: "reason", fieldErrors: { reason: "Say why (at least 3 letters)." } });
  return db.transaction(async (tx) => {
    const p = await loadProduct(tx, ctx, productId, true);
    if (p.onlyForListedCustomers === on) return { changed: false };
    await tx.update(products).set({ onlyForListedCustomers: on }).where(eq(products.id, p.id));
    await audit(tx, ctx, { action: "sales.product_customer.mode_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, reason: why || null, before: { onlyForListedCustomers: p.onlyForListedCustomers }, after: { onlyForListedCustomers: on } });
    return { changed: true };
  });
}

export type OpenDocumentOfOther = { kind: "customer_order" | "price_offer" | "price_list"; id: string; number: string; customerName: string; status: string };

/**
 * The product page's "Who can buy it" (masterdata.product.view): the rule, the customers (names need
 * masterdata.customer.view; otherwise only the count) and the open documents of other customers that still carry
 * the product (not changed; shown as a warning). Documents are listed at the caller's sites only (price lists are
 * organization records and need sales.price_list.view).
 */
export async function productCustomerView(ctx: AuthContext, productId: string) {
  ctx.require("masterdata.product.view");
  const p = await loadProduct(db, ctx, productId);
  const listed = await db
    .select({ id: customers.id, name: customers.name, code: customers.code })
    .from(productCustomers)
    .innerJoin(customers, eq(customers.id, productCustomers.customerId))
    .where(and(eq(productCustomers.organizationId, ctx.organizationId), eq(productCustomers.productId, p.id)))
    .orderBy(asc(customers.name));
  const seeNames = ctx.can("masterdata.customer.view");
  const listedIds = listed.map((c) => c.id);
  const otherCustomersOpen: OpenDocumentOfOther[] = [];
  if (p.onlyForListedCustomers) {
    const notListed = (col: Parameters<typeof notInArray>[0]) => (listedIds.length ? notInArray(col, listedIds) : sql`true`);
    if (ctx.can("sales.sales_order.view") && ctx.allowedSiteIds.length) {
      const rows = await db
        .selectDistinct({ id: salesOrders.id, number: salesOrders.orderNumber, status: salesOrders.status, customerName: customers.name })
        .from(salesOrderLines)
        .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.salesOrderId))
        .innerJoin(customers, eq(customers.id, salesOrders.customerId))
        .where(
          and(
            eq(salesOrderLines.productId, p.id),
            eq(salesOrders.organizationId, ctx.organizationId),
            inArray(salesOrders.siteId, ctx.allowedSiteIds),
            notInArray(salesOrders.status, ["shipped", "invoiced", "closed", "cancelled"]),
            notListed(salesOrders.customerId),
          ),
        );
      for (const r of rows) otherCustomersOpen.push({ kind: "customer_order", id: r.id, number: r.number, customerName: r.customerName, status: r.status });
    }
    if (ctx.can("sales.quote.view") && ctx.allowedSiteIds.length) {
      const rows = await db
        .selectDistinct({ id: quotes.id, number: quotes.quoteNumber, status: quotes.status, customerName: customers.name })
        .from(quoteLines)
        .innerJoin(quotes, eq(quotes.id, quoteLines.quoteId))
        .innerJoin(customers, eq(customers.id, quotes.customerId))
        .where(and(eq(quoteLines.productId, p.id), eq(quotes.organizationId, ctx.organizationId), inArray(quotes.siteId, ctx.allowedSiteIds), inArray(quotes.status, ["draft", "pending_approval", "sent", "accepted"]), notListed(quotes.customerId)));
      for (const r of rows) otherCustomersOpen.push({ kind: "price_offer", id: r.id, number: r.number, customerName: r.customerName, status: r.status });
    }
    if (ctx.can("sales.price_list.view")) {
      const rows = await db
        .selectDistinct({ id: priceLists.id, code: priceLists.code, version: priceLists.versionNo, status: priceLists.status, customerName: customers.name })
        .from(priceListLines)
        .innerJoin(priceLists, eq(priceLists.id, priceListLines.priceListId))
        .innerJoin(customers, eq(customers.id, priceLists.customerId))
        .where(
          and(
            eq(priceListLines.productId, p.id),
            eq(priceLists.organizationId, ctx.organizationId),
            eq(priceLists.partyKind, "customer"),
            or(inArray(priceLists.status, ["draft", "pending_approval"]), and(eq(priceLists.status, "approved"), sql`(${priceLists.effectiveTo} is null or ${priceLists.effectiveTo} > current_date)`)),
            notListed(priceLists.customerId),
          ),
        );
      for (const r of rows) otherCustomersOpen.push({ kind: "price_list", id: r.id, number: `${r.code} v${r.version}`, customerName: r.customerName, status: r.status });
    }
  }
  const names = listed.map((c) => c.name);
  return {
    productId: p.id,
    only: p.onlyForListedCustomers,
    customers: seeNames ? listed : listed.map((c) => ({ id: c.id, name: "A customer", code: "" })),
    words: p.onlyForListedCustomers ? (seeNames ? onlyForWords(names) : names.length ? `Only for ${names.length === 1 ? "one customer" : `${names.length} customers`}` : "Only for: nobody yet") : "Every customer",
    otherCustomersOpen: seeNames ? otherCustomersOpen : [],
    canChange: ctx.can("sales.product_customer.admin"),
  };
}

/** "Only for: …" words of many products at once (product list). Missing = every customer. */
export async function onlyForWordsOf(ctx: AuthContext, productIds: string[]): Promise<Map<string, string>> {
  ctx.require("masterdata.product.view");
  const rules = await productCustomerRules(db, ctx.organizationId, productIds);
  const seeNames = ctx.can("masterdata.customer.view");
  return new Map([...rules].map(([id, r]) => [id, seeNames || !r.customerNames.length ? onlyForWords(r.customerNames) : `Only for ${r.customerNames.length === 1 ? "one customer" : `${r.customerNames.length} customers`}`]));
}

/** The customer page's "Products only for this customer" (masterdata.customer.view + masterdata.product.view). */
export async function customerOnlyProducts(ctx: AuthContext, customerId: string) {
  ctx.require("masterdata.customer.view");
  ctx.require("masterdata.product.view");
  const c = await loadCustomer(db, ctx, customerId);
  const rows = await db
    .select({ id: products.id, sku: products.skuCode, name: products.name, status: products.status })
    .from(productCustomers)
    .innerJoin(products, eq(products.id, productCustomers.productId))
    .where(and(eq(productCustomers.organizationId, ctx.organizationId), eq(productCustomers.customerId, c.id), eq(products.onlyForListedCustomers, true), ne(products.status, "discontinued")))
    .orderBy(asc(products.name));
  const rules = await productCustomerRules(db, ctx.organizationId, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, alsoFor: (rules.get(r.id)?.customerNames ?? []).filter((n) => n !== c.name) }));
}

/** Customers to choose from when adding one to a product (not already listed). */
export async function productCustomerOptions(ctx: AuthContext, productId: string) {
  ctx.require("sales.product_customer.admin");
  const p = await loadProduct(db, ctx, productId);
  return db
    .select({ id: customers.id, name: customers.name, code: customers.code })
    .from(customers)
    .where(and(eq(customers.organizationId, ctx.organizationId), ne(customers.status, "inactive"), sql`not exists (select 1 from ${productCustomers} pc where pc.product_id = ${p.id} and pc.customer_id = ${customers.id})`))
    .orderBy(asc(customers.name));
}

/** Every customer that is not inactive (for "only for these customers" on a choice option; sales.product_customer.admin). */
export async function productCustomerChoices(ctx: AuthContext) {
  ctx.require("sales.product_customer.admin");
  return db.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.organizationId, ctx.organizationId), ne(customers.status, "inactive"))).orderBy(asc(customers.name));
}

/**
 * ADR-144 × ADR-145: a product made for one customer's new product request is "Only for" that customer from the start
 * (the person making it holds masterdata.product.create and the request; no extra permission is asked, because nothing
 * is opened to anyone). Runs in the caller's transaction; audited on the product with `via: product_request`. Sales can
 * add customers or sell it to everyone later on the product page (sales.product_customer.admin).
 */
export async function restrictNewProductToCustomerInTx(tx: Tx, ctx: AuthContext, productId: string, customerId: string, via: { requestId: string; requestNumber: string }) {
  const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.organizationId, ctx.organizationId))).for("update").limit(1);
  if (!p) throw new DomainError("not_found", "Product not found.");
  const [c] = await tx.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, ctx.organizationId))).limit(1);
  if (!c) throw new DomainError("not_found", "Customer not found.");
  await tx.update(products).set({ onlyForListedCustomers: true }).where(eq(products.id, p.id));
  await tx.insert(productCustomers).values({ organizationId: ctx.organizationId, productId: p.id, customerId: c.id, createdBy: ctx.userId }).onConflictDoNothing();
  const after = { via: "product_request", requestId: via.requestId, requestNumber: via.requestNumber };
  await audit(tx, ctx, { action: "sales.product_customer.mode_changed", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, before: { onlyForListedCustomers: false }, after: { onlyForListedCustomers: true, ...after } });
  await audit(tx, ctx, { action: "sales.product_customer.added", entityType: "product", entityId: p.id, entityNumber: p.skuCode, siteId: null, after: { customerId: c.id, customerName: c.name, ...after } });
}
