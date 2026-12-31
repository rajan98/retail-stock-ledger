# 10: Deployment and environments

## 1. Environments

| Env | Hosting | DB | Storage |
|---|---|---|---|
| `local` | `pnpm dev` (Node) or `pnpm cf:preview` (workerd) | A **separate** Supabase dev/test project (optional: Docker Postgres 17) | `memory` or `none` (or Supabase S3 test bucket) |
| `staging` | Cloudflare Workers (`rsl-staging`) | A Supabase project other than production and dev/test, with the same bootstrap | Supabase Storage bucket `rsl-staging` |
| `production` | Cloudflare Workers (`rsl`) | Shared Supabase project, schema `rsl` | Supabase Storage bucket `rsl-media` (private) |

No environment sends email in v1. The production domain is not decided; use the `workers.dev` URL as `APP_URL` until then.

> Why not a second schema for staging in the same DB? It would double every name and risk a migration hitting
> production. Staging gets its own database.

## 2. Hosting: Cloudflare Workers through OpenNext (primary)

- Next.js SSR runs on **Cloudflare Workers** with the `@opennextjs/cloudflare` adapter. Static assets are served by Workers Static
  Assets. ("Cloudflare Pages" is only for static sites now. `next-on-pages` is deprecated, so it is not used. [ADR-0007](../adr/0007-hosting-cloudflare-opennext.md).)
- `wrangler.jsonc`: `main: .open-next/worker.js`, `compatibility_flags: ["nodejs_compat"]`, a compatibility date in 2026,
  `assets` binding, **Hyperdrive** binding `HYPERDRIVE`, cron triggers (§6), and observability logs enabled.
- **Workers Paid plan required** (CPU time for password hashing and posting transactions. 128 MB memory limit, so keep work chunked).
- Hyperdrive config points to Supabase's **direct connection or session-mode pooler (port 5432)** with user `rsl_app`.
  Hyperdrive does its own pooling, so Supabase transaction mode is not used under Hyperdrive.
- Scripts: `pnpm cf:build` (opennextjs-cloudflare build), `pnpm cf:preview` (local workerd), `pnpm cf:deploy`.
- **Node ≥ 22.19** (Wrangler). OpenNext does not fully support Windows: build and deploy from CI (Linux) or WSL.
- **Never deploy from a folder that has any `.env*` file** (except `.env.example`): OpenNext copies their values into
  the Worker bundle. `cf:deploy` refuses via `scripts/check-deploy-env.ts`.
- `cf:preview` reads `.dev.vars` for app variables and `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` from
  `.env.local` for the local Hyperdrive binding (`wrangler.jsonc` holds only a dummy value).
- Images are not optimized server-side (`images.unoptimized`), and `next.config.ts` force-includes Next's native-route
  files that the standalone output omits.
- Do **not** use `middleware.ts`/`proxy.ts` (Node middleware support in OpenNext is experimental). Auth is enforced in layouts and actions.

### Alternative: Vercel (no code changes)
- Set `DB_CONNECTION_MODE=pooled` and `DATABASE_URL` = the Supabase **transaction pooler** (port 6543) with `rsl_app.<ref>`.
- Use Vercel Cron for `/api/cron/*`.

### Later: GCP Cloud Run (Docker)
- Follow the [rsl-gcp-docker-deployment skill](../../.github/skills/rsl-gcp-docker-deployment/SKILL.md) (standalone
  output + Dockerfile + Cloud Run + Cloud Scheduler + Secret Manager). Not created until needed.

## 3. Environment variables (canonical list; validated in `src/core/env/env.ts`)

| Variable | Required | Example / values | Notes |
|---|---|---|---|
| `APP_ENV` | yes | `local` \| `staging` \| `production` | |
| `APP_URL` | yes | `https://rsl.example.com` | Used in links (share links) and trusted origins |
| `DB_CONNECTION_MODE` | yes | `hyperdrive` \| `pooled` \| `direct` | |
| `DATABASE_URL` | unless `hyperdrive` | `postgres://rsl_app.<ref>:<pw>@<host>:6543/postgres` | Runtime role |
| `DATABASE_MIGRATOR_URL` | CI/scripts only | `postgres://rsl_migrator.<ref>:<pw>@<host>:5432/postgres` | **Never** set in the app runtime |
| `HYPERDRIVE` (binding) | if `hyperdrive` | wrangler binding | |
| `AUTH_SECRET` | yes | 32+ random bytes (base64) | Better Auth secret |
| `AUTH_PROVIDER` | no | `better-auth` | |
| `STORAGE_PROVIDER` | yes | `none` \| `s3` \| `memory` | |
| `S3_ENDPOINT` | if `s3` | `https://<ref>.supabase.co/storage/v1/s3` | Supabase S3-compatible endpoint (GCS: `https://storage.googleapis.com`, R2: account endpoint) |
| `S3_REGION` | if `s3` | `ap-south-1` (the project region) | |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | if `s3` | Storage S3 access keys | Create them in Supabase → Storage → S3 access keys |
| `S3_BUCKET` | if `s3` | `rsl-media` | Private bucket |
| `S3_FORCE_PATH_STYLE` | if `s3` | `true` | Supabase needs path style |
| `DATABASE_URL_TEST` / `DATABASE_MIGRATOR_URL_TEST` | tests only | as above, test database | Truncated by integration tests |
| `CRON_SECRET` | yes | random | Header `Authorization: Bearer …` for `/api/cron/*` |
| `LOG_LEVEL` | no | `info` | |

Local values: `.env.local` (Node) and `.dev.vars` (workerd preview). Both are git-ignored. `.env.example` is committed with names only.

## 4. Release process

1. A PR is merged into `main` after CI passes.
2. GitHub Action `deploy-staging`: `pnpm db:migrate` (staging migrator URL) → `pnpm cf:deploy --env staging` → smoke test (`/api/health`).
3. Manual approval → `deploy-production`: back up schema `rsl` (§7) → migrate → deploy → smoke test.
4. Rename `CHANGELOG.md` `[Unreleased]` to the version and date. Record the deployment in the change record.

Migrations must be **backward compatible** with the previously deployed code (expand → deploy → contract).

## 5. Health and observability
- `/api/health` checks the DB (`select 1` as `rsl_app`) and returns `{ ok, version, env }`.
- Logs: Cloudflare Workers Logs (JSON lines from `core/logger`). An error tracking adapter (e.g., Sentry) is backlog and goes behind `core/logger`.

## 6. Scheduled jobs (`/api/cron/[job]`)

| Job | Schedule (IST) | Purpose |
|---|---|---|
| `day-close-reminder` | 21:30 daily | Flag stores whose business day is not closed (shown as a banner) |
| `reconcile-stock` | 03:00 Sunday | Run `reconcileBalances` for all stores and log differences |
| `cleanup` | 04:00 daily | Delete expired verifications, `pending` media older than 24 h, expired share links |

## 7. Backups
- Supabase automatic backups (project-wide).
- Weekly and pre-release: `pg_dump "$DATABASE_MIGRATOR_URL" --schema=rsl --no-owner --no-privileges -Fc -f rsl_<date>.dump`
  run in a GitHub Action → uploaded to the storage bucket `rsl-backups` (S3 adapter) → keep 12 weeks.
- Restore: `pg_restore --no-owner --role=rsl_migrator -d <target> rsl_<date>.dump` (then re-run grants from bootstrap).
