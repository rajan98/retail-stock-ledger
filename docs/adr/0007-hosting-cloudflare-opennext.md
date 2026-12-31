# ADR-0007: Host on Cloudflare Workers via OpenNext; stay Vercel/Docker compatible

- **Status:** Superseded by [ADR-0015](0015-vercel-first-hosting.md)
- **Date:** 2026-12-31
- **Related:** [10-deployment-and-environments.md](../spec/10-deployment-and-environments.md)

## Context
The owner prefers Cloudflare (originally "Cloudflare Pages"), may use Vercel, and may move to GCP. For full-stack Next.js,
Cloudflare now runs SSR on **Workers**. `@cloudflare/next-on-pages` is deprecated and archived. Pages only fits static sites.
Cloudflare's newer `vinext` (Vite re-implementation of Next.js) is still beta.

## Decision
- Deploy with **`@opennextjs/cloudflare`** on Workers (`nodejs_compat`) + **Hyperdrive** for Postgres pooling.
- Keep the code host-agnostic: standard `next build`, no Cloudflare-only APIs outside `src/core/runtime`, no
  `middleware.ts`/`proxy.ts` auth, no runtime filesystem, no server-side PDF or image processing, chunked heavy work.
- Vercel works with `DB_CONNECTION_MODE=pooled`. Docker/Cloud Run is prepared by a skill when needed.

## Alternatives considered
| Option | Why not |
|---|---|
| next-on-pages | Deprecated, edge-runtime only |
| vinext | Beta. Re-implements Next.js, so standard `next build` portability to Vercel/Docker is less certain |
| Vercel only | Owner wants Cloudflare first |

## Consequences
+ Cheap, global, and the same codebase runs on three hosts.
− Workers limits (128 MB memory, CPU time), so the Paid plan is needed. Imports and exports run client-side. Printing is browser-based.
