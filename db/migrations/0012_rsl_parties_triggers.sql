-- updated_at triggers (spec 04 §6).
create trigger rsl_trg_suppliers_set_updated_at before update on rsl.rsl_suppliers
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_customers_set_updated_at before update on rsl.rsl_customers
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_party_opening_balances_set_updated_at before update on rsl.rsl_party_opening_balances
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
-- The party ledger is append-only.
create trigger rsl_trg_party_ledger_entries_append_only before update or delete on rsl.rsl_party_ledger_entries
  for each row execute function rsl.rsl_fn_forbid_update_delete();
--> statement-breakpoint
alter table rsl.rsl_suppliers
  add constraint rsl_suppliers_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_suppliers_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_customers
  add constraint rsl_customers_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_customers_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_party_opening_balances
  add constraint rsl_party_opening_balances_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_party_opening_balances_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id),
  add constraint rsl_party_opening_balances_posted_by_fk foreign key (posted_by) references rsl.rsl_users (id),
  add constraint rsl_party_opening_balances_cancelled_by_fk foreign key (cancelled_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_party_ledger_entries
  add constraint rsl_party_ledger_entries_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_party_ledger_entries_reverses_fk foreign key (reverses_entry_id)
    references rsl.rsl_party_ledger_entries (id);
--> statement-breakpoint
alter table rsl.rsl_settlements
  add constraint rsl_settlements_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_settlements_voided_by_fk foreign key (voided_by) references rsl.rsl_users (id);
--> statement-breakpoint
-- Supplier references declared in P02 (spec 04 §4).
alter table rsl.rsl_item_aliases
  add constraint rsl_item_aliases_supplier_fk foreign key (supplier_id) references rsl.rsl_suppliers (id);
--> statement-breakpoint
alter table rsl.rsl_item_price_history
  add constraint rsl_item_price_history_supplier_fk foreign key (supplier_id) references rsl.rsl_suppliers (id);
