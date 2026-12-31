---
name: rsl-fresh-deployment
description: Step-by-step procedure to deploy Retail Stock Ledger (RSL) to a brand-new environment (staging or production) - Postgres schema and roles bootstrap on Supabase (or any Postgres), migrations, seeds, Cloudflare Workers + Hyperdrive (or Vercel) configuration, secrets, storage bucket, first super admin, and smoke tests. Use when asked to set up, deploy, or bootstrap a new RSL environment.
---

# RSL fresh deployment

Follow the steps **in order**. Do not skip verification steps. Never print, commit or log secret values. Ask the user
for anything in "Inputs" that you do not have. If a step needs dashboard access you lack, give the user exact click-paths
and wait for confirmation.

Reference docs: [10-deployment-and-environments.md](../../../docs/spec/10-deployment-and-environments.md),
[04-database.md](../../../docs/spec/04-database.md), [AGENTS.md](../../../AGENTS.md).

## Inputs (collect first)

| Input | Example | Notes |
|---|---|---|
| Target environment | `staging` / `production` | Staging must use a **separate** database |
| Postgres provider and project | Supabase project ref `abcd1234`, region `ap-south-1` | |
| DB owner access | Supabase SQL editor as `postgres`, or a psql URL | Only for step 2 |
| Hosting | Cloudflare (default) or Vercel | |
| App URL / domain | `https://rsl.example.com` | |
| Super admin email and name | | |
| Storage now? | yes/no | Can stay `none` until Phase 09 |

## Step 0: Preconditions
- The repo is at a commit whose CI is green. `pnpm i` has been run. Node ≥ 22.19 and pnpm are available. `wrangler login` has been done (Cloudflare).
- Deploy from CI or a clean checkout without any `.env*` file except `.env.example` (they would be bundled into the Worker), on Linux or WSL.
- Replace the placeholder Hyperdrive ids and `APP_URL` values in `wrangler.jsonc`.
- Read `docs/plan/STATUS.md` → the features you deploy are merged.

## Step 1: Generate secrets (store them in the user's password manager)
```bash
node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"   # run 4×
```
→ `RSL_MIGRATOR_PASSWORD`, `RSL_APP_PASSWORD`, `AUTH_SECRET` (use 32 bytes), `CRON_SECRET`.

## Step 2: Bootstrap the database (one time per database)
1. Check whether the roles already exist: `select rolname from pg_roles where rolname in ('rsl_migrator','rsl_app');`
   If they exist, skip the `create role` lines (or `alter role … password` to rotate).
2. Open `db/bootstrap/00_rsl_bootstrap.sql`, replace `<<MIGRATOR_PASSWORD>>` / `<<APP_PASSWORD>>` **in the editor only** (never
   save the replaced file), and run it as the DB owner (Supabase → SQL Editor).
3. Supabase → Project Settings → Data API → "Exposed schemas": confirm **`rsl` is NOT listed**.
4. Verify as `rsl_app` (spec 04 §1.1 verification queries): it can use schema `rsl`, gets permission denied on `public`
   tables, and cannot create tables.

## Step 3: Build connection strings
| Purpose | Supabase host | Port | User |
|---|---|---|---|
| Migrations (CI/local) | Session pooler `aws-0-<region>.pooler.supabase.com` (IPv4) or direct `db.<ref>.supabase.co` (IPv6) | 5432 | `rsl_migrator.<ref>` (pooler) / `rsl_migrator` (direct) |
| Cloudflare Hyperdrive origin | Session pooler or direct | 5432 | `rsl_app.<ref>` / `rsl_app` |
| Vercel runtime (`pooled`) | Transaction pooler | 6543 | `rsl_app.<ref>` |

Format: `postgres://<user>:<password>@<host>:<port>/postgres?sslmode=require`. URL-encode special characters in the password.

## Step 4: Migrate and seed
```bash
DATABASE_MIGRATOR_URL="<migrator url>" pnpm db:migrate
DATABASE_MIGRATOR_URL="<migrator url>" pnpm db:seed
```
Verify: `select count(*) from rsl.rsl_drizzle_migrations;` equals the number of files in `db/migrations/*.sql`, and
`select count(*) from information_schema.tables where table_schema='rsl';` is > 0.
If you get **"permission denied for schema rsl"**, migrations ran as the wrong user. Re-run them with `rsl_migrator`. If
tables were created by `postgres`, fix that with `alter table rsl.<t> owner to rsl_migrator;` + re-run the grants from bootstrap.

## Step 5: Object storage (skip if `STORAGE_PROVIDER=none`)
1. Supabase → Storage → New bucket `rsl-media` (staging: `rsl-staging`), **private**.
2. Supabase → Storage → S3 Connection → enable it and create an access key → `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY`. The endpoint is shown there
   (`https://<ref>.supabase.co/storage/v1/s3`) and the region is the project region.
3. Optional backups bucket `rsl-backups` (private).

## Step 6a: Cloudflare Workers (default)
1. Hyperdrive:
   `npx wrangler hyperdrive create rsl-<env>-db --connection-string="<rsl_app session-pooler or direct url>"`
   → put the returned id into `wrangler.jsonc` (`hyperdrive[].id` under the right `env`). Commit only the id (it is not a secret).
2. Non-secret vars in `wrangler.jsonc` (`vars`): `APP_ENV`, `APP_URL`, `DB_CONNECTION_MODE=hyperdrive`, `STORAGE_PROVIDER`,
   `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_FORCE_PATH_STYLE=true`, `LOG_LEVEL`.
3. Secrets (one by one, `--env <env>`): `npx wrangler secret put AUTH_SECRET`, `CRON_SECRET`, `S3_ACCESS_KEY_ID`,
   `S3_SECRET_ACCESS_KEY`.
4. The account must be on the **Workers Paid** plan (CPU time for password hashing).
5. Deploy: `pnpm cf:deploy` (add `--env staging` for staging). Then attach the custom domain: Workers → the worker →
   Settings → Domains & Routes.
6. Cron triggers are defined in `wrangler.jsonc` (`triggers.crons`). Confirm they appear in the dashboard.

## Step 6b: Vercel (alternative)
Import the repo. Set env vars from spec 10 §3 with `DB_CONNECTION_MODE=pooled` and `DATABASE_URL` = transaction pooler
URL (6543). Configure Vercel Cron for `/api/cron/*` with header `Authorization: Bearer $CRON_SECRET`. Deploy.

## Step 7: First super admin
```bash
DATABASE_URL="<rsl_app url (session pooler)>" DB_CONNECTION_MODE=direct pnpm rsl:create-super-admin --email <email> --name "<name>"
```
(It prompts for the password. The user should type it.)

## Step 8: Smoke test
1. `GET <APP_URL>/api/health` → `{ ok: true }`.
2. Log in as super admin → `/platform` loads.
3. Create a test org "Smoke Test" with 1 store and a test owner account → log in as it → create an item → (if P05+) post a
   tiny purchase → (if P06+) make a sale → check the dashboard.
4. Suspend the smoke org afterwards (do not delete).
5. If storage is enabled: upload an item image (requires the entitlement turned on for the smoke org).

## Step 9: Record the deployment
Create a change record (`type: config`) using the `rsl-documentation` skill. Include: environment, date, commit SHA,
number of migrations, hosting, the hosts used (no passwords), and any deviation from this skill. **Update this skill** if
something was different from what is written here.

## Rollback
- App: `npx wrangler rollback` (Cloudflare) / "Promote previous deployment" (Vercel).
- DB: migrations are forward-only. Fix forward with a new migration. In an emergency, restore the latest `rsl` dump (spec 10 §7).

## Troubleshooting
| Symptom | Fix |
|---|---|
| Hyperdrive cannot connect | Use the session pooler (IPv4) instead of the IPv6-only direct host. Check `sslmode=require` and the user format `rsl_app.<ref>` |
| `prepared statement "…" already exists` | Transaction pooler with prepared statements. Use `DB_CONNECTION_MODE=pooled` (sets `prepare:false`) or port 5432 |
| Worker exceeded CPU time on login | Workers Paid plan required |
| `permission denied for table …` at runtime | Table not owned by `rsl_migrator` (default privileges did not apply). Fix the owner + grants |
| A user forgot the password | Set a new one in the admin screens; for the super admin re-run `pnpm rsl:create-super-admin` |
