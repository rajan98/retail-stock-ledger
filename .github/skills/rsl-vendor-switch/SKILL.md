---
name: rsl-vendor-switch
description: Procedure to move Retail Stock Ledger between vendors with minimal code change - Postgres (Supabase to Cloud SQL/Neon/self-hosted), object storage (Supabase Storage to GCS/R2/S3), auth library, email provider, and hosting (Vercel/Cloud Run). Use when the owner wants to change any provider.
---

# Switch a vendor

Principle ([ADR-0001](../../../docs/adr/0001-vendor-neutral-adapters.md)): vendors are only reachable through adapters in
`src/core/<capability>/`, selected by env vars. A switch = data move + config change (+ at most one new adapter file).
Always write a change record. Write an ADR when a default vendor changes.

## A. Database (Postgres → another Postgres)
Also use this to split RSL off the shared e-commerce project ([ADR-0015](../../../docs/adr/0015-vercel-first-hosting.md)).
1. Plan a maintenance window (stores should not post documents during the move). Announce it with a banner.
2. On the **new** DB: run `db/bootstrap/00_rsl_bootstrap.sql` (new passwords).
3. Dump only RSL from the old DB:
   `pg_dump "$OLD_MIGRATOR_URL" --schema=rsl --no-owner --no-privileges -Fc -f rsl_move.dump`
4. Restore: `pg_restore --no-owner --role=rsl_migrator -d "$NEW_MIGRATOR_URL" rsl_move.dump`
   Then re-run the `grant`/`alter default privileges` lines from bootstrap (restored objects are owned by `rsl_migrator`).
5. Verify: row counts per table match (`select relname, n_live_tup …` or `count(*)` per table), `pnpm db:migrate` reports no
   pending migrations, and `reconcileBalances` shows no differences.
6. Point the app to the new DB: change `DATABASE_URL` (role `rsl_app`, pooled or direct; the client already uses
   `prepare:false`) and `DIRECT_DATABASE_URL` (role `rsl_migrator`, session or direct) wherever they are set.
7. Smoke test (fresh-deployment Step 8). Keep the old DB read-only for 14 days, then drop schema `rsl` there.
Required extension: `pg_trgm` (available on Cloud SQL, Neon, RDS, and self-hosted).

## B. Object storage (Supabase Storage or S3-compatible → S3-compatible)
1. Create the new bucket (private) + access keys (GCS: HMAC keys for a service account. R2: API token with S3 credentials).
2. Copy objects with `rclone sync old:rsl-private new:rsl-private --checksum` (configure both as S3 remotes; Supabase
   Storage has an S3 endpoint for this). Object keys stay identical.
3. Set `STORAGE_PROVIDER=s3`, `S3_ENDPOINT`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
   `STORAGE_PRIVATE_BUCKET`, `S3_FORCE_PATH_STYLE`, and remove `SUPABASE_URL` / `SUPABASE_SECRET_KEY`. No code change.
4. Update `rsl_media_files.provider`/`bucket` with a one-off SQL migration (data-only, in a custom migration) if the values differ.
5. Verify a sample of images and attachments loads. Keep the old bucket for 30 days.
Non-S3 provider (rare): add `src/core/storage/<provider>.ts` implementing `StorageAdapter` and register it in `getStorage()`.

## C. Auth library
- Users, sessions and accounts live in our DB (`rsl_users`, `rsl_auth_*`), so they move with the DB automatically.
- Replacing Better Auth: implement `AuthProvider` in `src/core/auth/<lib>/`, map tables, and keep `rsl_users.id` stable (all FKs use it).
  If password hash formats are incompatible, have admins set new passwords or re-hash on next login. Write an ADR.

## D. Email
Email is not built in v1. When it is, add `src/core/email/<provider>.ts` implementing `EmailAdapter` (HTTP API only, so it works in serverless functions), register it, and set `EMAIL_PROVIDER` + keys.

## E. Hosting
| To | How |
|---|---|
| Vercel | `rsl-fresh-deployment` Step 6 |
| GCP Cloud Run | `rsl-gcp-docker-deployment` |

Cron jobs move with the host (Vercel Cron / Cloud Scheduler), calling `/api/cron/<job>` with `CRON_SECRET`.
Any other host (including Cloudflare Workers, removed by ADR-0015) needs a new ADR.

## Checklist
- [ ] Data verified (counts, reconcile, sample media)
- [ ] Env/config switched in every environment and CI
- [ ] `docs/spec/10-deployment-and-environments.md` updated. ADR if a default changed
- [ ] Change record + CHANGELOG + STATUS updated
- [ ] Old resources scheduled for decommission (date recorded in STATUS "Known gaps")
