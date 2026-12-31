-- RSL one-time bootstrap: schema "rsl" and its two roles. Source of truth for docs/spec/04-database.md §1.1.
-- Run ONCE as the database owner (Supabase: SQL editor, role "postgres"; elsewhere: psql as superuser).
-- Replace <<MIGRATOR_PASSWORD>> and <<APP_PASSWORD>> before running. NEVER commit real passwords.
-- The passwords go into connection URLs, so prefer letters and digits (otherwise URL-encode them).

create role rsl_migrator login password '<<MIGRATOR_PASSWORD>>' noinherit;
create role rsl_app      login password '<<APP_PASSWORD>>'      noinherit;
grant rsl_migrator to postgres;                       -- lets the owner create the schema for rsl_migrator

create schema if not exists rsl authorization rsl_migrator;
revoke all on schema rsl from public;
grant usage on schema rsl to rsl_app;

alter default privileges for role rsl_migrator in schema rsl
  grant select, insert, update, delete on tables to rsl_app;
alter default privileges for role rsl_migrator in schema rsl
  grant usage, select on sequences to rsl_app;
alter default privileges for role rsl_migrator in schema rsl
  grant execute on functions to rsl_app;

create schema if not exists extensions;                          -- exists on Supabase, not on plain Postgres
grant usage on schema extensions to rsl_migrator, rsl_app;
create extension if not exists pg_trgm with schema extensions;   -- fuzzy item search (DB-wide, harmless)

alter role rsl_migrator set search_path = rsl, extensions, public;
alter role rsl_app      set search_path = rsl, extensions, public;
alter role rsl_app      set statement_timeout = '15s';
alter role rsl_app      set idle_in_transaction_session_timeout = '30s';

-- Older Postgres/Supabase projects let every role create objects in schema public (the isolation test fails).
-- Postgres 15+ removes this by default. Run it only if the database owner agrees; "postgres" keeps its rights:
--   revoke create on schema public from public;
