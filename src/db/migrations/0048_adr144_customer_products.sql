CREATE TABLE "product_choice_groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'pick_one' NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"max_length" integer,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" uuid,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_choice_groups_kind_ck" CHECK ("product_choice_groups"."kind" in ('pick_one','text')),
	CONSTRAINT "product_choice_groups_status_ck" CHECK ("product_choice_groups"."status" in ('active','retired')),
	CONSTRAINT "product_choice_groups_text_ck" CHECK (("product_choice_groups"."kind" = 'text') = ("product_choice_groups"."max_length" is not null) and ("product_choice_groups"."max_length" is null or "product_choice_groups"."max_length" between 1 and 200)),
	CONSTRAINT "product_choice_groups_name_ck" CHECK (length(trim("product_choice_groups"."name")) between 1 and 60),
	CONSTRAINT "product_choice_groups_retired_ck" CHECK (("product_choice_groups"."status" = 'retired') = ("product_choice_groups"."retired_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "product_choice_value_customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"value_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_choice_values" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"label" text NOT NULL,
	"extra_amount" numeric(18, 4) DEFAULT '0' NOT NULL,
	"only_for_listed_customers" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" uuid,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_choice_values_amount_ck" CHECK ("product_choice_values"."extra_amount" >= 0),
	CONSTRAINT "product_choice_values_status_ck" CHECK ("product_choice_values"."status" in ('active','retired')),
	CONSTRAINT "product_choice_values_label_ck" CHECK (length(trim("product_choice_values"."label")) between 1 and 60),
	CONSTRAINT "product_choice_values_retired_ck" CHECK (("product_choice_values"."status" = 'retired') = ("product_choice_values"."retired_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "product_customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "only_for_listed_customers" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD COLUMN "choices" jsonb;--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD COLUMN "choices_extra_amount" numeric(18, 4) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD COLUMN "choices_key" text;--> statement-breakpoint
ALTER TABLE "work_orders" ADD COLUMN "sales_order_line_id" uuid;--> statement-breakpoint
ALTER TABLE "product_choice_groups" ADD CONSTRAINT "product_choice_groups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_groups" ADD CONSTRAINT "product_choice_groups_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_groups" ADD CONSTRAINT "product_choice_groups_retired_by_users_id_fk" FOREIGN KEY ("retired_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_groups" ADD CONSTRAINT "product_choice_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_groups" ADD CONSTRAINT "product_choice_groups_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_value_customers" ADD CONSTRAINT "product_choice_value_customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_value_customers" ADD CONSTRAINT "product_choice_value_customers_value_id_product_choice_values_id_fk" FOREIGN KEY ("value_id") REFERENCES "public"."product_choice_values"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_value_customers" ADD CONSTRAINT "product_choice_value_customers_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_value_customers" ADD CONSTRAINT "product_choice_value_customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_values" ADD CONSTRAINT "product_choice_values_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_values" ADD CONSTRAINT "product_choice_values_group_id_product_choice_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."product_choice_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_values" ADD CONSTRAINT "product_choice_values_retired_by_users_id_fk" FOREIGN KEY ("retired_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_values" ADD CONSTRAINT "product_choice_values_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_choice_values" ADD CONSTRAINT "product_choice_values_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customers" ADD CONSTRAINT "product_customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customers" ADD CONSTRAINT "product_customers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customers" ADD CONSTRAINT "product_customers_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_customers" ADD CONSTRAINT "product_customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_choice_groups_product_idx" ON "product_choice_groups" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_choice_groups_active_name_uq" ON "product_choice_groups" USING btree ("product_id",lower("name")) WHERE "product_choice_groups"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "product_choice_value_customers_uq" ON "product_choice_value_customers" USING btree ("value_id","customer_id");--> statement-breakpoint
CREATE INDEX "product_choice_value_customers_customer_idx" ON "product_choice_value_customers" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "product_choice_values_group_idx" ON "product_choice_values" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_choice_values_active_label_uq" ON "product_choice_values" USING btree ("group_id",lower("label")) WHERE "product_choice_values"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "product_customers_uq" ON "product_customers" USING btree ("product_id","customer_id");--> statement-breakpoint
CREATE INDEX "product_customers_customer_idx" ON "product_customers" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_sales_order_line_id_sales_order_lines_id_fk" FOREIGN KEY ("sales_order_line_id") REFERENCES "public"."sales_order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_order_lines_choices_gin" ON "sales_order_lines" USING gin ("choices" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "work_orders_sales_line_idx" ON "work_orders" USING btree ("sales_order_line_id");--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_choices_ck" CHECK (("sales_order_lines"."choices" is null) = ("sales_order_lines"."choices_key" is null) and "sales_order_lines"."choices_extra_amount" >= 0);--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "ck_work_orders_sales_line" CHECK ("work_orders"."sales_order_line_id" is null or "work_orders"."sales_order_id" is not null);