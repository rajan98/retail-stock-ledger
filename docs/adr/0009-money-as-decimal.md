# ADR-0009: Money and quantities as decimals end-to-end

- **Status:** Accepted
- **Date:** 2026-12-31

## Context
Supplier rates have up to 6 decimals. GST splits and round-offs must be exact. JS floating point is unsafe.

## Decision
DB `numeric` (money 14,2 · rate 18,6 · qty 14,3 · pct 5,2). Drizzle returns strings. In code, all arithmetic goes through
`src/core/money` (decimal.js, ROUND_HALF_UP). Values are serialized as strings across the client/server boundary. Inputs use
string-based `MoneyInput`/`QtyInput`.

## Consequences
+ Exact results that match supplier bills.
− A little more ceremony (`D(x)`). Linting and review guard against `Number()` on money.
