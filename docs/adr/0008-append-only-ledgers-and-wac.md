# ADR-0008: Append-only stock and party ledgers with weighted-average cost

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [02-domain-model.md §4–5](../spec/02-domain-model.md)

## Context
The old Excel had a manually edited "stock left" and hand-calculated dues, which were never trustworthy. We need correct,
auditable stock and balances with simple costing that store owners understand.

## Decision
- Stock: `rsl_stock_movements` (append-only, source of truth) + `rsl_stock_balances` (cache updated in the same transaction).
- Money with parties: `rsl_party_ledger_entries` (append-only) + `rsl_settlements` for allocations.
- Valuation: **weighted-average cost per store per item**. COGS snapshot on each sale line.
- Corrections only through cancel → reversal entries. One writer function per ledger.

## Alternatives considered
| Option | Why not |
|---|---|
| FIFO / batch costing | More complex (lot tracking) and little benefit for paint/hardware retail. Can be added later with lots |
| Computing stock on the fly from documents only | Slow for POS lookups. A cache plus reconciliation gives both speed and truth |
| Mutable balances without a ledger | Not auditable. This is the Excel problem again |

## Consequences
+ Rebuildable, auditable, fast lookups.
− Later supplier credit notes do not retro-adjust WAC (documented simplification).
