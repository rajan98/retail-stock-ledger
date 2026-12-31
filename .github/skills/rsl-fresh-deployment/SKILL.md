---
name: rsl-fresh-deployment
description: Step-by-step procedure to deploy Retail Stock Ledger (RSL) to a brand-new environment (staging or production) - Postgres schema and roles bootstrap on Supabase (or any Postgres), migrations, seeds, Vercel configuration, secrets, storage bucket, first super admin, and smoke tests. Use when asked to set up, deploy, or bootstrap a new RSL environment.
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
| Target environment | `staging` / `production` | Production currently shares the e-commerce Supabase project ([ADR-0015](../../../docs/adr/0015-vercel-first-hosting.md)). Staging needs a **separate** database |
| Postgres provider and project | Supabase project ref `abcd1234`, region `ap-south-1` | |
| DB owner access | Supabase SQL editor as `postgres`, or a psql URL | Only for step 2 |
| Hosting | Vercel (default) | For Docker / Cloud Run use `rsl-gcp-docker-deployment` |
| App URL / domain | `https://rsl.example.com` | |
| Super admin email and name | | |
| Storage now? | yes/no | Can stay `none` until Phase 09 |

## Step 0: Preconditions
- The repo is at a commit whose quality gates pass (locally or a manual CI run). `pnpm i` has been run. Node ≥ 22.12 and pnpm are available.
- The user has a Vercel account with access to the GitHub repo.
- Read `docs/plan/STATUS.md` → the features you deploy are merged.

## Step 1: Generate secrets (store them in the user's password manager)
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # run 4×
```
→ `RSL_MIGRATOR_PASSWORD`, `RSL_APP_PASSWORD`, `BETTER_AUTH_SECRET`, `CRON_SECRET`. Do not reuse secrets of another app.

## Step 2: Bootstrap the database (one time per database)
**Shared database:** if the target is the existing e-commerce Supabase project, run only `00_rsl_bootstrap.sql`
(**never** `dev_isolation_fixture.sql`). It may already be done for local development. The e-commerce `db:reset` only
touches the `public` and `drizzle` schemas, so it leaves `rsl` alone.

1. Check whether the roles already exist: `select rolname from pg_roles where rolname in ('rsl_migrator','rsl_app');`
   If they exist, skip the `create role` lines (or `alter role … password` to rotate).
2. Open `db/bootstrap/00_rsl_bootstrap.sql`, replace `<<MIGRATOR_PASSWORD>>` / `<<APP_PASSWORD>>` **in the editor only** (never
   save the replaced file), and run it as the DB owner (Supabase → SQL Editor).
3. Supabase → Project Settings → Data API → "Exposed schemas": confirm **`rsl` is NOT listed**.
4. Verify as `rsl_app` (spec 04 §1.1 verification queries): it can use schema `rsl`, gets permission denied on `public`
   tables, and cannot create tables.

## Step 3: Build connection strings
| Variable | Purpose | Supabase host | Port | User |
|---|---|---|---|---|
| `DIRECT_DATABASE_URL` | Migrations and scripts | Session pooler `aws-0-<region>.pooler.supabase.com` (IPv4) | 5432 | `rsl_migrator.<ref>` |
| `DATABASE_URL` | App runtime | Transaction pooler | 6543 | `rsl_app.<ref>` |

Format: `postgres://<user>:<password>@<host>:<port>/postgres`. URL-encode special characters in the password.

## Step 4: Migrate and seed
```bash
DIRECT_DATABASE_URL="<migrator url>" pnpm db:migrate
DIRECT_DATABASE_URL="<migrator url>" pnpm db:seed
```
Verify: `select count(*) from rsl.rsl_drizzle_migrations;` equals the number of files in `db/migrations/*.sql`, and
`select count(*) from information_schema.tables where table_schema='rsl';` is > 0.
If you get **"permission denied for schema rsl"**, migrations ran as the wrong user. Re-run them with `rsl_migrator`. If
tables were created by `postgres`, fix that with `alter table rsl.<t> owner to rsl_migrator;` + re-run the grants from bootstrap.

## Step 5: Object storage (skip until Phase 09; `STORAGE_PROVIDER` defaults to `none`)
1. Supabase → Storage → New bucket `rsl-private`, **private**. It is separate from the other app's buckets.
2. Set `STORAGE_PROVIDER=supabase`, `SUPABASE_URL=https://<ref>.supabase.co`, `SUPABASE_SECRET_KEY` (Project Settings →
   API Keys) and, if the bucket has another name, `STORAGE_PRIVATE_BUCKET`. The secret key has **project-wide access**,
   including the other app's data: server-only, never in a `NEXT_PUBLIC_*` variable.
3. For another vendor use `STORAGE_PROVIDER=s3` with the `S3_*` and `AWS_*` variables (spec 10 §3).
4. Optional backups bucket `rsl-backups` (private).

## Step 6: Vercel
1. Vercel → Add New → Project → import the GitHub repo (framework: Next.js; production branch `main`; Node 22.x).
2. Settings → Environment Variables (**Production**): `NEXT_PUBLIC_SITE_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`,
   `CRON_SECRET`, plus storage variables if used. Do **not** set `APP_ENV` (derived from `VERCEL_ENV`) or
   `DIRECT_DATABASE_URL`.
3. Settings → Functions → region near the Supabase region (e.g. `bom1` for `ap-south-1`).
4. Run Step 4 first (Vercel does not run migrations), then deploy.
5. Settings → Domains: add the domain, update `NEXT_PUBLIC_SITE_URL` and redeploy.
6. Cron jobs come from `crons` in `vercel.json` (once cron routes exist). Vercel sends
   `Authorization: Bearer $CRON_SECRET`. Confirm them under Settings → Cron Jobs.
7. Preview deployments: do not give them the production database once it holds real data.

## Step 7: First super admin
```bash
pnpm rsl:create-super-admin --email <email> --name "<name>"
```
Run it with `.env.local` (or exported variables) pointing at the target database. It prompts for the password unless
`ADMIN_PASSWORD` is set; prefer the prompt and have the user type it. Running it again for the same email resets the
password and re-activates the account.

## Step 8: Smoke test
1. `GET <NEXT_PUBLIC_SITE_URL>/api/health` → `{ ok: true }`.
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
- App: Vercel → Deployments → "Instant Rollback" / promote the previous deployment.
- DB: migrations are forward-only. Fix forward with a new migration. In an emergency, restore the latest `rsl` dump (spec 10 §7).

## Troubleshooting
| Symptom | Fix |
|---|---|
| Cannot connect to the database | Use the pooler hosts (IPv4), not the IPv6-only direct host. Check the user format `rsl_app.<ref>` and URL-encoding of the password |
| Deployment fails with "Invalid environment configuration" | A required variable of spec 10 §3 is missing or malformed |
| Cron route returns 401 | `CRON_SECRET` is missing in Vercel; redeploy after adding it |
| `permission denied for table …` at runtime | Table not owned by `rsl_migrator` (default privileges did not apply). Fix the owner + grants |
| A user forgot the password | Set a new one in the admin screens; for the super admin re-run `pnpm rsl:create-super-admin` |
