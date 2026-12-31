CREATE TABLE "rsl"."rsl_brands" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"default_gst_rate" numeric(5, 2),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_item_aliases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"supplier_id" uuid,
	"alias" text NOT NULL,
	"alias_normalized" text NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_item_aliases_org_supplier_alias" UNIQUE NULLS NOT DISTINCT("org_id","supplier_id","alias_normalized"),
	CONSTRAINT "rsl_ck_item_aliases_source" CHECK ("rsl"."rsl_item_aliases"."source" in ('manual', 'purchase', 'import'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_item_groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"brand_id" uuid,
	"category_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_item_price_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid,
	"item_id" uuid NOT NULL,
	"price_type" text NOT NULL,
	"old_value" numeric(18, 6),
	"new_value" numeric(18, 6) NOT NULL,
	"effective_date" date NOT NULL,
	"source_doc_type" text,
	"source_doc_id" uuid,
	"supplier_id" uuid,
	"source" text NOT NULL,
	"changed_by" uuid,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_ck_item_price_history_price_type" CHECK ("rsl"."rsl_item_price_history"."price_type" in ('mrp', 'selling', 'purchase')),
	CONSTRAINT "rsl_ck_item_price_history_source" CHECK ("rsl"."rsl_item_price_history"."source" in ('manual', 'purchase_post', 'legacy_import')),
	CONSTRAINT "rsl_ck_item_price_history_entry_visibility" CHECK ("rsl"."rsl_item_price_history"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_item_unit_conversions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"factor_to_base" numeric(14, 6) NOT NULL,
	"is_purchase_default" boolean DEFAULT false NOT NULL,
	"is_sale_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "rsl_uq_item_unit_conversions_item_unit" UNIQUE("item_id","unit_id"),
	CONSTRAINT "rsl_ck_item_unit_conversions_factor" CHECK ("rsl"."rsl_item_unit_conversions"."factor_to_base" > 0)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"brand_id" uuid,
	"category_id" uuid,
	"item_group_id" uuid,
	"shade" text,
	"pack_size" numeric(14, 3),
	"pack_unit_id" uuid,
	"base_unit_id" uuid NOT NULL,
	"hsn_code" text,
	"gst_rate" numeric(5, 2) NOT NULL,
	"mrp" numeric(14, 2),
	"track_stock" boolean DEFAULT true NOT NULL,
	"base_unit_locked" boolean DEFAULT false NOT NULL,
	"description" text,
	"image_media_id" uuid,
	"barcode" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"search_text" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_items_org_sku" UNIQUE("org_id","sku"),
	CONSTRAINT "rsl_ck_items_pack_size" CHECK ("rsl"."rsl_items"."pack_size" is null or "rsl"."rsl_items"."pack_size" > 0),
	CONSTRAINT "rsl_ck_items_gst_rate" CHECK ("rsl"."rsl_items"."gst_rate" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_store_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"selling_price" numeric(18, 6),
	"price_includes_tax" boolean DEFAULT true NOT NULL,
	"min_selling_price" numeric(18, 6),
	"reorder_level" numeric(14, 3),
	"reorder_qty" numeric(14, 3),
	"rack_location" text,
	"is_listed" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_store_items_store_item" UNIQUE("store_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_units" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"allows_decimal" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_units_org_code" UNIQUE NULLS NOT DISTINCT("org_id","code")
);
--> statement-breakpoint
ALTER TABLE "rsl"."rsl_brands" ADD CONSTRAINT "rsl_brands_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_categories" ADD CONSTRAINT "rsl_categories_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_categories" ADD CONSTRAINT "rsl_categories_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "rsl"."rsl_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_aliases" ADD CONSTRAINT "rsl_item_aliases_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_aliases" ADD CONSTRAINT "rsl_item_aliases_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_groups" ADD CONSTRAINT "rsl_item_groups_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_groups" ADD CONSTRAINT "rsl_item_groups_brand_id_rsl_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "rsl"."rsl_brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_groups" ADD CONSTRAINT "rsl_item_groups_category_id_rsl_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "rsl"."rsl_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_price_history" ADD CONSTRAINT "rsl_item_price_history_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_price_history" ADD CONSTRAINT "rsl_item_price_history_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_price_history" ADD CONSTRAINT "rsl_item_price_history_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_unit_conversions" ADD CONSTRAINT "rsl_item_unit_conversions_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_item_unit_conversions" ADD CONSTRAINT "rsl_item_unit_conversions_unit_id_rsl_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "rsl"."rsl_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_brand_id_rsl_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "rsl"."rsl_brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_category_id_rsl_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "rsl"."rsl_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_item_group_id_rsl_item_groups_id_fk" FOREIGN KEY ("item_group_id") REFERENCES "rsl"."rsl_item_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_pack_unit_id_rsl_units_id_fk" FOREIGN KEY ("pack_unit_id") REFERENCES "rsl"."rsl_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_items" ADD CONSTRAINT "rsl_items_base_unit_id_rsl_units_id_fk" FOREIGN KEY ("base_unit_id") REFERENCES "rsl"."rsl_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_store_items" ADD CONSTRAINT "rsl_store_items_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_store_items" ADD CONSTRAINT "rsl_store_items_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_store_items" ADD CONSTRAINT "rsl_store_items_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_units" ADD CONSTRAINT "rsl_units_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_brands_org_name" ON "rsl"."rsl_brands" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_categories_org_parent_name" ON "rsl"."rsl_categories" USING btree ("org_id",coalesce("parent_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("name"));--> statement-breakpoint
CREATE INDEX "rsl_idx_item_aliases_item_id" ON "rsl"."rsl_item_aliases" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_item_aliases_trgm" ON "rsl"."rsl_item_aliases" USING gin ("alias_normalized" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_item_groups_org_name" ON "rsl"."rsl_item_groups" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE INDEX "rsl_idx_item_price_history_item_created" ON "rsl"."rsl_item_price_history" USING btree ("item_id","created_at");--> statement-breakpoint
CREATE INDEX "rsl_idx_items_org_name" ON "rsl"."rsl_items" USING btree ("org_id","name");--> statement-breakpoint
CREATE INDEX "rsl_idx_items_search_trgm" ON "rsl"."rsl_items" USING gin ("search_text" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "rsl_idx_items_brand_id" ON "rsl"."rsl_items" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_items_category_id" ON "rsl"."rsl_items" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_items_item_group_id" ON "rsl"."rsl_items" USING btree ("item_group_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_store_items_item_id" ON "rsl"."rsl_store_items" USING btree ("item_id");