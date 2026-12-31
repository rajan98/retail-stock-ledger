# 00: Product overview

## 1. Vision

Give small retail store owners one clean, reliable place to answer these questions every day:
*What do I have in stock? What did I sell today and how much did I earn? What do I owe each supplier? Who owes me
money? Which items should I reorder?* That replaces the hand-maintained Excel ledgers they use now (see
[01-legacy-ledger-analysis.md](01-legacy-ledger-analysis.md)).

RSL is built as a **SaaS platform**. The platform owner (super admin) onboards organizations, decides their limits and
features, and each organization runs one or more stores.

## 2. Personas

| Persona | Example | Main needs |
|---|---|---|
| **Platform super admin** | The product owner | Onboard organizations, set store and user limits, enable features (images…), suspend orgs, view usage |
| **Org owner** | Owner of "Purnima Enterprise" | Switch between stores (Purnima Hardware, Purnima Electronics), see consolidated numbers, manage users, settle supplier dues, see profit |
| **Store manager** | Staff member who handles stock | Enter purchase bills when a shipment arrives, adjust stock, manage items and prices, record supplier payments |
| **Cashier** | Counter staff | Make sales fast (bill-wise or end-of-day summary), take payments (cash/UPI/card/credit), print or share invoices, collect customer dues |
| **Viewer / accountant** | CA, family member | Read-only reports, GST summaries, exports |

## 3. Scope

### In scope (v1, Phases 00–11)
- General retail with configurable per-store profiles, including hardware, paint and electronics. Optional owner-only
  internal entries share the same books and dashboard. See [Spec 11](11-restricted-access-and-store-profiles.md).
- Multi-tenant SaaS: organizations → stores → users with roles; per-org entitlements (max stores, max users, feature toggles).
- Store switcher in the top bar, so a user can access many stores and organizations.
- Item catalog with brand, category, item group, pack size, shade, unit, HSN, GST rate, MRP, store selling price,
  reorder level, supplier aliases (messy names on supplier bills map to one item), and price history.
- **Stock inward** through purchase bills (one shipment = one bill): GST (CGST/SGST or IGST), line and bill discounts,
  freight and other charges, free quantity, round-off, and bills entered inclusive or exclusive of tax.
- Purchase returns (debit notes), supplier payments with allocation to bills (partial payments and lump sums),
  supplier credit notes (scheme, rate difference, cash discount), supplier security deposits, supplier statement, payables aging.
- **Sales**: (a) bill-wise GST tax invoices (A4 PDF and 80 mm thermal print, shareable on WhatsApp through a link),
  and (b) a quick **end-of-day item-wise daily summary**. Split payments (cash/UPI/card/bank/cheque/credit).
  **Walk-in ("flying") customer** by default, named customers for credit (khata), credit limits, sales returns,
  customer receipts, customer statement, receivables aging.
- Inventory: append-only stock ledger, weighted-average cost, opening stock, adjustments (damage, loss, internal
  use), physical stock counts, low-stock and dead-stock views.
- Cash: expenses, day closing (expected vs counted cash), locking closed days.
- Dashboards (store, organization, platform), reports with CSV/XLSX export, GST summaries for filing (helpers, not e-filing).
- Media: item images and bill photo attachments behind a per-org feature toggle, through a vendor-neutral storage adapter.
- Data import: CSV/XLSX import wizard (items, suppliers, customers, opening stock, opening balances) plus a legacy
  Excel migration procedure.
- Audit log for every important action.

### Out of scope for v1 (backlog; see [plan/development-plan.md](../plan/development-plan.md) §7)
Barcode scanning and label printing · purchase orders · stock transfers between stores · tinting machine and colorant
consumption · loyalty points for painters and contractors · offline POS · non-English UI · email sending · Tally export · GST e-invoice and
e-way bill and return e-filing · WhatsApp/SMS API messaging · subscription billing for the SaaS · impersonation.

## 4. Non-functional requirements

| Area | Requirement |
|---|---|
| Portability | No vendor SDK lock-in. DB = plain Postgres through Drizzle. Auth, storage, email and hosting sit behind adapters ([ADR-0001](../adr/0001-vendor-neutral-adapters.md)). |
| Shared DB | Shares a Supabase Postgres database with another project. Everything lives in schema `rsl` with the `rsl_` prefix ([ADR-0003](../adr/0003-schema-rsl-and-prefix.md)). |
| Hosting | Cloudflare Workers through OpenNext first. Must also run on Vercel and in Docker (GCP Cloud Run) without code changes ([ADR-0007](../adr/0007-hosting-cloudflare-opennext.md)). |
| Performance | POS item search < 300 ms p95; posting a 30-line bill < 1.5 s p95; dashboards < 2 s for one store with 1 year of data. |
| Scale (design target) | ≤ 200 orgs, ≤ 5 stores per org, ≤ 20k items per org, ≤ 500 sales per store per day. |
| Correctness | Money is never a float. Stock and money are append-only ledgers and can always be rebuilt from documents. |
| Usability | Keyboard-first data entry for sales and purchases, mobile-friendly for owners checking dashboards, Indian number formatting (₹1,25,998.00), dd/MM/yyyy dates. |
| Locale | India first: INR, GST, April–March financial year, `Asia/Kolkata` default timezone (per-store setting). |
| Documentation | Every change is documented ([AGENTS.md](../../AGENTS.md) §4–5). |

## 5. Glossary

| Term | Meaning |
|---|---|
| **Organization (org)** | A tenant, i.e. a business owner entity (e.g., *Purnima Enterprise*). Owns stores, catalog, suppliers and customers. |
| **Store** | A physical shop under an org (e.g., *Purnima Hardware*). Stock, purchases, sales and cash are per store. |
| **Item** | A sellable, stockable SKU, e.g. "Fevicol Marine NF 2 Kg". One shade + one pack size = one item. |
| **Item group** | A family of items for reporting, e.g. "Fevicol Marine NF" groups 500 g / 1 kg / 2 kg / 5 kg / 10 kg. |
| **Alias** | An alternative name for an item as written on a supplier bill or a legacy sheet ("Fevocol HeatX NF 1Lit"). |
| **Base unit** | The unit stock is counted in for an item (PCS, BAG, KG, LTR…). Quantities can have 3 decimals. |
| **Purchase bill** | A supplier invoice that is recorded when a shipment arrives. Posting it adds stock and creates a payable. |
| **Purchase return / debit note** | Goods sent back to a supplier. Reduces stock and the payable. |
| **Supplier credit note** | A credit from the supplier with no goods movement: scheme, rate difference, cash discount (CD). |
| **Supplier deposit** | Money given to a supplier that is not for a bill, e.g. a security deposit for a tinting machine. |
| **Settlement / allocation** | Linking a payment, credit note or return to the specific bills (or sales) it pays off. |
| **Sale (invoice)** | A bill-wise sale to a customer. Prints as a GST tax invoice. |
| **Daily summary** | A single sale document entered at end of day with item-wise quantities sold to walk-in customers. |
| **Walk-in / flying customer** | The default system customer for anonymous counter sales. It can never have credit. A name and phone can be printed without creating a customer. |
| **Khata / customer credit** | Selling on credit to a named customer. Tracked in the customer ledger with a credit limit. |
| **Receipt** | Money received from a customer against dues. |
| **Stock ledger** | Append-only table of every stock movement (`rsl_stock_movements`). |
| **Party ledger** | Append-only table of every money movement with suppliers and customers (`rsl_party_ledger_entries`). |
| **WAC** | Weighted Average Cost, the valuation method for stock and cost of goods sold (COGS). |
| **COGS / gross profit** | Cost of goods sold (WAC at time of sale) / sale taxable value − COGS. |
| **Posting** | Finalizing a draft document. It writes ledger entries and becomes immutable. |
| **Cancellation** | Voiding a posted document by writing reversal entries. |
| **Day closing** | End-of-day cash reconciliation for a store. Locks that business date. |
| **Business date** | The calendar date in the store's timezone that a transaction belongs to. |
| **Entitlement** | A per-org limit or feature switch set by the super admin (e.g., `stores.max`, `media.item_images`). |
| **Setting** | An org- or store-level preference set by the org (e.g., negative stock policy, invoice prefix). |
| **FY** | Indian financial year, 1 April – 31 March, written as `2026-27`. |
| **HSN** | Harmonized System of Nomenclature code printed on GST invoices. |
| **ITC** | Input Tax Credit: GST paid on purchases that a regular GST-registered store can claim. |
