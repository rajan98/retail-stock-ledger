---
name: rsl-client-data-import
description: Procedure to onboard a client's existing spreadsheets (including messy block-structured supplier ledgers like the original Excel) into Retail Stock Ledger - privacy rules, extraction to import templates, item de-duplication with aliases, review checkpoints with the user, and the import order (suppliers, items, price history, opening stock, opening balances). Use when migrating or onboarding a client's data.
---

# Client data import / legacy migration

Spec: [modules/data-import.md](../../../docs/spec/modules/data-import.md), [01-legacy-ledger-analysis.md](../../../docs/spec/01-legacy-ledger-analysis.md).

## Privacy rules (non-negotiable)
- Client files go in `data/<client-slug>/` (git-ignored). **Never commit** client files, extracted CSVs, or screenshots of them.
- Never paste client amounts, bank details or dues into docs, change records or commit messages (the repo is public).
- Delete local extracts after go-live when the user confirms.

## Step 1: Understand the files
1. List sheets, header rows and block patterns (bill blocks, total rows, payment rows, notes).
2. Compare them with the patterns in spec 01 §1. Note any new patterns in a local `data/<client>/NOTES.md` (not committed).
3. Ask the user: go-live date, which stores, whether the stock column is trustworthy (usually **no**, so plan a physical count).

## Step 2: Extract
Run `pnpm tsx scripts/import/legacy-ledger-extract.ts --in data/<client>/<file>.xlsx --out data/<client>/out`
(created in P10-T04. If the layout differs, extend the script with a new parser profile. Do not hand-edit outputs where a rule can be coded).
Outputs: `suppliers.csv`, `items_candidates.csv`, `price_history.csv`, `anomalies.csv`.

## Step 3: Clean items (most important)
1. Group spelling variants (normalized with the same rules as `normalizeAlias`) into one candidate. Keep **every** original
   spelling in the `aliases` column (pipe-separated).
2. Split identity: brand · item group · shade · pack size + pack unit · base unit. Generate the display name with the
   `buildItemDisplayName` format.
3. Fill GST % (latest from the bills) and HSN (ask the user or leave blank), MRP (latest), and selling price (if known).
4. Flag suspicious rows from `anomalies.csv` (rate outliers, duplicate lines, impossible dates) and **ask the user** to decide.
5. Produce the final `items.csv` in the template format. The user reviews it (checkpoint ✅).

## Step 4: Import (via the app's wizard, in this order)
1. `suppliers.csv` → 2. `items.csv` (with aliases) → 3. `price_history.csv` (source `legacy_import`. No stock or money effect)
→ 4. On go-live day: physical count sheet (export the item list with an empty qty column) → `opening_stock.csv` with unit
cost = the latest landed cost → 5. `opening_balances.csv` per supplier/customer, **confirmed against the party's own
statement** (checkpoint ✅).

## Step 5: Verify
- Item count = reviewed candidates. Search finds items by old spellings.
- Stock value total = the count sheet value. Supplier balances = the confirmed statements.
- Run 1–2 weeks in parallel with Excel. Log differences and fix the root causes.

## Step 6: Document
Change record (`type: config`) with **counts only** (items, suppliers, rows imported, anomalies resolved). No client data.
Add lessons learned to this skill and to spec `modules/data-import.md` if a new pattern appeared.
