# 2026-12-31-001: Initial planning: specification, architecture, phase plan, agent rules

- **Type:** docs
- **Phase / task:** planning (before P00)
- **Author:** AI assistant (Copilot SDK in VS Code) with the product owner
- **Status:** done

## Summary
Created the complete planning set for Retail Stock Ledger: the product spec, an analysis of the legacy Excel ledger, the
domain model, architecture, database design, auth/tenancy/RBAC, UI/UX, the shared code registry, testing, security,
deployment, 10 module specs, 11 ADRs, a 12-phase development plan with parallel-lane rules, AI agent rules (AGENTS.md),
8 skills and 3 custom agents. No application code yet.

## Approach
- Analyzed the client's Excel ledger (one sheet per supplier, block-structured bills with free-text payments, credit
  notes and deposits) and derived requirements from 22 concrete problems ([spec 01](../spec/01-legacy-ledger-analysis.md)).
  The repo is public, so no amounts, bank details or dues were copied.
- Owner decisions captured: both bill-wise and daily-summary sales. Customer credit with a walk-in default. GST invoices
  (A4 + thermal) + WhatsApp share. Cloudflare-first hosting (Workers via OpenNext, since next-on-pages is deprecated), Vercel-compatible,
  Docker/GCP skill prepared but no Dockerfile. Schema `rsl` + `rsl_` prefix. No barcode in v1. Multiple users per store.
- Vendor neutrality through adapters (DB connection mode, AuthProvider/Better Auth, S3-compatible storage via aws4fetch,
  email), business logic in TypeScript, and only two approved trigger functions.
- Sequential phases by default, with three safe parallel windows (W1: P09 core during P02–P04. W2: P05 ∥ P06. W3: P07 ∥ P10)
  and explicit migration-regeneration rules.

## Files touched
| Path | Change |
|---|---|
| `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md` | added: agent rules and entry points |
| `README.md`, `CHANGELOG.md`, `.gitignore` | added/modified |
| `docs/README.md` | added: documentation map |
| `docs/spec/00…10-*.md` | added: core specification |
| `docs/spec/modules/*.md` (10 files) | added: module specs |
| `docs/adr/*` (README, template, 0001–0011) | added |
| `docs/plan/development-plan.md`, `docs/plan/STATUS.md`, `docs/plan/phases/phase-00…11-*.md` | added |
| `docs/changes/README.md`, `docs/changes/_template.md`, this file | added |
| `.github/skills/*/SKILL.md` (8 skills) | added |
| `.github/agents/*.agent.md` (3 agents) | added |

## Database changes
None (design only. See [04-database.md](../spec/04-database.md)).

## Shared files touched
None (no code).

## Spec / docs updated
All created in this change.

## Tests
None (documentation only).

## Follow-ups / known gaps
- Open questions are listed in [STATUS.md](../plan/STATUS.md).
- Exact library versions get pinned in P00-T01.
- Better Auth custom ID and table mapping must be verified in P01-T01.
