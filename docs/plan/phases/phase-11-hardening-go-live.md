# P11: Hardening and go-live

- **Goal:** production-ready: secure, fast enough, backed up, documented runbooks, first client live.
- **Depends on:** all previous phases · **Parallel:** no
- **Read first:** [09-security.md](../../spec/09-security.md), [08-testing-and-quality.md §6](../../spec/08-testing-and-quality.md), [10-deployment-and-environments.md](../../spec/10-deployment-and-environments.md)

## Tasks

### P11-T01 Security review
Run a security review (the `rsl-reviewer` agent with the security checklist + `/security-review`). Fix the findings. Verify headers/CSP,
rate limits, tenant isolation suite coverage (every module), share link and upload rules, secrets handling, and DB role privileges.

### P11-T02 Performance
Load dataset seed (20k items, 2 stores, 1 year of sales). Measure the budgets from spec 00 §4. Optimize queries and indexes. Add
summary tables only through an ADR. Record the results in a change record.

### P11-T03 Operations
Backup job (`pg_dump --schema=rsl` weekly + pre-release → storage), a restore drill into a scratch DB, the Vercel release
steps of spec 10 §4 (no automated deploy workflow), `/api/health` monitoring, and runbooks in `docs/ops/` (deploy, rollback, restore,
rotate secrets, onboard client, incident checklist).

### P11-T04 UAT and go-live (first client)
Before any real data: make sure no `*_TEST` URL points at the production database and `RSL_ALLOW_SHARED_TEST_DB` is unset
([ADR-0016](../../adr/0016-embedded-test-database.md)). Onboard the first org with the `rsl-client-data-import` skill. Physical count → opening stock. Supplier-confirmed opening balances.
Two weeks of parallel run with Excel. Fix the issues found. Production go-live. Cut release `1.0.0` in CHANGELOG.

## Acceptance criteria
- [ ] No open high or critical security findings.
- [ ] Performance budgets met (or ADR-approved exceptions).
- [ ] A restore drill was completed and documented.
- [ ] The first client operates without Excel for one full week.

## Docs to update
09-security, 10-deployment, `docs/ops/*` (new), STATUS, change records, CHANGELOG (release).

## Handoff notes
_(fill at end)_
