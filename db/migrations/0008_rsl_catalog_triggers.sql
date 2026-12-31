-- updated_at triggers (spec 04 §6).
create trigger rsl_trg_units_set_updated_at before update on rsl.rsl_units
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_brands_set_updated_at before update on rsl.rsl_brands
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_categories_set_updated_at before update on rsl.rsl_categories
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_item_groups_set_updated_at before update on rsl.rsl_item_groups
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_items_set_updated_at before update on rsl.rsl_items
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_store_items_set_updated_at before update on rsl.rsl_store_items
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
-- Price history is append-only.
create trigger rsl_trg_item_price_history_append_only before update or delete on rsl.rsl_item_price_history
  for each row execute function rsl.rsl_fn_forbid_update_delete();
--> statement-breakpoint
alter table rsl.rsl_units
  add constraint rsl_units_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_units_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_brands
  add constraint rsl_brands_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_brands_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_categories
  add constraint rsl_categories_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_categories_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_item_groups
  add constraint rsl_item_groups_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_item_groups_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_items
  add constraint rsl_items_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_items_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_store_items
  add constraint rsl_store_items_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_store_items_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_item_aliases
  add constraint rsl_item_aliases_created_by_fk foreign key (created_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_item_price_history
  add constraint rsl_item_price_history_changed_by_fk foreign key (changed_by) references rsl.rsl_users (id);
