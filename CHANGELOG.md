# Changelog

All notable changes to **KiranaIQ** will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [Unreleased]

### Changed / Optimized (Gemini Response Latency Optimization)
- Configured model-safe `buildGeminiGenerationConfig(model)` in `server/src/services/aiService.js`: Gemini 3.x (`gemini-3.8-flash`) now uses `thinkingConfig: { thinkingLevel: "LOW" }`, omits unsupported `temperature`, and preserves `maxOutputTokens: 700` (non-Gemini-3 models retain `temperature: 0.2`).
- Increased default `GEMINI_TIMEOUT_MS` from `15000` to `30000` ms across `env.js`, `render.yaml`, `.env.example`, `server/.env.example`, and `docs/DEPLOYMENT_GUIDE.md`.
- Deduplicated `buildStoreAiContext()` data fetching via optional `preloaded` parameters across `intelligenceService.js` and `analyticsService.js` (**31 → 15 SQL queries, −51.6%** per `/api/ai/ask` request, identical snapshot data).
- Improved `fallbackReason` diagnostics for request timeouts (includes configured `timeoutMs`) and `MAX_TOKENS` empty completions.
- Expanded `server/test/ai.test.js` (`76/76` server tests passing; frontend build clean). Live Gemini generation remains pending Render redeploy.

### Planned
- Confirm live Gemini `mode: "gemini"` response on staging after Render redeploy, plus production deploy and manual browser/webcam/printer QA.

## [0.9.3] - 2026-12-26

### Added / Hardened (Phase 9 — Deployment Preparation)
- Hardened `render.yaml` (`npm install --omit=dev` for API, `npm install --include=dev && npm run build` for Static Site, cache headers for `/index.html` and `/assets/*`, session TTL env vars).
- Unified `new URL(...).origin` normalization across `env.js` and `app.js` CORS/CSRF guards; added `getProductionConfigWarnings()`.
- Added `0.0.0.0` binding, `SIGTERM`/`SIGINT` graceful shutdown (`closeDbClient()`), and `finally` client cleanup in `migrate.js` / `seed.js`.
- Added read-only `server/src/db/preflight.js` (`npm run deploy:check`) checking DB connectivity and `schema_migrations` without leaking secrets.
- Rewrote `docs/DEPLOYMENT_GUIDE.md` with step-by-step staging deployment runbook and smoke checklist.

## [0.9.2] - 2026-12-26

### Fixed (Local V1 QA — Expiry Clearance Discount Workflow)
- Separated **Apply clearance price in KiranaIQ** (`applyDiscount: true`, atomically updates `products.selling_price_paise` across Products, POS, Expiry Intelligence, and future Sales Analytics) from **Record offline discount only** (`applyDiscount: false`, audit note only) and explicit **Resolve vs. Keep Acknowledged** control (`resolveAlert`).
- Enforced strict server-side pricing guards (strict price reduction, MRP ceiling, `400 BELOW_COST_FLOOR` unless confirmed, `expiry_risk` alerts only, `owner`/`manager` role) and rich audit history (`₹old → ₹new`, % off, cost-floor status).
- Added `ApplyDiscountModal.jsx`, price-updated / offline-discount pills in `AlertsPage.jsx`, and `At cost floor` label in `ExpiryIntelligencePage.jsx`.
- Added cross-module regression test verifying price propagation across Products, POS catalog/checkout, Expiry Intelligence (`16%` → `3%`), and Sales Analytics (`₹26` net, `₹25` COGS, `₹1` gross profit) — total **`74/74 PASS`**.

## [0.9.1] - 2026-12-26

### Fixed (Local V1 QA — Smart Reorder UI Visibility)
- Exposed backend-computed `topReorderSuggestions` and `skippedReorderReviews` in a new **Smart Reorder** tab at `/purchases?tab=reorder` (`SmartReorderTab.jsx`), reusing `GET /api/intelligence/overview` with zero duplicate math.
- Added optional `prefill` prop to `PurchaseFormModal.jsx` so clicking **Receive** opens the purchase form pre-populated with supplier, product, and recommended order qty.
- Added direct `/purchases?tab=reorder` discovery links in `AlertsPage.jsx` (with live badge count) and `DashboardPage.jsx`.
- Added deterministic regression test for the Amul Taaza Milk 500ml expiry-exclusion case (`45` sellable − `35` expiring unsold = `10` usable, `2` missed, `62` order qty) plus end-to-end selector-sensitivity tests for `lookbackDays` (`14` vs `30`) and `expiryHorizonDays` (`7` vs `14`) — total **`73/73 PASS`**.
- Displayed backend-echoed active `lookbackDays`, `expiryHorizonDays`, and `asOfDate` in `SmartReorderTab.jsx` with a note clarifying the `max(leadTime + 7, 14)d` cover window.

## [0.9.0] - 2026-12-26

### Added (Phase 8 — AI Business Assistant, Performance, Security & Deployment Readiness)
- **Read-Only Gemini AI Business Assistant (`/api/ai`, `/ai-assistant`):** Backend-only Gemini REST integration (`x-goog-api-key` header, `gemini-2.5-flash` default) grounded in Phase 6.1/7 store summaries, with PII stripping, untrusted-data framing, bounded history/length/response clamping, user-keyed rate limiting, and deterministic fallback on missing key, timeout, `429`, or `5xx`.
- **Route-Level Code Splitting:** Added `React.lazy()` + `<Suspense>` across all routes and lazy-loaded `SalesTrendChart` on `DashboardPage`. Cut initial JS bundle from `1,037.65 kB` → **`297.84 kB`** (`-71.3%`) with **zero chunk warnings**.
- **Security Hardening:** Disabled `X-Powered-By`, added `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`, `CORP`, and production `HSTS` headers; verified `0` prod vulnerabilities in `server/` and `client/`.
- **Deployment Readiness:** Added `render.yaml` Blueprint and expanded `.env.example` & `docs/DEPLOYMENT_GUIDE.md`.
- **Tests:** Added `server/test/ai.test.js` (8 tests) — total **`70/70 PASS`**.

## [0.8.0] - 2026-12-26

### Added (Phase 7 — Business Analytics, Trends & Camera Barcode Scanning)
- **Analytics API (`/api/analytics`):** Added `overview`, `products`, `products/:productId`, and `operations` endpoints with store-timezone (`Asia/Kolkata`) date ranges (`7d`/`30d`/`90d`/`custom`), previous-period comparisons, strict `400` validation, and zero join multiplication.
- **Exact Batch Profitability:** Added Largest-Remainder (Hamilton) proportional bill-level discount allocation in integer paise and real batch-level COGS (`sale_items.batch_id → batches.unit_cost_paise`), honestly labelled as gross profit before tax/opex with cost-completeness warnings.
- **Recharts v3 Analytics UI & Live Dashboard:** Upgraded `recharts` to `v3`; built `SalesAnalyticsPage` (KPIs, daily/weekly/monthly trend charts, category bar/donut, product rankings, inventory/supplier/stockout analytics), `ProductDrilldownModal`, and connected `DashboardPage` to live 30-day metrics.
- **Camera Barcode Scanning:** Added `CameraBarcodeScannerModal` (on-demand permission, native `BarcodeDetector` + lazy `@zxing/browser` fallback, camera switching, duplicate cooldown, manual entry fallback, stream cleanup) integrated into `BillingPage` (POS, preserving USB scanner) and `ProductsPage` (catalog lookup).
- **Tests:** Added `server/test/analytics.test.js` (6 tests) — total **`62/62 PASS`**.

## [0.7.1] - 2026-12-26

### Fixed & Hardened (Phase 6.1 — Intelligence Accuracy, Security & Reliability)
- **Cumulative FEFO expiry forecasting:** Sorted batches in FEFO order and deducted forecast demand cumulatively across earlier batches before projecting later-batch unsold stock and Capital at Risk.
- **Stockout separation:** Removed `COALESCE(requested_qty, 1)` fabrication; separated unquantified `shelf_empty` sightings from `confirmedMissedDemandQty` so they never inflate reorder quantities.
- **Alert RBAC & terminal-state guards:** Restricted managerial alert actions to `owner`/`manager` (`403` for `cashier`); allowed `cashier` informational actions (`acknowledged`, `note_added`); blocked status transitions on resolved/dismissed alerts (`409`).
- **Alert lifecycle & sorting:** Auto-resolved stale active alerts on refresh with an audit note, suppressed immediate duplicate re-creation of manually dismissed/resolved alerts while persisting conditions (re-opening on genuine recurrence or escalation), and sorted alerts by `severity ASC` then `capitalAtRiskPaise DESC`.
- **Reordering, observed history & archived stock:** Excluded soon-to-expire stock from usable reorder cover, stopped auto-ordering zero-sales SKUs, paused reorders during active expiry risk when cover suffices, used deterministic latest batch purchase cost, switched velocity to `observedDays` (preventing false dead stock on new SKUs), and surfaced remaining expired/expiring stock for archived SKUs.
- **Timezone, validation & MRP cap:** Added store-local (`Asia/Kolkata`) UTC day boundaries, strict `400` query/date-range/stockout validation, archived-product stockout rejection, and MRP cap on cost-floor discount guidance.
- **UI improvements:** Replaced `limit: 100` dropdown in `LogStockoutModal` with async searchable paginated picker; added expandable action history & audit note form in `AlertsPage`; added `Archived`, `Insufficient history`, and `Capped at MRP` badges in `ExpiryIntelligencePage`.
- **Tests:** Expanded `server/test/intelligence.test.js` to 9 tests — total **`56/56 PASS`**.

## [0.7.0] - 2026-12-26

### Added (Phase 6 — Stockouts, Alerts & Intelligence Engine + Capital-at-Risk)
- **Signature enhancement (Capital-at-Risk & Cost-Floor Discount Guidance):** Quantifies projected unsold expiry risk (`projectedUnsoldQty * unitCostPaise`), expired loss exposure, and cash trapped in overstock in integer paise, plus calculates maximum loss-free clearance discount % relative to each batch's purchase cost floor.
- **Stockouts API (`/api/stockouts`):** Log and list `customer_request`, `shelf_empty`, and `partial_fulfillment` events strictly separate from `sales`/`sale_items`.
- **Intelligence & Alerts API (`/api/intelligence`, `/api/alerts`):** Deterministic velocity/coverage/expiry/overstock/reorder computation, idempotent transactional alert refresh (`owner`/`manager`), alert action workflow (`acknowledged`, `marked_discount`, `created_purchase_order`, `wrote_off_expired`, `dismissed`), and cross-store isolation.
- **Frontend:** `AlertsPage` (`Action Alerts` + `Missed Demand` tabs), `LogStockoutModal`, and `ExpiryIntelligencePage` (ranked by ₹ Capital at Risk).
- **Tests:** Added `server/test/intelligence.test.js` (4 tests) — total **`51/51 PASS`**.
- **Schema:** Zero new migrations required (`001`–`003` untouched).

## [0.6.0] - 2026-12-26

### Added (Phase 5 — Billing / Point of Sale & FEFO Deduction)
- **Sales & POS API (`/api/sales`):** `GET /catalog` (live non-expired `sellableQty` + exact barcode/SKU sorting), `POST /` (atomic FEFO checkout splitting across batches, DB-authoritative pricing, optimistic CAS oversell protection, unique `BILL-YYYYMMDD-<6HEX>` numbers, `sale_deduction` movements), `GET /` (paginated history with search/date/payment filters), `GET /:id` (detail + batch allocations). Accessible to `owner`, `manager`, and `cashier` within their store.
- **POS & Sales History UI:** `BillingPage` (keyboard-wedge USB barcode scanner ready), `CartPanel`, `CheckoutModal` (cash/UPI/card + change helper), `ReceiptModal` (`@media print` styles), and `SalesHistoryTab`.
- **Tests:** Added `server/test/sales.test.js` (6 tests) — total **`47/47 PASS`**.
- **Schema:** Reused existing Phase 2 tables without adding a migration (`001`–`003` untouched).

## [0.5.0] - 2026-12-26

### Added (Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger)
- **Migration `003_inventory_purchase_indexes.sql`:** Added query indexes for `purchases`, `purchase_items`, and `stock_movements` (`001` & `002` unmodified).
- **Purchases API (`/api/purchases`):** Paginated history with search/supplier/status filters, purchase detail with linked batches, and atomic multi-item receiving (decimal qty, perishable expiry requirement, archived item guard, server-calculated integer-paise totals).
- **Inventory & Audit Ledger API (`/api/inventory`):** Product summaries strictly excluding expired stock from sellable totals, FEFO batch breakdowns, opening stock, concurrent-safe optimistic CAS adjustments/write-offs with mandatory reasons (allowed on archived products), and filterable read-only `stock_movements` ledger.
- **Frontend:** `PurchasesPage` + `PurchaseFormModal`, `InventoryPage` (`Stock & Batches` expandable table + `Movement Ledger` tab) + `OpeningStockModal` + `BatchAdjustmentModal`.
- **Tests:** Added `purchases.test.js` (6) & `inventory.test.js` (6) — total **`41/41 PASS`**.

### Fixed
- Removed duplicate Phase 2 heading in `TASK_TRACKER.md` and aligned phase numbering across `docs/FEATURE_ROADMAP.md` and `client/src/config/navigation.js`.

## [0.4.0] - 2026-12-26

### Added (Phase 3 — Real Authentication, Products & Suppliers)
- **Migration `002_auth_sessions_and_supplier_status.sql`:** Added `sessions`, `suppliers.is_active`, query indexes, and unique `LOWER(email)` index (`001` untouched).
- **Real authentication & security:** `POST /api/auth/register`, `/login`, `/logout`, `GET /api/auth/me` with async `scrypt` (demo-user compatible), SHA-256-hashed revocable DB sessions, `HttpOnly` cookies (`SameSite`/`Secure`/`__Host-`), exact Origin CSRF guard, bounded rate limiting, role guards, and atomic store + owner + session registration.
- **Products & Suppliers APIs:** Store-scoped repository/service/validator/controller/route layers with search, filters, pagination, allowlisted sorting, integer-paise validation, supplier ownership checks, and non-destructive archive/restore preserving historical rows.
- **Frontend integration:** `AuthContext`, `ProtectedRoute`/`GuestOnlyRoute`, real Login/Register (preview banners removed), live store/user info & Sign out in `AppLayout`, live store card in `DashboardPage`, and full `ProductsPage` & `SuppliersPage` with modal forms.
- **Tests:** Expanded to 4 isolated test suites (`29/29 PASS`).

### Fixed / Hardened
- Enforced exact Origin validation on state-changing requests (required when `SameSite=None` + session cookie).
- Added `100kb` JSON payload limit and `trust proxy` configuration in production.
- Replaced hardcoded `CLIENT_ORIGIN` equality with allowlist support.

## [0.3.0] - 2026-12-26

### Added (Phase 2 — Database Foundation, Schema and Demo Data)
- **Database config:** Centralized `@libsql/client` factory with local libSQL file default (`server/data/kiranaiq-dev.db`) for dev and `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` for production; `PRAGMA foreign_keys = ON` enforced on connections.
- **Versioned migrations:** `server/src/db/migrate.js` with `schema_migrations` tracking and `001_initial_schema.sql` creating all 13 domain tables, `is_demo` markers, partial unique barcode index, and query indexes.
- **Deterministic demo data:** `server/src/db/seedData.js` and `server/src/db/seed.js` seeding 1 store, 1 admin user, 15 suppliers, 150 products (7 categories, 8 scenarios), 300 batches (distinct expiry dates), 15 purchases, 300 purchase_items, 432 sales (90 days), 2,341 sale_items, 2,641 stock_movements (zero drift), 8 stockout_events, 5 alerts, and 1 alert_action. Idempotent on repeat runs.
- **DB-aware health endpoint:** `GET /api/health` now reports `databaseStatus` (`connected`/`disconnected`/`unconfigured`) and `databaseMode` without exposing credentials or URLs.
- **Automated tests:** `server/test/database.test.js` (`12/12` passing checks via `node --test`).
- **Deployment guide:** `docs/DEPLOYMENT_GUIDE.md`.

## [0.2.0] - 2026-12-26

### Added (Phase 1 — Application UI and User Experience)
- **Navigation & layout:** Responsive light-theme retail SaaS shell with 11-item sidebar (`Dashboard`, `Products`, `Inventory`, `Billing (POS)`, `Suppliers`, `Purchases`, `Expiry Intelligence`, `Sales Analytics`, `AI Assistant`, `Alerts`, `Settings`), tablet/mobile slide-over drawer, sticky top bar with current date, and live API status badge.
- **Auth UI preview:** Split-panel `LoginPage` and `RegisterPage` with password visibility toggles, client-side validation, and explicit notice that backend auth is pending database configuration.
- **Dashboard:** Welcome header, store placeholder, honest `—` summary slots, quick navigation grid, honest empty states for Inventory Health, Expiry Alerts, Fast-Moving, Slow-Moving, Stockout Alerts, and Recent Activity, plus live `/api/health` check.
- **Reusable UI components:** `Card`, `EmptyState`, `StatusBadge`, `LoadingState`/`ErrorBanner`, and `PasswordInput`.
- **Placeholder pages:** Reusable `ModulePlaceholderPage` for all 10 future modules without premature business logic.

### Verified
- `npm.cmd --prefix client run build`: PASS (`vite v6.4.6`, `1655` modules, `5.74s`).
- `GET /api/health` returned HTTP `200`; `GET /api/unknown` returned HTTP `404` (in-process Node `fetch`).
- All 11 unique sidebar route paths confirmed in `client/src/config/navigation.js`.

## [0.1.0] - 2026-12-26

### Added
- **Monorepo foundation:** Root `package.json` convenience scripts, `.gitignore`, `.env.example`, and `README.md`.
- **Architecture & design documentation (`docs/`):**
  - `PROJECT_PLAN.md`
  - `SYSTEM_ARCHITECTURE.md`
  - `DATABASE_DESIGN.md` (13 entities, ER diagram, integrity invariants, planned indexes)
  - `FEATURE_ROADMAP.md`
  - `TESTING_STRATEGY.md`
  - `DEMO_DATA_PLAN.md`
- **Backend foundation (`server/`):** Modular Express 5 API with centralized env config, lazy `@libsql/client` helper, `GET /api/health`, JSON `404`/error middleware, and placeholder directories for services, repositories, validators, and DB scripts.
- **Frontend foundation (`client/`):** React 19 + Vite 6 + Tailwind CSS v4 + React Router v7 + Lucide React layout shell with `/api` dev proxy and live backend health-check page.
- **Permanent project memory system (root):** `PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`, `TASK_TRACKER.md`, `AGENTS.md`, and `CHANGELOG.md`.

### Verified
- `server/` install (`89 packages`) and `client/` install (`124 packages`) succeeded.
- `GET /api/health` returned HTTP `200`; `GET /api/unknown` returned HTTP `404`.
- `client/` Vite production build succeeded in `6.59s`.
