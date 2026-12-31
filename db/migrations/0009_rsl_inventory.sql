CREATE TABLE "rsl"."rsl_document_sequences" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"doc_type" text NOT NULL,
	"fiscal_year" text NOT NULL,
	"prefix" text NOT NULL,
	"next_value" integer DEFAULT 1 NOT NULL,
	"pad_length" integer DEFAULT 5 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_document_sequences_store_type_fy" UNIQUE("store_id","doc_type","fiscal_year"),
	CONSTRAINT "rsl_ck_document_sequences_doc_type" CHECK ("rsl"."rsl_document_sequences"."doc_type" in ('opening_stock', 'stock_adjustment', 'stock_count', 'opening_balance', 'purchase_bill', 'purchase_return', 'supplier_payment', 'supplier_credit_note', 'supplier_deposit', 'sale', 'daily_summary', 'sale_return', 'customer_receipt', 'expense')),
	CONSTRAINT "rsl_ck_document_sequences_next" CHECK ("rsl"."rsl_document_sequences"."next_value" > 0)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_day_closings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opening_cash" numeric(14, 2),
	"cash_sales" numeric(14, 2),
	"cash_receipts" numeric(14, 2),
	"cash_refunds" numeric(14, 2),
	"cash_supplier_payments" numeric(14, 2),
	"cash_expenses" numeric(14, 2),
	"expected_cash" numeric(14, 2),
	"counted_cash" numeric(14, 2),
	"variance" numeric(14, 2),
	"upi_total" numeric(14, 2),
	"card_total" numeric(14, 2),
	"bank_total" numeric(14, 2),
	"cheque_total" numeric(14, 2),
	"credit_sales_total" numeric(14, 2),
	"bill_count" integer,
	"notes" text,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"reopened_by" uuid,
	"reopened_at" timestamp with time zone,
	"reopen_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_day_closings_store_date" UNIQUE("store_id","business_date"),
	CONSTRAINT "rsl_ck_day_closings_status" CHECK ("rsl"."rsl_day_closings"."status" in ('open', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_adjustment_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"item_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"qty" numeric(14, 3) NOT NULL,
	"unit_id" uuid NOT NULL,
	"conversion_factor" numeric(14, 6) NOT NULL,
	"base_qty" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(18, 6),
	"notes" text,
	CONSTRAINT "rsl_uq_stock_adjustment_lines_no" UNIQUE("adjustment_id","line_no"),
	CONSTRAINT "rsl_ck_stock_adjustment_lines_direction" CHECK ("rsl"."rsl_stock_adjustment_lines"."direction" in ('in', 'out')),
	CONSTRAINT "rsl_ck_stock_adjustment_lines_qty" CHECK ("rsl"."rsl_stock_adjustment_lines"."qty" > 0 and "rsl"."rsl_stock_adjustment_lines"."base_qty" > 0 and "rsl"."rsl_stock_adjustment_lines"."conversion_factor" > 0),
	CONSTRAINT "rsl_ck_stock_adjustment_lines_cost" CHECK ("rsl"."rsl_stock_adjustment_lines"."unit_cost" is null or "rsl"."rsl_stock_adjustment_lines"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_adjustments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"doc_number" text,
	"posted_at" timestamp with time zone,
	"posted_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"adjustment_date" date NOT NULL,
	"reason" text NOT NULL,
	"notes" text,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_stock_adjustments_store_number" UNIQUE("store_id","doc_number"),
	CONSTRAINT "rsl_ck_stock_adjustments_status" CHECK ("rsl"."rsl_stock_adjustments"."status" in ('draft', 'posted', 'cancelled')),
	CONSTRAINT "rsl_ck_stock_adjustments_reason" CHECK ("rsl"."rsl_stock_adjustments"."reason" in ('damage', 'expired', 'theft_loss', 'internal_use', 'sample', 'found', 'correction', 'opening')),
	CONSTRAINT "rsl_ck_stock_adjustments_entry_visibility" CHECK ("rsl"."rsl_stock_adjustments"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_balances" (
	"store_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"qty_on_hand" numeric(14, 3) DEFAULT '0' NOT NULL,
	"avg_cost" numeric(18, 6) DEFAULT '0' NOT NULL,
	"stock_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"last_purchase_rate" numeric(18, 6),
	"last_purchase_date" date,
	"last_sale_date" date,
	"last_movement_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_pk_stock_balances" PRIMARY KEY("store_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_count_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"count_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"system_qty" numeric(14, 3) NOT NULL,
	"counted_qty" numeric(14, 3),
	"expected_qty" numeric(14, 3),
	"difference_qty" numeric(14, 3),
	"unit_cost" numeric(18, 6),
	"counted_by" uuid,
	"counted_at" timestamp with time zone,
	CONSTRAINT "rsl_uq_stock_count_lines_item" UNIQUE("count_id","item_id"),
	CONSTRAINT "rsl_ck_stock_count_lines_counted" CHECK ("rsl"."rsl_stock_count_lines"."counted_qty" is null or "rsl"."rsl_stock_count_lines"."counted_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_counts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"doc_number" text,
	"posted_at" timestamp with time zone,
	"posted_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"count_date" date NOT NULL,
	"scope" text NOT NULL,
	"scope_ref" uuid,
	"notes" text,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_stock_counts_store_number" UNIQUE("store_id","doc_number"),
	CONSTRAINT "rsl_ck_stock_counts_status" CHECK ("rsl"."rsl_stock_counts"."status" in ('draft', 'posted', 'cancelled')),
	CONSTRAINT "rsl_ck_stock_counts_scope" CHECK ("rsl"."rsl_stock_counts"."scope" in ('all', 'category', 'brand', 'custom')),
	CONSTRAINT "rsl_ck_stock_counts_entry_visibility" CHECK ("rsl"."rsl_stock_counts"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stock_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "rsl"."rsl_stock_movements_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"movement_type" text NOT NULL,
	"qty_in" numeric(14, 3) DEFAULT '0' NOT NULL,
	"qty_out" numeric(14, 3) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(18, 6) NOT NULL,
	"value" numeric(14, 2) NOT NULL,
	"balance_qty_after" numeric(14, 3) NOT NULL,
	"avg_cost_after" numeric(18, 6) NOT NULL,
	"business_date" date NOT NULL,
	"doc_type" text NOT NULL,
	"doc_id" uuid NOT NULL,
	"doc_line_id" uuid,
	"reverses_movement_id" uuid,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_ck_stock_movements_one_side" CHECK ("rsl"."rsl_stock_movements"."qty_in" >= 0 and "rsl"."rsl_stock_movements"."qty_out" >= 0 and ("rsl"."rsl_stock_movements"."qty_in" > 0) <> ("rsl"."rsl_stock_movements"."qty_out" > 0)),
	CONSTRAINT "rsl_ck_stock_movements_type" CHECK ("rsl"."rsl_stock_movements"."movement_type" in ('opening', 'purchase', 'purchase_return', 'sale', 'sale_return', 'adjustment_in', 'adjustment_out', 'count_in', 'count_out', 'transfer_in', 'transfer_out')),
	CONSTRAINT "rsl_ck_stock_movements_doc_type" CHECK ("rsl"."rsl_stock_movements"."doc_type" in ('opening_stock', 'stock_adjustment', 'stock_count', 'opening_balance', 'purchase_bill', 'purchase_return', 'supplier_payment', 'supplier_credit_note', 'supplier_deposit', 'sale', 'daily_summary', 'sale_return', 'customer_receipt', 'expense')),
	CONSTRAINT "rsl_ck_stock_movements_entry_visibility" CHECK ("rsl"."rsl_stock_movements"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
ALTER TABLE "rsl"."rsl_document_sequences" ADD CONSTRAINT "rsl_document_sequences_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_document_sequences" ADD CONSTRAINT "rsl_document_sequences_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_day_closings" ADD CONSTRAINT "rsl_day_closings_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_day_closings" ADD CONSTRAINT "rsl_day_closings_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_adjustment_lines" ADD CONSTRAINT "rsl_stock_adjustment_lines_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_adjustment_lines" ADD CONSTRAINT "rsl_stock_adjustment_lines_unit_id_rsl_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "rsl"."rsl_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_adjustment_lines" ADD CONSTRAINT "rsl_stock_adjustment_lines_adjustment_fk" FOREIGN KEY ("adjustment_id") REFERENCES "rsl"."rsl_stock_adjustments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_adjustments" ADD CONSTRAINT "rsl_stock_adjustments_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_adjustments" ADD CONSTRAINT "rsl_stock_adjustments_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_balances" ADD CONSTRAINT "rsl_stock_balances_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_balances" ADD CONSTRAINT "rsl_stock_balances_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_balances" ADD CONSTRAINT "rsl_stock_balances_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_count_lines" ADD CONSTRAINT "rsl_stock_count_lines_count_id_rsl_stock_counts_id_fk" FOREIGN KEY ("count_id") REFERENCES "rsl"."rsl_stock_counts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_count_lines" ADD CONSTRAINT "rsl_stock_count_lines_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_counts" ADD CONSTRAINT "rsl_stock_counts_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_counts" ADD CONSTRAINT "rsl_stock_counts_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_movements" ADD CONSTRAINT "rsl_stock_movements_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_movements" ADD CONSTRAINT "rsl_stock_movements_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stock_movements" ADD CONSTRAINT "rsl_stock_movements_item_id_rsl_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "rsl"."rsl_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_adjustment_lines_item_id" ON "rsl"."rsl_stock_adjustment_lines" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_adjustments_store_date" ON "rsl"."rsl_stock_adjustments" USING btree ("store_id","adjustment_date");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_balances_item_id" ON "rsl"."rsl_stock_balances" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_balances_org_id" ON "rsl"."rsl_stock_balances" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_count_lines_item_id" ON "rsl"."rsl_stock_count_lines" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_counts_store_date" ON "rsl"."rsl_stock_counts" USING btree ("store_id","count_date");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_movements_store_item_seq" ON "rsl"."rsl_stock_movements" USING btree ("store_id","item_id","seq");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_movements_doc" ON "rsl"."rsl_stock_movements" USING btree ("doc_type","doc_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_stock_movements_item_id" ON "rsl"."rsl_stock_movements" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_stock_movements_reverses" ON "rsl"."rsl_stock_movements" USING btree ("reverses_movement_id");