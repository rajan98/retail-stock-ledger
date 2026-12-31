CREATE TABLE "rsl"."rsl_customers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"alt_phone" text,
	"email" text,
	"customer_type" text DEFAULT 'retail' NOT NULL,
	"gstin" text,
	"state_code" text,
	"address" text,
	"credit_enabled" boolean DEFAULT false NOT NULL,
	"credit_limit" numeric(14, 2),
	"is_walk_in" boolean DEFAULT false NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_ck_customers_type" CHECK ("rsl"."rsl_customers"."customer_type" in ('walk_in', 'retail', 'contractor', 'painter', 'business')),
	CONSTRAINT "rsl_ck_customers_walk_in" CHECK ("rsl"."rsl_customers"."is_walk_in" = ("rsl"."rsl_customers"."customer_type" = 'walk_in') and not ("rsl"."rsl_customers"."is_walk_in" and ("rsl"."rsl_customers"."credit_enabled" or not "rsl"."rsl_customers"."is_active"))),
	CONSTRAINT "rsl_ck_customers_credit_limit" CHECK ("rsl"."rsl_customers"."credit_limit" is null or "rsl"."rsl_customers"."credit_limit" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_party_opening_balances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"party_type" text NOT NULL,
	"party_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"doc_number" text,
	"posted_at" timestamp with time zone,
	"posted_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"as_of_date" date NOT NULL,
	"direction" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid_total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"balance_due" numeric(14, 2) NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"notes" text,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_ck_party_opening_balances_status" CHECK ("rsl"."rsl_party_opening_balances"."status" in ('draft', 'posted', 'cancelled')),
	CONSTRAINT "rsl_ck_party_opening_balances_party_type" CHECK ("rsl"."rsl_party_opening_balances"."party_type" in ('supplier', 'customer')),
	CONSTRAINT "rsl_ck_party_opening_balances_payment_status" CHECK ("rsl"."rsl_party_opening_balances"."payment_status" in ('unpaid', 'partial', 'paid')),
	CONSTRAINT "rsl_ck_party_opening_balances_direction" CHECK ("rsl"."rsl_party_opening_balances"."direction" in ('payable', 'receivable', 'advance')),
	CONSTRAINT "rsl_ck_party_opening_balances_side" CHECK ("rsl"."rsl_party_opening_balances"."direction" = 'advance' or ("rsl"."rsl_party_opening_balances"."direction" = 'payable') = ("rsl"."rsl_party_opening_balances"."party_type" = 'supplier')),
	CONSTRAINT "rsl_ck_party_opening_balances_amount" CHECK ("rsl"."rsl_party_opening_balances"."amount" > 0 and "rsl"."rsl_party_opening_balances"."paid_total" >= 0),
	CONSTRAINT "rsl_ck_party_opening_balances_entry_visibility" CHECK ("rsl"."rsl_party_opening_balances"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_party_ledger_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "rsl"."rsl_party_ledger_entries_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"party_type" text NOT NULL,
	"party_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"doc_type" text NOT NULL,
	"doc_id" uuid NOT NULL,
	"debit" numeric(14, 2) DEFAULT '0' NOT NULL,
	"credit" numeric(14, 2) DEFAULT '0' NOT NULL,
	"narration" text,
	"reverses_entry_id" uuid,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_ck_party_ledger_entries_party_type" CHECK ("rsl"."rsl_party_ledger_entries"."party_type" in ('supplier', 'customer')),
	CONSTRAINT "rsl_ck_party_ledger_entries_doc_type" CHECK ("rsl"."rsl_party_ledger_entries"."doc_type" in ('opening_stock', 'stock_adjustment', 'stock_count', 'opening_balance', 'purchase_bill', 'purchase_return', 'supplier_payment', 'supplier_credit_note', 'supplier_deposit', 'sale', 'daily_summary', 'sale_return', 'customer_receipt', 'expense')),
	CONSTRAINT "rsl_ck_party_ledger_entries_one_side" CHECK ("rsl"."rsl_party_ledger_entries"."debit" >= 0 and "rsl"."rsl_party_ledger_entries"."credit" >= 0 and ("rsl"."rsl_party_ledger_entries"."debit" > 0) <> ("rsl"."rsl_party_ledger_entries"."credit" > 0)),
	CONSTRAINT "rsl_ck_party_ledger_entries_entry_visibility" CHECK ("rsl"."rsl_party_ledger_entries"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"party_type" text NOT NULL,
	"party_id" uuid NOT NULL,
	"source_doc_type" text NOT NULL,
	"source_doc_id" uuid NOT NULL,
	"target_doc_type" text NOT NULL,
	"target_doc_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"settled_date" date NOT NULL,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_ck_settlements_party_type" CHECK ("rsl"."rsl_settlements"."party_type" in ('supplier', 'customer')),
	CONSTRAINT "rsl_ck_settlements_source_doc_type" CHECK ("rsl"."rsl_settlements"."source_doc_type" in ('opening_stock', 'stock_adjustment', 'stock_count', 'opening_balance', 'purchase_bill', 'purchase_return', 'supplier_payment', 'supplier_credit_note', 'supplier_deposit', 'sale', 'daily_summary', 'sale_return', 'customer_receipt', 'expense')),
	CONSTRAINT "rsl_ck_settlements_target_doc_type" CHECK ("rsl"."rsl_settlements"."target_doc_type" in ('purchase_bill', 'sale', 'opening_balance')),
	CONSTRAINT "rsl_ck_settlements_amount" CHECK ("rsl"."rsl_settlements"."amount" > 0),
	CONSTRAINT "rsl_ck_settlements_entry_visibility" CHECK ("rsl"."rsl_settlements"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_suppliers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"contact_person" text,
	"phone" text,
	"alt_phone" text,
	"email" text,
	"gstin" text,
	"pan" text,
	"state_code" text,
	"address" text,
	"payment_terms_days" integer,
	"lead_time_days" integer,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "rsl"."rsl_customers" ADD CONSTRAINT "rsl_customers_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_party_opening_balances" ADD CONSTRAINT "rsl_party_opening_balances_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_party_opening_balances" ADD CONSTRAINT "rsl_party_opening_balances_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_party_ledger_entries" ADD CONSTRAINT "rsl_party_ledger_entries_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_party_ledger_entries" ADD CONSTRAINT "rsl_party_ledger_entries_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_settlements" ADD CONSTRAINT "rsl_settlements_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_settlements" ADD CONSTRAINT "rsl_settlements_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_suppliers" ADD CONSTRAINT "rsl_suppliers_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_customers_org_code" ON "rsl"."rsl_customers" USING btree ("org_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_customers_org_walk_in" ON "rsl"."rsl_customers" USING btree ("org_id") WHERE "rsl"."rsl_customers"."is_walk_in";--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_customers_org_phone" ON "rsl"."rsl_customers" USING btree ("org_id","phone") WHERE "rsl"."rsl_customers"."phone" is not null;--> statement-breakpoint
CREATE INDEX "rsl_idx_customers_org_name" ON "rsl"."rsl_customers" USING btree ("org_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_party_opening_balances_party" ON "rsl"."rsl_party_opening_balances" USING btree ("store_id","party_type","party_id") WHERE "rsl"."rsl_party_opening_balances"."status" <> 'cancelled';--> statement-breakpoint
CREATE INDEX "rsl_idx_party_opening_balances_party" ON "rsl"."rsl_party_opening_balances" USING btree ("party_type","party_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_party_ledger_entries_party_date" ON "rsl"."rsl_party_ledger_entries" USING btree ("party_type","party_id","entry_date");--> statement-breakpoint
CREATE INDEX "rsl_idx_party_ledger_entries_store_party" ON "rsl"."rsl_party_ledger_entries" USING btree ("store_id","party_type","party_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_party_ledger_entries_doc" ON "rsl"."rsl_party_ledger_entries" USING btree ("doc_type","doc_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_party_ledger_entries_reverses" ON "rsl"."rsl_party_ledger_entries" USING btree ("reverses_entry_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_settlements_target" ON "rsl"."rsl_settlements" USING btree ("target_doc_type","target_doc_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_settlements_source" ON "rsl"."rsl_settlements" USING btree ("source_doc_type","source_doc_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_settlements_party" ON "rsl"."rsl_settlements" USING btree ("store_id","party_type","party_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_suppliers_org_name" ON "rsl"."rsl_suppliers" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "rsl_uq_suppliers_org_code" ON "rsl"."rsl_suppliers" USING btree ("org_id","code");