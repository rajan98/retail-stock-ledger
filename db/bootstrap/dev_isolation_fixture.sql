-- DEV / TEST DATABASES ONLY. NEVER run on staging or production.
-- A stand-in for another project's table, so the isolation test can prove that rsl_app cannot read it.
-- Run as the database owner after 00_rsl_bootstrap.sql. Safe to run again.

create table if not exists public.ecommerce_dummy (
  id   integer generated always as identity primary key,
  name text not null
);

-- Keeps the table hidden from Supabase's Data API (anon/authenticated).
alter table public.ecommerce_dummy enable row level security;

insert into public.ecommerce_dummy (name)
select 'dummy row'
where not exists (select 1 from public.ecommerce_dummy);
