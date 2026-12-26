# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.6.0`
**Current phase:** Phase 5 — Billing / Point of Sale (POS) (**Complete**)
**Next phase:** Phase 6 — Stockouts, Alerts & Intelligence Engine (**Not started**)

## 1. Executive Summary

KiranaIQ now includes a working, concurrency-safe **Billing / POS** module connected to real batch-level inventory using strict **FEFO (First Expiry, First Out)** allocation. All sales execute atomically inside one write transaction creating `sales`, batch-linked `sale_items`, and `sale_deduction` `stock_movements` while using optimistic compare-and-swap updates to prevent overselling. No new migration was required (`001`, `002`, `003` remain unmodified). All **`47/47`** isolated backend tests pass.

## 2. Implemented Features

### Phases 0–4 (Preserved)
- Monorepo scaffold, docs, permanent memory system, light-theme retail SaaS UI.
- Turso/libSQL foundation, migrations `001`–`003`, deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter).
- Store-scoped `products`, `suppliers`, `purchases` (atomic multi-item receiving), `inventory` (sellable vs. expired separation, opening stock, concurrent-safe adjustments/write-offs), and read-only `stock_movements` ledger.

### Phase 5 — Billing / Point of Sale (POS) (New)
- **Sales & POS API (`/api/sales`)** (accessible to `owner`, `manager`, and `cashier`, strictly store-scoped):
  - `GET /api/sales/catalog` — active store products with live `sellableQty` (excluding expired batches) and exact barcode/SKU match prioritization for USB keyboard-wedge scanners.
  - `POST /api/sales` — atomic FEFO checkout: reads authoritative prices from DB, merges duplicate product lines, excludes expired/archived items, splits across earliest-expiry batches first, uses optimistic CAS (`409 STOCK_MODIFIED_CONCURRENTLY`) to prevent concurrent overselling, validates integer-paise discount `<= subtotal`, generates unique `BILL-YYYYMMDD-<6HEX>` bill numbers, and writes `sales` + `sale_items` + `sale_deduction` `stock_movements` in one transaction.
  - `GET /api/sales` — paginated sales history with bill number search, payment method filter, and date range filters.
  - `GET /api/sales/:id` — full bill details with exact allocated batch codes and expiry dates.
- **Frontend (`client/src/`):**
  - `BillingPage.jsx` (`POS Checkout` & `Sales History` tabs) with auto-focused USB keyboard-wedge barcode scanner input (`Enter` adds exact match immediately).
  - `CartPanel.jsx` (quantity `-`/`+`/decimal input, remove, subtotal/discount/total, insufficient-stock blocking).
  - `CheckoutModal.jsx` (`cash` with optional tendered/change calc, `upi`, `card`).
  - `ReceiptModal.jsx` (clean `@media print` receipt displaying bill number, cashier, payment method, line items, and allocated batches).
  - `SalesHistoryTab.jsx` (search, date/payment filters, pagination, View Receipt).

## 3. Not Implemented Yet (Pending Later Phases)

- Stockout/missed-demand logging (`stockout_events`), sales velocity, expiry risk forecasting, reorder engine, alerts (`Phase 6`)
- Executive analytics dashboards & Recharts charts, camera barcode scanning (`Phase 7`)
- Gemini AI assistant, production Render + Turso deployment (`Phase 8`)

## 4. Latest Verified Test Results (Phase 5)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` | **PASS** | `Applied: 0 \| Skipped: 3` (no migration 004 needed) |
| `npm.cmd --prefix server run test` | **PASS** | **`47/47`** passed across 7 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`, `purchases: 6`, `inventory: 6`, `sales: 6`), `0` failed, `7554.2ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1671 modules`, `dist/assets/index-CyebvWeZ.css` (`34.84 kB`), `dist/assets/index-C8GbNKFS.js` (`434.68 kB`), `11.02s` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/sales` & `/api/sales/catalog` | **PASS** | HTTP `401` on both |
| Interactive browser verification | **NOT RUN** | Not claimed as completed |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| POS catalog endpoint returns up to 30 matches per search query | Low | Type product name/SKU/barcode to narrow results quickly |
| Receipt printing uses browser `window.print()` with `@media print` CSS | Good for standard/thermal browsers | Physically test against target 58mm/80mm thermal printer if deployed commercially |
| `credit` payment method exists in DB schema CHECK constraint but is intentionally omitted from POS checkout UI | Low | Add customer credit/udhar ledger workflow if needed post-v1 |
| Purchase & Opening Stock dropdowns load up to `limit: 100` active products | Medium for >100 SKUs | Replace with async searchable picker in a UX polish pass |
| Single-instance in-memory rate limiter; `recharts@2.15.4` deprecation warning; unused `HomePage.jsx` | Low | Documented previously |

## 6. Next Phase

**Phase 6 — Stockouts, Alerts & Intelligence Engine:**
Implement separate `stockout_events` missed-demand logging, deterministic backend services for sales velocity, days-of-stock remaining, expiry risk scoring, and reorder recommendations, plus persistent `alerts` and `alert_actions` tracking.
