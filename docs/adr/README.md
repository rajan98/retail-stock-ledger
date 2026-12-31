# Architecture Decision Records (ADR)

An ADR records **one** significant decision: its context, the decision, the alternatives considered and the consequences.
ADRs are never deleted. To change a decision, add a new ADR that **supersedes** the old one and set the old one's status to
`Superseded by ADR-XXXX`.

When to write one: a new dependency or vendor, a new DB trigger/function/view, a change to layering or module
boundaries, a change to tenancy/auth/security model, or any rule in AGENTS.md §3 being changed.

How: copy [0000-template.md](0000-template.md) to `NNNN-short-title.md` (next number), fill it in, link it from the table below
and from the relevant spec section, and mention it in your change record.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-vendor-neutral-adapters.md) | Vendor-neutral adapters; no Supabase SDK | Accepted |
| [0002](0002-orm-drizzle.md) | Drizzle ORM + postgres.js | Accepted |
| [0003](0003-schema-rsl-and-prefix.md) | Dedicated `rsl` schema + `rsl_` prefix in the shared database | Accepted |
| [0004](0004-logic-in-code-minimal-triggers.md) | Business logic in TypeScript; minimal approved triggers; no PG enums | Accepted |
| [0005](0005-auth-better-auth-behind-adapter.md) | Better Auth behind an `AuthProvider` interface | Accepted |
| [0006](0006-storage-s3-compatible-adapter.md) | Object storage through an S3-compatible adapter | Accepted (amended by ADR-0015) |
| [0007](0007-hosting-cloudflare-opennext.md) | Host on Cloudflare Workers via OpenNext; stay Vercel/Docker compatible | Superseded by ADR-0015 |
| [0008](0008-append-only-ledgers-and-wac.md) | Append-only stock/party ledgers with weighted-average cost | Accepted |
| [0009](0009-money-as-decimal.md) | Money and quantities as decimals end-to-end | Accepted |
| [0010](0010-path-based-tenant-routing.md) | Tenant (org/store) in the URL path | Accepted |
| [0011](0011-sequential-phases-optional-parallel-lanes.md) | Sequential phases with limited parallel lanes | Accepted |
| [0012](0012-restricted-entry-visibility.md) | Owner-only restricted views within one ledger | Accepted |
| [0013](0013-admin-provisioned-accounts.md) | Admin-provisioned accounts, no email in v1 | Accepted |
| [0014](0014-subagents-within-phases.md) | Parallel subagents inside a phase | Accepted |
| [0015](0015-vercel-first-hosting.md) | Host on Vercel first; share the e-commerce Supabase project | Accepted (amended by ADR-0016) |
| [0016](0016-embedded-test-database.md) | Tests use a throwaway embedded Postgres | Accepted |
