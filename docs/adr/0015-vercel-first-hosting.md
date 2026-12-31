# ADR-0015: Host on Vercel first; share the e-commerce Supabase project

- **Status:** Accepted (test database part amended by [ADR-0016](0016-embedded-test-database.md))
- **Date:** 2026-12-31
- **Related:** supersedes [ADR-0007](0007-hosting-cloudflare-opennext.md); amends [ADR-0006](0006-storage-s3-compatible-adapter.md);
  [spec 10](../spec/10-deployment-and-environments.md); [change record](../changes/2026-12-31-005-vercel-first.md)

## Context
The owner already runs an e-commerce app on Vercel with Supabase and wants the same simple setup for RSL, with the same
environment variable names. ADR-0007 chose Cloudflare Workers, which adds Wrangler, OpenNext, Hyperdrive, a runtime
abstraction and Linux-only builds.

## Decision

### Hosting
- Host on **Vercel** first (Node runtime, serverless). Deploys use the Vercel Git integration, when the owner decides to deploy.
- Docker / GCP Cloud Run stays possible later through the
  [rsl-gcp-docker-deployment skill](../../.github/skills/rsl-gcp-docker-deployment/SKILL.md).
- **Cloudflare support is removed** from the code: Wrangler, OpenNext, Hyperdrive, `src/core/runtime`, the `cf:*`
  scripts and the deploy guard script. Background work uses `after()` from `next/server`.
- Portability rules: no runtime filesystem writes, no in-process timers or background workers, no reliance on
  `middleware.ts`/`proxy.ts` for auth, one lazily created DB client per server instance (never connect at import time),
  no server-side PDF or image processing, heavy work chunked.
- GitHub Actions CI runs only manually (`workflow_dispatch`) and never deploys. There are no deploy workflows.

### Database
- RSL shares the e-commerce Supabase project's database: schema `rsl`, roles `rsl_app` / `rsl_migrator`, no access to
  `public` ([ADR-0003](0003-schema-rsl-and-prefix.md)). The e-commerce `db:reset` only touches the `public` and `drizzle` schemas.
- No separate test database for now. Integration tests may use the same database with `RSL_ALLOW_SHARED_TEST_DB=true`.
  They `TRUNCATE` `rsl` tables, so **once real RSL data exists, switch this off and use a separate test database.**
- The isolation test checks that `rsl_app` has no privileges on any table in `public`.
  `db/bootstrap/dev_isolation_fixture.sql` is only for CI and Docker databases, never for the shared project.
- Split RSL into its own database or project later if load or the business warrants it.

### Storage (built in Phase 09; amends ADR-0006)
- Add a `supabase` storage provider that calls the Supabase Storage REST API with `fetch`. **No `@supabase/*` SDK.**
- Configuration: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `STORAGE_PRIVATE_BUCKET` (default `rsl-private`, a separate
  private bucket in the shared project).
- The `s3` provider stays for portability.
- The secret key has **project-wide access, including the other app's data**. It is server-only and used only by the
  storage adapter.

## Alternatives considered
| Option | Why not |
|---|---|
| Cloudflare Workers + OpenNext (ADR-0007) | More moving parts than the owner wants; differs from their existing app |
| Docker on Cloud Run now | Not needed yet; the skill keeps the path open |
| Separate Supabase project for RSL now | Extra cost and setup before there is any real data |
| Only the S3 provider for storage | The owner's existing setup uses a Supabase URL and secret key |

## Consequences
+ Same hosting and variable names as the owner's other app. Local builds work on Windows. Less code.
− Both apps share database capacity, backups and outages.
− `public` isolation covers table privileges. Postgres lets every role execute functions by default, so review
  `SECURITY DEFINER` functions in `public`.
− A leaked storage secret key exposes the whole Supabase project.
− Vercel plan terms and limits (the Hobby plan is for non-commercial use) must be checked before go-live.
