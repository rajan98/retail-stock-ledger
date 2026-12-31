-- Approved functions (docs/spec/04-database.md §6). Idempotent.
create or replace function rsl.rsl_fn_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
--> statement-breakpoint
create or replace function rsl.rsl_fn_forbid_update_delete() returns trigger language plpgsql as $$
begin raise exception 'RSL: % on % is not allowed (append-only ledger)', tg_op, tg_table_name; end $$;
