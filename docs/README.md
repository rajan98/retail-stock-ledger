# Documentation map

This folder is the **single source of truth** for how RSL works and why. Code must match the spec. When it does not,
fix one of them in the same change.

## Where to find things

| Question | File |
|---|---|
| What is the product, who uses it, and what is in or out of scope? Glossary? | [spec/00-product-overview.md](spec/00-product-overview.md) |
| What was wrong with the old Excel ledger, and how does each column map to the new model? | [spec/01-legacy-ledger-analysis.md](spec/01-legacy-ledger-analysis.md) |
| What are the entities, documents, lifecycles, and ledger rules? | [spec/02-domain-model.md](spec/02-domain-model.md) |
| What is the tech stack, folder structure, layering, adapters, and request flow? | [spec/03-architecture.md](spec/03-architecture.md) |
| What tables, naming rules, data types, triggers, and migrations exist? | [spec/04-database.md](spec/04-database.md) |
| How do login, orgs, stores, roles, permissions, entitlements, and the store switcher work? | [spec/05-auth-tenancy-rbac.md](spec/05-auth-tenancy-rbac.md) |
| What are the layout, navigation, design system, and screen patterns? | [spec/06-ui-ux.md](spec/06-ui-ux.md) |
| **Does a function or component for X already exist?** | [spec/07-shared-code-registry.md](spec/07-shared-code-registry.md) |
| How do we test, and what quality gates apply? | [spec/08-testing-and-quality.md](spec/08-testing-and-quality.md) |
| What are the security rules? | [spec/09-security.md](spec/09-security.md) |
| What are the environments, env vars, hosting setup, and DB connections? | [spec/10-deployment-and-environments.md](spec/10-deployment-and-environments.md) |
| Who can unlock internal entries, and how do store types customize the UI? | [Spec 11: restricted access and store profiles](spec/11-restricted-access-and-store-profiles.md) |
| How does a business module work (rules, tables, screens, code map)? | [spec/modules/](#module-specs) |
| Why was a decision made? | [adr/](adr/README.md) |
| What do we build next, and in what order? | [plan/development-plan.md](plan/development-plan.md), [plan/STATUS.md](plan/STATUS.md) |
| What changed, when, and how? | [../CHANGELOG.md](../CHANGELOG.md), [changes/](changes/README.md) |

## Module specs

| Module | Spec | Code folder | Phase |
|---|---|---|---|
| Tenancy (orgs, stores, users) | [05-auth-tenancy-rbac.md](spec/05-auth-tenancy-rbac.md) | `src/modules/tenancy` | 01 |
| Platform admin (SaaS console) | [modules/platform-admin.md](spec/modules/platform-admin.md) | `src/modules/platform-admin` | 01 |
| Catalog (items, brands, units, prices) | [modules/catalog.md](spec/modules/catalog.md) | `src/modules/catalog` | 02 |
| Inventory (stock ledger, adjustments, counts) | [modules/inventory.md](spec/modules/inventory.md) | `src/modules/inventory` | 03 |
| Parties and party ledger (suppliers, customers, settlements) | [modules/parties-and-ledger.md](spec/modules/parties-and-ledger.md) | `src/modules/parties` | 04 |
| Purchasing (bills, returns, supplier payments, credit notes, deposits) | [modules/purchasing.md](spec/modules/purchasing.md) | `src/modules/purchasing` | 05 |
| Sales and invoicing (POS, daily summary, returns, receipts, print) | [modules/sales-and-invoicing.md](spec/modules/sales-and-invoicing.md) | `src/modules/sales` | 06 |
| Cash and expenses (expenses, day closing) | [modules/cash-and-expenses.md](spec/modules/cash-and-expenses.md) | `src/modules/cash` | 07 |
| Analytics and reports | [modules/analytics-and-reports.md](spec/modules/analytics-and-reports.md) | `src/modules/analytics` | 08 |
| Media and storage (images, attachments) | [modules/media-and-storage.md](spec/modules/media-and-storage.md) | `src/modules/media` + `src/core/storage` | 09 |
| Data import and onboarding | [modules/data-import.md](spec/modules/data-import.md) | `src/modules/data-import` | 10 |

## How to keep the docs useful

- Each module spec ends with a **Code map** (files, tables, routes, permissions, shared functions). Keep it accurate.
  That is how a future model finds the code it needs to change.
- Write plainly, prefer tables and lists, and give exact names (table, column, function, path).
- Use `rsl-documentation` skill for change records and ADRs.
