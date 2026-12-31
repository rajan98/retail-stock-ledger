CREATE TABLE "rsl"."rsl_auth_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_auth_accounts_provider_account" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_auth_rate_limits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rsl_uq_auth_rate_limits_key" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_auth_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_auth_sessions_token" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_auth_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_ledger_unlocks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"store_id" uuid,
	"purpose" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "rsl_ck_ledger_unlocks_purpose" CHECK ("rsl"."rsl_ledger_unlocks"."purpose" in ('views', 'complete_export', 'day_reconciliation'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_owner_pins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"pin_hash" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"window_started_at" timestamp with time zone,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_owner_pins_org_user" UNIQUE("org_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"platform_role" text,
	"status" text DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_users_email" UNIQUE("email"),
	CONSTRAINT "rsl_ck_users_email_lower" CHECK ("rsl"."rsl_users"."email" = lower("rsl"."rsl_users"."email")),
	CONSTRAINT "rsl_ck_users_platform_role" CHECK ("rsl"."rsl_users"."platform_role" in ('super_admin')),
	CONSTRAINT "rsl_ck_users_status" CHECK ("rsl"."rsl_users"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_membership_stores" (
	"membership_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	CONSTRAINT "rsl_pk_membership_stores" PRIMARY KEY("membership_id","store_id")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_memberships" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"all_stores" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_memberships_org_user" UNIQUE("org_id","user_id"),
	CONSTRAINT "rsl_ck_memberships_role" CHECK ("rsl"."rsl_memberships"."role" in ('owner', 'admin', 'manager', 'cashier', 'viewer')),
	CONSTRAINT "rsl_ck_memberships_status" CHECK ("rsl"."rsl_memberships"."status" in ('active', 'disabled')),
	CONSTRAINT "rsl_ck_memberships_cashier_stores" CHECK ("rsl"."rsl_memberships"."role" <> 'cashier' or "rsl"."rsl_memberships"."all_stores" = false)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_organizations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"legal_name" text,
	"gstin" text,
	"phone" text,
	"email" text,
	"address" text,
	"status" text DEFAULT 'trial' NOT NULL,
	"trial_ends_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_organizations_slug" UNIQUE("slug"),
	CONSTRAINT "rsl_ck_organizations_status" CHECK ("rsl"."rsl_organizations"."status" in ('trial', 'active', 'suspended'))
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_stores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"gstin" text,
	"gst_registration_type" text DEFAULT 'unregistered' NOT NULL,
	"state_code" text,
	"address_line1" text,
	"address_line2" text,
	"city" text,
	"pincode" text,
	"phone" text,
	"email" text,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"doc_prefix" text NOT NULL,
	"invoice_footer" text,
	"bank_details" text,
	"upi_id" text,
	"logo_media_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "rsl_uq_stores_org_code" UNIQUE("org_id","code"),
	CONSTRAINT "rsl_ck_stores_gst_registration_type" CHECK ("rsl"."rsl_stores"."gst_registration_type" in ('regular', 'composition', 'unregistered')),
	CONSTRAINT "rsl_ck_stores_gstin_required" CHECK ("rsl"."rsl_stores"."gst_registration_type" = 'unregistered' or "rsl"."rsl_stores"."gstin" is not null)
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_org_entitlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"bool_value" boolean,
	"int_value" integer,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_org_entitlements_org_key" UNIQUE("org_id","key")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"store_id" uuid,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_uq_settings_org_store_key" UNIQUE NULLS NOT DISTINCT("org_id","store_id","key")
);
--> statement-breakpoint
CREATE TABLE "rsl"."rsl_audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid,
	"store_id" uuid,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"summary" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"request_id" text,
	"ip" text,
	"user_agent" text,
	"entry_visibility" text DEFAULT 'authorized' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsl_ck_audit_logs_entry_visibility" CHECK ("rsl"."rsl_audit_logs"."entry_visibility" in ('authorized', 'internal'))
);
--> statement-breakpoint
ALTER TABLE "rsl"."rsl_auth_accounts" ADD CONSTRAINT "rsl_auth_accounts_user_id_rsl_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "rsl"."rsl_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_auth_sessions" ADD CONSTRAINT "rsl_auth_sessions_user_id_rsl_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "rsl"."rsl_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_ledger_unlocks" ADD CONSTRAINT "rsl_ledger_unlocks_user_id_rsl_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "rsl"."rsl_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_ledger_unlocks" ADD CONSTRAINT "rsl_ledger_unlocks_session_id_rsl_auth_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "rsl"."rsl_auth_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_owner_pins" ADD CONSTRAINT "rsl_owner_pins_user_id_rsl_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "rsl"."rsl_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_membership_stores" ADD CONSTRAINT "rsl_membership_stores_membership_id_rsl_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "rsl"."rsl_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_membership_stores" ADD CONSTRAINT "rsl_membership_stores_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_memberships" ADD CONSTRAINT "rsl_memberships_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_memberships" ADD CONSTRAINT "rsl_memberships_user_id_rsl_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "rsl"."rsl_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_stores" ADD CONSTRAINT "rsl_stores_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_org_entitlements" ADD CONSTRAINT "rsl_org_entitlements_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_settings" ADD CONSTRAINT "rsl_settings_org_id_rsl_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "rsl"."rsl_organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsl"."rsl_settings" ADD CONSTRAINT "rsl_settings_store_id_rsl_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "rsl"."rsl_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rsl_idx_auth_accounts_user_id" ON "rsl"."rsl_auth_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_auth_sessions_user_id" ON "rsl"."rsl_auth_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_auth_verifications_identifier" ON "rsl"."rsl_auth_verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "rsl_idx_ledger_unlocks_session_id" ON "rsl"."rsl_ledger_unlocks" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_ledger_unlocks_org_user" ON "rsl"."rsl_ledger_unlocks" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_membership_stores_store_id" ON "rsl"."rsl_membership_stores" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_memberships_user_id" ON "rsl"."rsl_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "rsl_idx_audit_logs_org_created" ON "rsl"."rsl_audit_logs" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "rsl_idx_audit_logs_entity" ON "rsl"."rsl_audit_logs" USING btree ("entity_type","entity_id");