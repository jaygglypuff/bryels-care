import { sql } from "drizzle-orm";
import { boolean, check, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { MONEY, createdAt, id, updatedAt } from "./_common";
import { organizations, users } from "./identity";
import { customers, products } from "./masterdata";

/**
 * ADR-144 (owner 2026-11-30): customer-only products and products with choices. Organization-level master data
 * (products and customers have no site); every read is scoped by `organization_id` and, in the portal, by the
 * tenant's customer. docs/data-model.md §3.7c.
 *
 * - `products.only_for_listed_customers` (masterdata.ts) switches a product to "Only for these customers"; the
 *   customers are the rows of `product_customers`. Switched on with no row = sold to nobody.
 * - `product_choice_groups` / `product_choice_values`: what a customer chooses on an order line (Scent, Label
 *   text …). A group or value that an order line used is never renamed or deleted (the line keeps a snapshot);
 *   it is retired and a new one is added.
 * - `product_choice_value_customers`: a value "only for these customers" (same rule as the product).
 */

export const CHOICE_GROUP_KINDS = ["pick_one", "text"] as const;
export const CHOICE_STATUSES = ["active", "retired"] as const;
const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(","));

export const productCustomers = pgTable(
  "product_customers",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    customerId: uuid("customer_id").notNull().references(() => customers.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("product_customers_uq").on(t.productId, t.customerId), index("product_customers_customer_idx").on(t.customerId)],
);

export const productChoiceGroups = pgTable(
  "product_choice_groups",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    /** What the customer reads ("Scent", "Text on the label"). */
    name: text("name").notNull(),
    /** pick_one = choose one of the values; text = the customer types it (max_length). */
    kind: text("kind").notNull().default("pick_one"),
    required: boolean("required").notNull().default(true),
    maxLength: integer("max_length"),
    sortOrder: integer("sort_order").notNull().default(0),
    status: text("status").notNull().default("active"),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    retiredBy: uuid("retired_by").references(() => users.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("product_choice_groups_product_idx").on(t.productId),
    uniqueIndex("product_choice_groups_active_name_uq").on(t.productId, sql`lower(${t.name})`).where(sql`${t.status} = 'active'`),
    check("product_choice_groups_kind_ck", sql`${t.kind} in (${inList(CHOICE_GROUP_KINDS)})`),
    check("product_choice_groups_status_ck", sql`${t.status} in (${inList(CHOICE_STATUSES)})`),
    check("product_choice_groups_text_ck", sql`(${t.kind} = 'text') = (${t.maxLength} is not null) and (${t.maxLength} is null or ${t.maxLength} between 1 and 200)`),
    check("product_choice_groups_name_ck", sql`length(trim(${t.name})) between 1 and 60`),
    check("product_choice_groups_retired_ck", sql`(${t.status} = 'retired') = (${t.retiredAt} is not null)`),
  ],
);

export const productChoiceValues = pgTable(
  "product_choice_values",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    groupId: uuid("group_id").notNull().references(() => productChoiceGroups.id),
    label: text("label").notNull(),
    /** Extra price per piece added to the resolved price (money; changes need sales.price_list.edit, audited). */
    extraAmount: numeric("extra_amount", MONEY).notNull().default("0"),
    onlyForListedCustomers: boolean("only_for_listed_customers").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    status: text("status").notNull().default("active"),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    retiredBy: uuid("retired_by").references(() => users.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("product_choice_values_group_idx").on(t.groupId),
    uniqueIndex("product_choice_values_active_label_uq").on(t.groupId, sql`lower(${t.label})`).where(sql`${t.status} = 'active'`),
    check("product_choice_values_amount_ck", sql`${t.extraAmount} >= 0`),
    check("product_choice_values_status_ck", sql`${t.status} in (${inList(CHOICE_STATUSES)})`),
    check("product_choice_values_label_ck", sql`length(trim(${t.label})) between 1 and 60`),
    check("product_choice_values_retired_ck", sql`(${t.status} = 'retired') = (${t.retiredAt} is not null)`),
  ],
);

export const productChoiceValueCustomers = pgTable(
  "product_choice_value_customers",
  {
    id: id(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id),
    valueId: uuid("value_id").notNull().references(() => productChoiceValues.id),
    customerId: uuid("customer_id").notNull().references(() => customers.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("product_choice_value_customers_uq").on(t.valueId, t.customerId), index("product_choice_value_customers_customer_idx").on(t.customerId)],
);
