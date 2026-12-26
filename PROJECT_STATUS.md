# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.8.0`
**Current phase:** Phase 7 — Business Analytics, Trends & Camera Barcode Scanning (**Complete**)
**Next phase:** Phase 8 — Gemini AI Assistant, Hardening & Deployment (**Not started**)

## 1. Executive Summary

KiranaIQ now provides a complete database-backed **Business Analytics & Trends** platform (Recharts v3) with batch-level COGS, Hamilton proportional bill-discount allocation, honest gross-profit accounting, inventory/supplier/stockout analytics, product drill-downs, a live **Dashboard**, and **browser camera barcode scanning** (native `BarcodeDetector` + lazy-loaded `@zxing/browser` fallback) integrated into POS and Products. All **`62/62`** isolated backend tests and the Vite production build pass with zero new schema migrations (`001`–`003` untouched).

## 2. Implemented Features

### Phases 0–6.1 (Preserved)
- Monorepo scaffold, libSQL migrations `001`–`003`, deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter).
- Store-scoped `products`, `suppliers`, `purchases`, `inventory`, read-only `stock_movements` ledger, **POS Billing** (`/api/sales`, `/billing`) with keyboard-wedge USB scanner, FEFO batch splitting, and printable receipts.
- **Stockouts, Intelligence & Alerts (`/api/stockouts`, `/api/intelligence`, `/api/alerts`):** Cumulative FEFO expiry forecasting, Capital-at-Risk & MRP-capped cost-floor discount guidance, smart reorder hardening, observed-history tracking, role-guarded alert actions, lifecycle auto-resolution/suppression, and searchable stockout logging.

### Phase 7 — Business Analytics, Trends & Camera Barcode Scanning (New)
- **Analytics API (`/api/analytics`):**
  - `GET /overview`: 8 KPI cards with previous equivalent period comparisons (`grossSales`, `discounts`, `netSales`, `billCount`, `avgBillValue`, `unitsSold`, `grossProfit`, `grossMarginPct`), daily/weekly/monthly trend buckets in store timezone, payment breakdown, stockout summary.
  - `GET /products`: Top 10 by revenue/quantity/profit, rising & declining SKUs, slow-moving SKUs (Phase 6.1), and category profitability/share breakdown.
  - `GET /products/:productId`: Product drill-down (KPIs vs previous, daily chart, batches, stockout summary).
  - `GET /operations`: Inventory valuation (strictly excluding expired/quarantined from sellable), expiry write-offs, Capital-at-Risk, stock movement trends, supplier/purchasing spend (no join multiplication), and stockout analytics strictly separating confirmed missed qty, unquantified shelf-empty sightings, and low-confidence heuristic estimates.
- **Exact Profitability Math:** `sale_items.batch_id → batches.unit_cost_paise` COGS + Largest-Remainder (Hamilton) proportional bill-level discount allocation in integer paise; clearly disclosed as gross profit before tax/opex with cost-completeness warnings.
- **Frontend (`client/src/`):** Upgraded `recharts` to `v3` and added `@zxing/browser`. Built `SalesAnalyticsPage` (3 tabs, `7d`/`30d`/`90d`/`Custom`/category/granularity filters), `ProductDrilldownModal`, live `DashboardPage` (honest empty states when no data exists), and `CameraBarcodeScannerModal` integrated into `BillingPage` (POS) and `ProductsPage` (catalog search).

## 3. Not Implemented Yet (Pending Phase 8)

- Gemini AI natural-language explanations grounded in `metrics_snapshot_json`
- Production Render + Turso deployment & bundle chunk splitting optimization

## 4. Latest Verified Test Results (Phase 7)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` | **PASS** | `Applied: 0 \| Skipped: 3` (no new migration needed) |
| `npm.cmd --prefix server run test` | **PASS** | **`62/62`** passed across 9 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`, `purchases: 6`, `inventory: 6`, `sales: 6`, `intelligence: 9`, `analytics: 6`), `0` failed, `7674.4618ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `2526 modules`, `index-1Z7oWzXt.css` (`40.10 kB`), `esm-VhSIMpCo.js` (`458.40 kB`, lazy ZXing), `index-sBKa23Wd.js` (`1,037.65 kB`), `14.21s` *(chunk >500 kB warning noted)* |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/analytics/{overview,operations,products}` | **PASS** | HTTP `401` on all three |
| Interactive browser / live camera testing | **NOT RUN** | Chrome remote debugging (`DevToolsActivePort`) & physical camera unavailable in CLI environment |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| Main client JS bundle is `1,037.65 kB` (minified) with Vite chunk-size warning (Recharts v3 + Lucide) | Low–Medium | Route-level `React.lazy()` code splitting in Phase 8 hardening |
| Camera barcode scanning requires HTTPS or `localhost` and a physical camera; untested in live Chrome here | Low | Manually verify on laptop webcam & Android Chrome before commercial rollout |
| Gross profit excludes GST/taxes and operating expenses (not tracked in schema) | Low | Clearly disclosed on Analytics UI |
| `Purchase` & `Opening Stock` modal dropdowns still fetch `limit: 100` active products; single-instance rate limiter; unused `HomePage.jsx` | Low | Documented previously |

## 6. Next Phase

**Phase 8 — Gemini AI Assistant, Hardening & Deployment:**
Integrate Gemini API strictly grounded in `metrics_snapshot_json` with deterministic fallback, add route-level code splitting and final security hardening, and deploy backend & frontend to Render backed by Turso.
