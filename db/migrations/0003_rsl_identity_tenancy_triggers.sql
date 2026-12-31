-- updated_at triggers (spec 04 §6).
create trigger rsl_trg_users_set_updated_at before update on rsl.rsl_users
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_auth_sessions_set_updated_at before update on rsl.rsl_auth_sessions
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_auth_accounts_set_updated_at before update on rsl.rsl_auth_accounts
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_auth_verifications_set_updated_at before update on rsl.rsl_auth_verifications
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_owner_pins_set_updated_at before update on rsl.rsl_owner_pins
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_organizations_set_updated_at before update on rsl.rsl_organizations
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_stores_set_updated_at before update on rsl.rsl_stores
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_memberships_set_updated_at before update on rsl.rsl_memberships
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_org_entitlements_set_updated_at before update on rsl.rsl_org_entitlements
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_settings_set_updated_at before update on rsl.rsl_settings
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
-- Audit history is append-only.
create trigger rsl_trg_audit_logs_append_only before update or delete on rsl.rsl_audit_logs
  for each row execute function rsl.rsl_fn_forbid_update_delete();
--> statement-breakpoint
-- Actor columns added by stdColumns() (spec 04 §4).
alter table rsl.rsl_users
  add constraint rsl_users_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_users_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_organizations
  add constraint rsl_organizations_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_organizations_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_stores
  add constraint rsl_stores_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_stores_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_memberships
  add constraint rsl_memberships_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_memberships_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_org_entitlements
  add constraint rsl_org_entitlements_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_settings
  add constraint rsl_settings_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_owner_pins
  add constraint rsl_owner_pins_org_id_fk foreign key (org_id) references rsl.rsl_organizations (id);
--> statement-breakpoint
alter table rsl.rsl_ledger_unlocks
  add constraint rsl_ledger_unlocks_org_id_fk foreign key (org_id) references rsl.rsl_organizations (id),
  add constraint rsl_ledger_unlocks_store_id_fk foreign key (store_id) references rsl.rsl_stores (id);
