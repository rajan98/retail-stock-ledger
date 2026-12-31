-- updated_at triggers (spec 04 §6).
create trigger rsl_trg_document_sequences_set_updated_at before update on rsl.rsl_document_sequences
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_day_closings_set_updated_at before update on rsl.rsl_day_closings
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_stock_balances_set_updated_at before update on rsl.rsl_stock_balances
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_stock_adjustments_set_updated_at before update on rsl.rsl_stock_adjustments
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
create trigger rsl_trg_stock_counts_set_updated_at before update on rsl.rsl_stock_counts
  for each row execute function rsl.rsl_fn_set_updated_at();
--> statement-breakpoint
-- The stock ledger is append-only.
create trigger rsl_trg_stock_movements_append_only before update or delete on rsl.rsl_stock_movements
  for each row execute function rsl.rsl_fn_forbid_update_delete();
--> statement-breakpoint
alter table rsl.rsl_day_closings
  add constraint rsl_day_closings_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_day_closings_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id),
  add constraint rsl_day_closings_closed_by_fk foreign key (closed_by) references rsl.rsl_users (id),
  add constraint rsl_day_closings_reopened_by_fk foreign key (reopened_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_stock_movements
  add constraint rsl_stock_movements_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_stock_movements_reverses_fk foreign key (reverses_movement_id)
    references rsl.rsl_stock_movements (id);
--> statement-breakpoint
alter table rsl.rsl_stock_adjustments
  add constraint rsl_stock_adjustments_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_stock_adjustments_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id),
  add constraint rsl_stock_adjustments_posted_by_fk foreign key (posted_by) references rsl.rsl_users (id),
  add constraint rsl_stock_adjustments_cancelled_by_fk foreign key (cancelled_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_stock_counts
  add constraint rsl_stock_counts_created_by_fk foreign key (created_by) references rsl.rsl_users (id),
  add constraint rsl_stock_counts_updated_by_fk foreign key (updated_by) references rsl.rsl_users (id),
  add constraint rsl_stock_counts_posted_by_fk foreign key (posted_by) references rsl.rsl_users (id),
  add constraint rsl_stock_counts_cancelled_by_fk foreign key (cancelled_by) references rsl.rsl_users (id);
--> statement-breakpoint
alter table rsl.rsl_stock_count_lines
  add constraint rsl_stock_count_lines_counted_by_fk foreign key (counted_by) references rsl.rsl_users (id);
