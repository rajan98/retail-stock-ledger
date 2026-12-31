# Retail Stock Ledger (RSL)

A multi-tenant retail inventory and ledger platform for small stores (paint, hardware, electrical…). It replaces
Excel ledgers with structured purchases (stock inward), sales (GST invoices plus a daily summary), stock tracking,
supplier and customer accounts, cash closing, and dashboards.

- **Status:** foundation (P00) built; database and deploy checks pending. Follows [docs/plan/development-plan.md](docs/plan/development-plan.md).
  Progress is tracked in [docs/plan/STATUS.md](docs/plan/STATUS.md).
- **Stack:** Next.js (App Router) · TypeScript · Drizzle ORM · PostgreSQL (Supabase-hosted, vendor-neutral) · Better Auth ·
  shadcn/ui · Cloudflare Workers (OpenNext). The app is also Vercel-compatible and Docker-ready.

## Start here

| You are… | Read |
|---|---|
| An AI agent or a new developer | [AGENTS.md](AGENTS.md) → [docs/README.md](docs/README.md) |
| Looking for how something works | [docs/spec/](docs/spec/) |
| Looking for why something was decided | [docs/adr/](docs/adr/README.md) |
| Looking for what changed and when | [CHANGELOG.md](CHANGELOG.md) → [docs/changes/](docs/changes/README.md) |
| Deploying | [.github/skills/rsl-fresh-deployment/SKILL.md](.github/skills/rsl-fresh-deployment/SKILL.md) |

Commands are listed in [AGENTS.md §7](AGENTS.md).
