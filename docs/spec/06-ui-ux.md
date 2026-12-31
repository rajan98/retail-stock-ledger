# 06: UI / UX

## 1. Principles

1. **Speed at the counter.** The sale and purchase entry screens are keyboard-first. Item search answers in under 300 ms. Common
   actions are at most 2 clicks away.
2. **One way to do a thing.** The same components (tables, line editors, pickers, totals panel) are used across modules (see
   [07-shared-code-registry.md](07-shared-code-registry.md)).
3. **Show money and stock clearly.** Indian number format (`₹1,25,998.00`), right-aligned numbers, red for negative
   stock and overdue amounts, and statuses shown as badges.
4. **Mobile-friendly for owners.** Dashboards, stock lookup, approvals and party balances work on phones. Heavy data entry is
   optimized for desktop or tablet.
5. **Forgiving.** Drafts autosave (purchase bills). There are confirmations before posting, cancelling or reopening a day.
   Errors are shown next to the field.

## 2. Layout

For enabled orgs only, an owner sees **Unlock restricted views** in the top bar (store pages and overview). After PIN
verification the top bar shows the view selector, the time left and **Lock now**. Later phases also label the scope on
every editor, posting confirmation and report. Use
[store presets](11-restricted-access-and-store-profiles.md#4-store-profiles) on the same screens.

Target layout (entries arrive with their phases):

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☰ RSL  [Purnima Enterprise › Purnima Hardware ▾]   [⌘K Search items, bills, parties]  [+ New Sale] [+ Purchase] [🔔] [👤] │  ← TopBar
├───────────────┬──────────────────────────────────────────────────────────────────────┤
│ SideNav       │ PageHeader: title · breadcrumbs · primary action · secondary actions │
│ Dashboard     │ ──────────────────────────────────────────────────────────────────── │
│ SELL          │ Content (DataTable / form / dashboard)                               │
│  New sale     │                                                                      │
│  Daily summary│                                                                      │
│  Sales        │                                                                      │
│  Returns      │                                                                      │
│  Customers    │                                                                      │
│  Receipts     │                                                                      │
│ BUY           │                                                                      │
│  Purchases    │                                                                      │
│  Returns      │                                                                      │
│  Suppliers    │                                                                      │
│  Payments     │                                                                      │
│ STOCK         │                                                                      │
│  Items        │                                                                      │
│  Stock        │                                                                      │
│  Adjustments  │                                                                      │
│  Stock counts │                                                                      │
│ MONEY         │                                                                      │
│  Expenses     │                                                                      │
│  Day closing  │                                                                      │
│ Reports       │                                                                      │
│ Settings      │                                                                      │
└───────────────┴──────────────────────────────────────────────────────────────────────┘
```

- The nav is **config-driven** (`src/components/layout/nav-config.ts`): each entry has a route, icon, permission,
  entitlement and/or roles, and is hidden when one is missing. Hiding is not authorization.
- **Current entries (P04):** Dashboard (`dashboard.view`), Overview (owners and admins); **Sell**: Customers
  (`party.read`); **Buy**: Suppliers (`party.read`); **Stock**: Items (`catalog.read`), Stock (`stock.read`), Adjustments
  (`stock.adjust`), Stock counts (`stock.count`), Catalog setup (`catalog.write`); **Money**: Opening balances
  (`org.settings.manage`); then Settings (`org.settings.manage`). Each phase adds its own routes to `NAV_ITEMS`.
- **Top bar (P01):** ☰ (phones), store switcher, restricted-view control, disabled global search (large screens), user
  menu (Change password, Platform console for the super admin, Log out). Quick actions (New Sale, Purchase) are deferred
  until their pages exist; notifications come later.
- Mobile: the SideNav becomes a sheet (☰ or **More**). The bottom bar shows up to 3 entries marked `bottomBar` plus
  **More**; today that is `Dashboard · Overview · Stock · More` (target: `Dashboard · New Sale · Stock · More`).
- Settings pages have section tabs: Organization · Stores · Users · Preferences (`SectionTabs`, filtered by permission).
- The platform console (`/platform`) has its own simple layout with tabs Organizations · Users · Audit (Usage in P08).
  Organization detail tabs: Overview · Entitlements · Stores · Members · Audit.
- Banners above the content: org trial/suspended (P01). Later: yesterday's day not closed, pending cheques due today.

## 3. Design system

- shadcn/ui with Tailwind theme tokens (`src/styles/globals.css`). Neutral base, one brand accent color, and dark mode supported.
- Typography: system font stack. Numbers use `tabular-nums`.
- Density: compact tables (row height 36 px) for data screens and normal spacing for forms.
- Icons: lucide-react only.
- Status badge colors: draft = gray, posted = green, cancelled = red/strikethrough, partial = amber, unpaid = red, paid = green.
- Empty states always offer the next action ("No items yet → Add item / Import from Excel").

## 4. Standard screen patterns

| Pattern | Used by | Components |
|---|---|---|
| **List page** | Items, sales, purchases, parties, adjustments, expenses… | `PageHeader` + `DataTable` (server pagination, sort, search and filters in the URL with nuqs, read server-side with `parseTableParams`; cards below `md`) + row actions + `ExportButton` (P08) |
| **Document editor** | Purchase bill, purchase return, sale, sale return, stock adjustment, stock count | `DocumentHeaderForm` + `DocumentLinesEditor` (configurable columns) + `DocumentTotalsPanel` + `PaymentSplitInput` (where relevant) + sticky action bar (Save draft · Post · Cancel) |
| **Document view** | All posted docs | Header summary, lines table, totals, settlements and payments, ledger effects tab, audit tab, actions (Print, Share, Cancel, Return) |
| **Party page** | Supplier, customer | Header with balance and aging chips · tabs: Statement · Bills/Sales · Payments/Receipts · Credit notes · Deposits · Details |
| **Master form** | Item, brand, category, supplier, customer, store, user | Dialog for small forms, full page for items |
| **Report page** | All reports | Filter bar (date range, store, brand, category, party) + summary cards + table + chart + export |
| **Dashboard** | Store, org, platform | `KpiCard` grid + `ChartCard`s + alert lists |

## 5. Key screens

### 5.1 New sale (POS), `/app/[org]/[store]/sales/new`
- Layout: left = item search and lines, right = customer, totals, payment and actions.
- `F2` focuses item search (`ItemCombobox`: matches name, SKU, alias and brand with fuzzy search, and shows stock on hand plus price).
  `Enter` adds the item with qty 1 and focuses qty. `↑/↓` moves between lines. `Del` removes a line.
- Customer defaults to **Walk-in**. You can type a name and phone (snapshot only), or pick or quick-add a named customer (needed for credit).
- Payment split: Cash (with "tendered" and "change to return"), UPI, Card, Bank, Cheque, Credit (only for named customers within the credit limit).
- `Ctrl+Enter` = Post & Print, `Ctrl+S` = Hold (draft), `Esc` = clear (with confirmation).
- After posting, choose: print A4, print thermal, share on WhatsApp (link) or start a new sale.

### 5.2 Daily summary, `/app/[org]/[store]/sales/daily-summary/new`
- Pick the date. The grid lists the store's **listed items** (filterable by brand or category) with qty-sold inputs, the price
  pre-filled from the selling price, and editable values.
- Below the grid: payment totals by mode (must equal the grand total). Post creates one `daily_summary` sale.

### 5.3 Purchase bill (stock inward), `/app/[org]/[store]/purchases/new`
- Header: supplier (shows its balance), supplier bill number + date, received date, a "prices include tax" toggle, due date (auto from terms).
- Lines: item search that **prefers aliases learned for this supplier**. The supplier's text can be pasted and remembered as an alias.
  Columns: qty, free qty, unit, rate, disc %, GST %, MRP, and computed taxable, tax and total. A warning shows when the rate deviates by more than the configured % from the last rate.
- Footer: bill discount, other charges (freight, loading), round-off, and totals with a CGST/SGST/IGST breakup.
- Attach a bill photo (if `media.attachments`). The draft autosaves every 10 s.
- Post → stock increases, payable increases, price history and MRP update (with a prompt to update the selling price when MRP changes).

### 5.4 Supplier payment, `/app/[org]/[store]/suppliers/payments/new`
- Supplier, date, amount, mode and reference. An optional **"discount received (CD)"** creates a linked cash-discount credit note.
- Allocation grid of open bills (oldest first) with FIFO auto-fill, editable per bill. The unallocated amount = advance.

### 5.5 Stock screen, `/app/[org]/[store]/stock`
- One row per item: on hand, unit, avg cost*, stock value*, selling price, MRP, reorder level, last purchase/sale and status
  chips (Low, Out, Negative, Dead). The item drawer shows the movement history (item card). *Requires `cost.view`.

## 6. Printing

- Print routes: `/app/[org]/[store]/sales/[id]/print?format=a4|thermal` and `/i/[token]?format=…` (public share).
- Separate CSS for A4 (`@page { size: A4 }`) and thermal (`@page { size: 80mm auto }`, plus 58 mm). Printing is done
  in the browser ("Save as PDF" covers the PDF need). No server-side PDF rendering ([ADR-0015](../adr/0015-vercel-first-hosting.md)).
- A GST tax invoice must show: store legal name, address, GSTIN and state; title "Tax Invoice" or "Bill of Supply";
  invoice number and date; customer name (+ GSTIN, address and place of supply for B2B); per-line HSN, qty, unit, rate,
  discount, taxable value, GST rate and amounts; totals with CGST/SGST/IGST; round-off; amount in words (Indian
  system); payment summary; footer (terms, bank/UPI details, signature).

## 7. Formatting and locale

| Thing | Format | Helper |
|---|---|---|
| Money | `₹1,25,998.00` (en-IN grouping, 2 decimals) | `formatMoney()` |
| Quantity | Up to 3 decimals, trailing zeros trimmed, followed by the unit code | `formatQty()` |
| Rate | Up to 6 decimals in purchase entry, 2 decimals elsewhere | `formatRate()` |
| Date | `dd/MM/yyyy`. Date-time `dd/MM/yyyy, hh:mm a` | `formatDate()`, `formatDateTime()` |
| Amount in words | "Rupees One Lakh Twenty-Five Thousand … Only" | `amountInWords()` |
| Percent | `18%` | `formatPct()` |

UI language: English only. Strings stay inside components; no i18n layer.

## 8. Accessibility
Radix primitives (keyboard and ARIA), visible focus rings, labels on all inputs, color is never the only signal
(badges carry text), and a contrast ratio of at least 4.5:1.
