CREATE TABLE "product_request_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_request_checks_status_ck" CHECK ("product_request_checks"."status" in ('open','done','not_needed')),
	CONSTRAINT "product_request_checks_decided_ck" CHECK (("product_request_checks"."status" = 'open') = ("product_request_checks"."decided_by" is null) and ("product_request_checks"."decided_by" is null) = ("product_request_checks"."decided_at" is null)),
	CONSTRAINT "product_request_checks_not_needed_ck" CHECK ("product_request_checks"."status" <> 'not_needed' or length(btrim(coalesce("product_request_checks"."note", ''))) >= 5)
);
--> statement-breakpoint
CREATE TABLE "product_request_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"file_attachment_id" uuid NOT NULL,
	"file_kind" text NOT NULL,
	"uploaded_by_user_id" uuid,
	"uploaded_by_portal_user_id" uuid,
	"visible_to_customer" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_request_files_kind_ck" CHECK ("product_request_files"."file_kind" in ('reference_photo','label_artwork','other')),
	CONSTRAINT "product_request_files_who_ck" CHECK (("product_request_files"."uploaded_by_user_id" is null) <> ("product_request_files"."uploaded_by_portal_user_id" is null)),
	CONSTRAINT "product_request_files_portal_visible_ck" CHECK ("product_request_files"."uploaded_by_portal_user_id" is null or "product_request_files"."visible_to_customer")
);
--> statement-breakpoint
CREATE TABLE "product_request_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"author_user_id" uuid,
	"author_portal_user_id" uuid,
	"body" text NOT NULL,
	"visible_to_customer" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_request_messages_author_ck" CHECK (("product_request_messages"."author_user_id" is null) <> ("product_request_messages"."author_portal_user_id" is null)),
	CONSTRAINT "product_request_messages_portal_visible_ck" CHECK ("product_request_messages"."author_portal_user_id" is null or "product_request_messages"."visible_to_customer"),
	CONSTRAINT "product_request_messages_body_ck" CHECK (length(btrim("product_request_messages"."body")) between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE "product_request_transitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"reason" text,
	"actor_user_id" uuid,
	"actor_portal_user_id" uuid,
	"on_behalf_of_customer" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_request_transitions_actor_ck" CHECK (("product_request_transitions"."actor_user_id" is null) <> ("product_request_transitions"."actor_portal_user_id" is null)),
	CONSTRAINT "product_request_transitions_to_ck" CHECK ("product_request_transitions"."to_status" in ('new','being_looked_at','price_offer_sent','sample_being_made','sample_sent','sample_ok','product_made_ready','done','declined','withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "product_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"request_number" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"portal_tenant_id" uuid,
	"status" text DEFAULT 'new' NOT NULL,
	"product_kind" text NOT NULL,
	"kind_other" text,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"size_packaging" text,
	"wishes" text,
	"qty_pieces" integer NOT NULL,
	"wanted_by" date,
	"target_unit_price" numeric(18, 4),
	"currency" char(3) DEFAULT 'PHP' NOT NULL,
	"origin" text NOT NULL,
	"requested_by_portal_user_id" uuid,
	"channel" text,
	"contact_name" text,
	"created_by" uuid,
	"assigned_to" uuid,
	"offer_unit_price" numeric(18, 4),
	"offer_moq" integer,
	"offer_lead_time_days" integer,
	"offer_note" text,
	"offer_quote_id" uuid,
	"offered_by" uuid,
	"offered_at" timestamp with time zone,
	"sample_round" integer DEFAULT 0 NOT NULL,
	"product_id" uuid,
	"formula_id" uuid,
	"closed_reason" text,
	"idempotency_key" text,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_requests_status_ck" CHECK ("product_requests"."status" in ('new','being_looked_at','price_offer_sent','sample_being_made','sample_sent','sample_ok','product_made_ready','done','declined','withdrawn')),
	CONSTRAINT "product_requests_kind_ck" CHECK ("product_requests"."product_kind" in ('soap','lotion','cream','other') and (("product_requests"."product_kind" = 'other') = ("product_requests"."kind_other" is not null))),
	CONSTRAINT "product_requests_origin_ck" CHECK ("product_requests"."origin" in ('portal','staff')),
	CONSTRAINT "product_requests_who_ck" CHECK (("product_requests"."origin" = 'portal' and "product_requests"."requested_by_portal_user_id" is not null and "product_requests"."portal_tenant_id" is not null and "product_requests"."created_by" is null and "product_requests"."channel" is null)
       or ("product_requests"."origin" = 'staff' and "product_requests"."created_by" is not null and "product_requests"."requested_by_portal_user_id" is null and "product_requests"."channel" in ('phone','email','visit','message','other'))),
	CONSTRAINT "product_requests_qty_ck" CHECK ("product_requests"."qty_pieces" > 0 and "product_requests"."sample_round" >= 0),
	CONSTRAINT "product_requests_target_ck" CHECK ("product_requests"."target_unit_price" is null or "product_requests"."target_unit_price" > 0),
	CONSTRAINT "product_requests_text_ck" CHECK (length(btrim("product_requests"."title")) between 2 and 120 and length(btrim("product_requests"."description")) between 5 and 2000),
	CONSTRAINT "product_requests_offer_ck" CHECK (("product_requests"."offer_unit_price" is null or ("product_requests"."offer_unit_price" > 0 and "product_requests"."offer_moq" >= 1 and "product_requests"."offer_lead_time_days" >= 0 and "product_requests"."offered_by" is not null and "product_requests"."offered_at" is not null))
       and ("product_requests"."status" not in ('price_offer_sent','sample_being_made','sample_sent','sample_ok','product_made_ready','done') or "product_requests"."offer_unit_price" is not null)),
	CONSTRAINT "product_requests_product_ck" CHECK ("product_requests"."status" not in ('product_made_ready', 'done') or "product_requests"."product_id" is not null),
	CONSTRAINT "product_requests_closed_ck" CHECK ("product_requests"."status" <> 'declined' or length(btrim(coalesce("product_requests"."closed_reason", ''))) >= 5)
);
--> statement-breakpoint
ALTER TABLE "product_request_checks" ADD CONSTRAINT "product_request_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_checks" ADD CONSTRAINT "product_request_checks_request_id_product_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."product_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_checks" ADD CONSTRAINT "product_request_checks_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_files" ADD CONSTRAINT "product_request_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_files" ADD CONSTRAINT "product_request_files_request_id_product_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."product_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_files" ADD CONSTRAINT "product_request_files_file_attachment_id_file_attachments_id_fk" FOREIGN KEY ("file_attachment_id") REFERENCES "public"."file_attachments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_files" ADD CONSTRAINT "product_request_files_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_files" ADD CONSTRAINT "product_request_files_uploaded_by_portal_user_id_portal_users_id_fk" FOREIGN KEY ("uploaded_by_portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_messages" ADD CONSTRAINT "product_request_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_messages" ADD CONSTRAINT "product_request_messages_request_id_product_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."product_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_messages" ADD CONSTRAINT "product_request_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_messages" ADD CONSTRAINT "product_request_messages_author_portal_user_id_portal_users_id_fk" FOREIGN KEY ("author_portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_transitions" ADD CONSTRAINT "product_request_transitions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_transitions" ADD CONSTRAINT "product_request_transitions_request_id_product_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."product_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_transitions" ADD CONSTRAINT "product_request_transitions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_request_transitions" ADD CONSTRAINT "product_request_transitions_actor_portal_user_id_portal_users_id_fk" FOREIGN KEY ("actor_portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_portal_tenant_id_customer_portal_tenants_id_fk" FOREIGN KEY ("portal_tenant_id") REFERENCES "public"."customer_portal_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_requested_by_portal_user_id_portal_users_id_fk" FOREIGN KEY ("requested_by_portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_offer_quote_id_quotes_id_fk" FOREIGN KEY ("offer_quote_id") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_offered_by_users_id_fk" FOREIGN KEY ("offered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_requests" ADD CONSTRAINT "product_requests_formula_id_formulas_id_fk" FOREIGN KEY ("formula_id") REFERENCES "public"."formulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_request_checks_line_uq" ON "product_request_checks" USING btree ("request_id","line_no");--> statement-breakpoint
CREATE UNIQUE INDEX "product_request_checks_code_uq" ON "product_request_checks" USING btree ("request_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "product_request_files_attachment_uq" ON "product_request_files" USING btree ("file_attachment_id");--> statement-breakpoint
CREATE INDEX "product_request_files_request_idx" ON "product_request_files" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "product_request_messages_request_idx" ON "product_request_messages" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "product_request_transitions_request_idx" ON "product_request_transitions" USING btree ("request_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "product_requests_org_number_uq" ON "product_requests" USING btree ("organization_id","request_number");--> statement-breakpoint
CREATE UNIQUE INDEX "product_requests_org_idem_uq" ON "product_requests" USING btree ("organization_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "product_requests_site_status_idx" ON "product_requests" USING btree ("site_id","status");--> statement-breakpoint
CREATE INDEX "product_requests_customer_idx" ON "product_requests" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "product_requests_portal_user_idx" ON "product_requests" USING btree ("requested_by_portal_user_id");--> statement-breakpoint
CREATE INDEX "product_requests_product_idx" ON "product_requests" USING btree ("product_id");