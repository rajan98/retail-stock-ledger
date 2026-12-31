# 10: Deployment and environments

## 1. Environments

| Env | Hosting | DB | Storage |
|---|---|---|---|
| `local` | `pnpm dev` | The shared e-commerce Supabase project, schema `rsl` (optional: Docker Postgres 17) | `none` (`memory` in tests) |
| `staging` | Vercel preview deployments (not set up yet) | A separate database (not created yet) | A separate private bucket |
| `production` | Vercel (not deployed yet) | The shared e-commerce Supabase project, schema `rsl` | Private bucket `rsl-private` (from Phase 09) |

No environment sends email in v1. The production domain is not decided; use the `vercel.app` URL as `NEXT_PUBLIC_SITE_URL` until then.

**Shared database** ([ADR-0015](../adr/0015-vercel-first-hosting.md)): `local` and `production` use one database for now.
Tests do not touch it: they use a throwaway embedded Postgres ([ADR-0016](../adr/0016-embedded-test-database.md)).
Do not give preview deployments the production database once it holds real data.

> Why not a second schema for staging in the same DB? It would double every name and risk a migration hitting
> production. Staging gets its own database.

## 2. Hosting: Vercel

Decision: [ADR-0015](../adr/0015-vercel-first-hosting.md). Procedure: [rsl-fresh-deployment](../../.github/skills/rsl-fresh-deployment/SKILL.md).

- Next.js runs on Vercel with the **Node runtime** (serverless functions).
- Deploy through the **Vercel Git integration**: import the repo; Vercel builds it from the repo (Node 22, pnpm from
  `packageManager`). No deploy workflow and no deploy script.
- Set the variables of §3 in Project Settings → Environment Variables.
- Set the **function region** near the Supabase region (e.g. `bom1` for `ap-south-1`).
- Scheduled jobs use `crons` in `vercel.json`, added with the first cron route (§6).
- Images are not optimized server-side (`images.unoptimized` in `next.config.ts`).
- Do **not** rely on `middleware.ts`/`proxy.ts` for auth. Auth is enforced in layouts and actions.
- Rate limits and audit rows read the client IP from `x-forwarded-for`. Vercel sets it; any other reverse proxy must
  overwrite it ([09-security.md](09-security.md)).
- No runtime filesystem writes, in-process timers or background workers. Use `after()` from `next/server` for work
  that runs after the response.
- Vercel does not run migrations (§4).

### Later: GCP Cloud Run (Docker)
- Follow the [rsl-gcp-docker-deployment skill](../../.github/skills/rsl-gcp-docker-deployment/SKILL.md) (standalone
  output + Dockerfile + Cloud Run + Cloud Scheduler + Secret Manager). Not created until needed.

## 3. Environment variables (canonical list; app variables are validated in `src/core/env/env.ts`, script and test variables are read where used)

| Variable | Required | Example / values | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | `http://localhost:3000` locally | Links (share links) and trusted origins. `NEXT_PUBLIC_*` values can be inlined at build time, so redeploy after changing it |
| `DATABASE_URL` | yes | `postgres://rsl_app.<ref>:<pw>@<host>:6543/postgres` | Runtime role; Supabase **transaction** pooler |
| `DIRECT_DATABASE_URL` | migrations/scripts only | `postgres://rsl_migrator.<ref>:<pw>@<host>:5432/postgres` | **Session** pooler. **Never** set in the app runtime |
| `BETTER_AUTH_SECRET` | yes | 32+ characters | Better Auth secret. Not shared with any other app |
| `APP_ENV` | no (tests: yes) | `local` \| `staging` \| `production` | Default from `VERCEL_ENV` (`production` → `production`, `preview` → `staging`), else `local`. Set nothing on Vercel. Tests require `APP_ENV=local` (or CI) explicitly |
| `AUTH_PROVIDER` | no | `better-auth` | |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | no | | Read by `pnpm rsl:create-super-admin` (from `.env.local` too); it prompts for unset values |
| `CRON_SECRET` | production only | 16+ characters | Vercel Cron sends it as `Authorization: Bearer …` |
| `STORAGE_PROVIDER` | no | `none` (default) \| `supabase` \| `s3` \| `memory` | No storage variable is needed until Phase 09 |
| `STORAGE_PRIVATE_BUCKET` | no | `rsl-private` (default) | Private bucket, used by `supabase` and `s3` |
| `SUPABASE_URL` | if `supabase` | `https://<ref>.supabase.co` | |
| `SUPABASE_SECRET_KEY` | if `supabase` | secret key | **Project-wide access**, including the other app's data. Server-only; used only by the storage adapter |
| `S3_ENDPOINT` | if `s3` | `https://<ref>.supabase.co/storage/v1/s3` | Any S3-compatible endpoint (GCS: `https://storage.googleapis.com`, R2: account endpoint) |
| `S3_REGION` | if `s3` | `ap-south-1` | |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | if `s3` | S3 access keys | |
| `S3_FORCE_PATH_STYLE` | no | `true` (default) | Supabase needs path style |
| `DATABASE_URL_TEST` / `DIRECT_DATABASE_URL_TEST` | no (tests) | as above, test database | Optional (set both). Integration tests truncate it. Unset → embedded Postgres |
| `RSL_ALLOW_SHARED_TEST_DB` | no (tests) | `true` | Only matters when the `*_TEST` URLs point at the app's database. Never set it once it holds real data |
| `LOG_LEVEL` | no | `info` | |

Local values go in `.env.local` (git-ignored). `.env.example` is committed without secrets (safe local defaults only).

## 4. Release process

There is no automated deploy workflow. Vercel deploys a push to the production branch (`main`), so migrate **before** merging.

1. Quality gates pass locally ([08 §4](08-testing-and-quality.md#4-quality-gates-local-before-committing-ci-manual)); CI can be run manually.
2. Back up schema `rsl` (§7), then run `pnpm db:migrate` against the target database (by hand or from a manual CI job).
3. Merge into `main` → Vercel builds and deploys.
4. Smoke test (`/api/health`).
5. Rename `CHANGELOG.md` `[Unreleased]` to the version and date. Record the deployment in the change record.

Migrations must be **backward compatible** with the previously deployed code (expand → deploy → contract).

## 5. Health and observability
- `/api/health` checks the DB (`select 1` as `rsl_app`) and returns `{ ok, version, env }`.
- Logs: Vercel runtime logs (JSON lines from `core/logger`). An error tracking adapter (e.g., Sentry) is backlog and goes behind `core/logger`.

## 6. Scheduled jobs (`/api/cron/[job]`)

Scheduled by Vercel Cron (`crons` in `vercel.json`, added with the first cron route). Vercel calls the path with `GET`
and `Authorization: Bearer $CRON_SECRET`. Schedules in `vercel.json` are **UTC**. Check the plan's cron limits.

| Job | Schedule (IST) | `vercel.json` (UTC) | Purpose |
|---|---|---|---|
| `day-close-reminder` | 21:30 daily | `0 16 * * *` | Flag stores whose business day is not closed (shown as a banner) |
| `reconcile-stock` | 03:00 Sunday | `30 21 * * 6` | Run `reconcileBalances` for all stores and log differences |
| `cleanup` | 04:00 daily | `30 22 * * *` | Delete expired verifications, `pending` media older than 24 h, expired share links |

## 7. Backups
- Supabase automatic backups (project-wide).
- Weekly and pre-release: `pg_dump "$DIRECT_DATABASE_URL" --schema=rsl --no-owner --no-privileges -Fc -f rsl_<date>.dump`
  → uploaded to a private storage bucket `rsl-backups` → keep 12 weeks. Run by hand until Phase 11 automates it.
- Restore: `pg_restore --no-owner --role=rsl_migrator -d <target> rsl_<date>.dump` (then re-run grants from bootstrap).
