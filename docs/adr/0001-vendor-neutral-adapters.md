# ADR-0001: Vendor-neutral adapters; no Supabase SDK

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [03-architecture.md §6](../spec/03-architecture.md), [rsl-vendor-switch skill](../../.github/skills/rsl-vendor-switch/SKILL.md)

## Context
The DB, storage and (previously) auth for the existing e-commerce project are on Supabase. The owner may move to GCP or
another provider later and does not want the code bound to one vendor.

## Decision
- No `@supabase/*` packages. Postgres is accessed directly through Drizzle. Storage uses the S3 protocol. Auth is self-hosted.
- Every vendor capability sits behind an interface in `src/core/<capability>/` with implementations selected by env vars:
  `db` (connection mode), `auth` (AuthProvider), `storage` (StorageAdapter), `email` (EmailAdapter), `runtime`.
- ESLint blocks vendor SDK imports outside adapter folders.

## Alternatives considered
| Option | Why not |
|---|---|
| Supabase JS client + Supabase Auth + RLS | Deep lock-in (auth users, RLS policies tied to `auth.uid()`, storage API) |
| Firebase/GCP-native first | The data is already on Supabase. Same lock-in problem in reverse |

## Consequences
+ Moving vendors means config changes plus at most a new adapter file.
− We implement a few things Supabase gives for free (auth UI flows, signed URLs via S3 presign).
