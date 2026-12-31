# ADR-0005: Better Auth behind an `AuthProvider` interface

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [05-auth-tenancy-rbac.md](../spec/05-auth-tenancy-rbac.md)

## Context
Supabase Auth must not be used (lock-in). The auth must store users and sessions in our own `rsl` schema, run on Workers and
Node, and be replaceable.

## Decision
Use **Better Auth** (open-source, self-hosted, Drizzle adapter, custom model and table names, DB-backed sessions and rate limits)
wrapped by `src/core/auth/provider.ts#AuthProvider`. Only `src/core/auth/better-auth/**` may import `better-auth`.
Authorization (orgs, roles, permissions) is **our own code**. We do not use Better Auth's organization plugin, so the
tenancy model stays independent of the auth library.

## Alternatives considered
| Option | Why not |
|---|---|
| Auth.js (NextAuth) | Credentials provider is discouraged and lacks DB sessions for credentials. Weaker fit |
| Hand-rolled sessions | Security risk and more code to maintain |
| Clerk / Auth0 / Supabase Auth | Vendor lock-in and per-user cost |

## Consequences
+ Users live in our DB, so they move with a `pg_dump`. Swapping the library = a new AuthProvider implementation + a user table migration.
− Password hashing is CPU-heavy on Workers (needs the Paid plan). Verify custom ID generation (UUID v7) at Phase 01.
