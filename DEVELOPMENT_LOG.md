# KiranaIQ — Development Log

Chronological record of phases, decisions, verification runs, and milestone reviews.

---

## 2026-12-26 — Gemini Response Latency Optimization (`gemini-3.8-flash`)

**Context:** Live staging probes against `https://kiranaiq-api-rv3g.onrender.com` with `GEMINI_MODEL=gemini-3.8-flash` (after commit `c664118` replaced retired `gemini-2.5-flash`) stopped returning HTTP `404` and instead timed out consistently at `15,000 ms` (`17,666 ms` and `17,109 ms` total, falling back cleanly to `deterministic_fallback`).

**Root causes identified (verified against Google's official Gemini 3.8 Flash docs):**
1. **Unsupported `temperature` & default `MEDIUM` thinking:** `gemini-3.8-flash` defaults to `MEDIUM` internal thinking and deprecates/rejects sampling params (`temperature`, `top_p`, `top_k`). Sending `temperature: 0.2` without `thinkingConfig` increased latency / risked validation errors.
2. **Tight timeout (`15000 ms`):** `GEMINI_TIMEOUT_MS` default was `15,000 ms`, too tight for Gemini 3.x thinking models on cold routes.
3. **Duplicate DB queries in `buildStoreAiContext()`:** Calling `getIntelligenceOverview`, `getAnalyticsOverview`, `getProductAndCategoryAnalytics`, and `getOperationsAnalytics` independently executed **31 SQL queries** (`fetchStoreIntelligenceFacts` 3×, `fetchSaleLinesInRange` 2× per period, `fetchStockoutEventsInRange` 2×, unused `fetchStoreCategories` 1×) and recomputed store intelligence 3× per `/api/ai/ask` request (~2.1–2.6s overhead against remote Turso).

**Changes made:**
- `server/src/services/aiService.js`:
  - Added `buildGeminiGenerationConfig(model)`: for Gemini 3.x models sends `thinkingConfig: { thinkingLevel: 'LOW' }` (lowest supported level on `gemini-3.8-flash`; `MINIMAL` is rejected with `400`, no `thinkingBudget` mixed in), omits `temperature`, and preserves `maxOutputTokens: 700`. For non-Gemini-3 models keeps `temperature: 0.2` and omits `thinkingConfig`.
  - Deduplicated `buildStoreAiContext()` by fetching each dataset once in parallel and sharing `intelComputed` + preloaded rows across the 4 services (**31 → 15 SQL queries, −51.6%**), preserving identical business metrics.
  - Improved timeout & `MAX_TOKENS` diagnostics in `fallbackReason` (includes actual `timeoutMs` threshold).
- `server/src/services/intelligenceService.js` & `server/src/services/analyticsService.js`: Added optional `preloaded` parameter on `getIntelligenceOverview`, `getAnalyticsOverview`, `getProductAndCategoryAnalytics`, and `getOperationsAnalytics`, and exported `resolveAnalyticsDateRanges` (zero breaking changes).
- `server/src/config/env.js`, `render.yaml`, `.env.example`, `server/.env.example`, `docs/DEPLOYMENT_GUIDE.md`: Raised default `GEMINI_TIMEOUT_MS` from `15000` to `30000` ms.
- `server/test/ai.test.js`: Added unit/integration tests for `env.geminiTimeoutMs === 30000`, `buildGeminiGenerationConfig()` (Gemini 3 vs legacy), `thinkingConfig.thinkingLevel === 'LOW'` / omitted `temperature` on live request payload, exact **15-query** cap in `buildStoreAiContext()`, `timeout` diagnostic message, and `MAX_TOKENS` empty-response fallback.

**Actual verification results:**
- `npm.cmd --prefix server run test`: **PASS** (`76/76`, `0` failed, 10 suites, `13370.8799ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2530 modules`, initial `index-DHnmIgXa.js 298.71 kB` / `94.38 kB` gzip, **0 warnings**, `25.22s`).
- **Live Gemini text generation:** **NOT YET VERIFIED** — pending Render redeploy with `GEMINI_TIMEOUT_MS=30000` and commit pushed to `origin main`.

---

## 2026-12-26 — Phase 9: Deployment Preparation (`0.9.3`)

**Goal:** Audit Render, Turso, migrations, env vars, and security; fix concrete deployment blockers; add staging preflight tooling & runbook; verify tests and build.

**Blockers found & fixed:**
- **Origin normalization & prod warnings (`env.js`, `app.js`):** Unified `new URL(...).origin` normalization across CORS and CSRF Origin guard (ignoring `*` with warning), added `getProductionConfigWarnings()` (checks missing `TURSO_DATABASE_URL`, local `file:` URL in prod, missing `TURSO_AUTH_TOKEN`, localhost `CLIENT_ORIGIN`, missing `GEMINI_API_KEY`).
- **Graceful shutdown & binding (`server.js`, `db.js`):** Explicit `0.0.0.0` binding, startup config warning logs (zero secrets), `SIGTERM`/`SIGINT` graceful shutdown calling `server.close()` + `closeDbClient()`.
- **CLI hang prevention (`migrate.js`, `seed.js`):** Closed libSQL client in `finally` blocks so remote Turso WebSocket connections exit cleanly in CI/Render Shell.
- **Render Blueprint (`render.yaml`):** API `npm install --omit=dev`, Static Site `npm install --include=dev && npm run build` (ensures Vite/Tailwind install even if `NODE_ENV=production`), `Cache-Control` headers (`no-cache` for `/index.html`, `immutable` for `/assets/*`), added `SESSION_TTL_HOURS`/`REMEMBER_SESSION_TTL_DAYS`.
- **Preflight check (`server/src/db/preflight.js`):** Added non-destructive `npm run deploy:check` script (root & `server/`) verifying DB health and `schema_migrations` (`3/3`) without printing URLs or secrets.
- **Staging runbook (`docs/DEPLOYMENT_GUIDE.md`):** Documented exact Turso staging setup, two-step Render URL wiring, smoke checklist, env var table, and rollback notes.

---

## 2026-12-26 — Local V1 QA Fix: Expiry Clearance Discount Workflow (`0.9.2`)

**Root cause confirmed:**
- Clicking **Mark Discounted** in `AlertsPage.jsx` only logged an `alert_actions` row (`marked_discount`) and marked the alert `resolved` — it **never** updated `products.selling_price_paise`. Consequently, Products, POS checkout, Expiry Intelligence (`maxDiscountPctWithoutLoss`), and future Sales Analytics all remained on the old price (e.g., `₹30.00`).

**Fix (atomic, zero schema migration):**
- Extended `POST /api/alerts/:id/actions` (`alertValidator.js`, `alertService.js`) to accept explicit `applyDiscount` (`true` = live catalog update vs. `false` = offline audit-only), `discountPercent` or `discountedPricePaise`, `allowBelowCost`, and `resolveAlert` (`true` → `resolved`, `false` → `acknowledged`).
- Enforces `owner`/`manager` role (`403` for `cashier`), `expiry_risk` target check (`400`), active-product check, strict price reduction (`< current`), MRP ceiling, and batch cost-floor guard (`400 BELOW_COST_FLOOR` unless explicitly confirmed).
- Updates `products.selling_price_paise`, `alert_actions` audit trail (`₹30.00 → ₹26.00`), and `alerts.metrics_snapshot_json.discountApplied` inside a single write transaction so Products, POS, Expiry Intelligence, and future Sales Analytics stay consistent immediately. Historical bills remain immutable.
- Added `client/src/components/alerts/ApplyDiscountModal.jsx`, updated `AlertsPage.jsx` (`Apply / Record Discount` button + price-updated / offline-only badges), and refined `ExpiryIntelligencePage.jsx` (`At cost floor` label).
- Added cross-module regression test in `server/test/intelligence.test.js`.

**Actual verification results:**
- `npm.cmd --prefix server run test`: **PASS** (`74/74`, `0` failed, 10 suites, `9349.0316ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2530 modules`, `AlertsPage-B0uEK820.js 40.01 kB`, **0 warnings**, `17.52s`).

---

## 2026-12-26 — Local V1 QA Audit: Smart Reorder Velocity & Expiry Horizon Selectors

**Audit findings (no calculation defects found):**
1. **React state:** Both `lookbackDays` and `expiryHorizonDays` are controlled `useState` values updated via `onChange`.
2. **API forwarding:** Both `useEffect` (auto-reload on change) and **Refresh** pass `{ lookbackDays, expiryHorizonDays }` to `GET /api/intelligence/overview`.
3. **Backend usage:** `lookbackDays` controls the UTC sales/stockout query window and caps `observedDays`. `expiryHorizonDays` controls `expiryItems` flagging and `hasActiveExpiryRisk` (which pauses reorders when usable stock covers lead time and confirmed missed demand is `0`). `usableSellableQty` intentionally deducts stock expiring within the replenishment cover window `max(leadTimeDays + 7, 14)d` regardless of the expiry alert filter.
4. **Why Amul Taaza Milk 500ml stayed unchanged on QA (`30d` / `7d`):** It had only `1` observed day (`Math.min(lookbackDays, 1) = 1` → `5/day`) and expired in `2` days (`2 <= 7`, `14`, `30`, and `coverTargetDays = 14`), so mathematically every selector combination yields `35` unsold, `10` usable, `62` order qty, `₹1,550.00`.

**Minimal polish & tests added:**
- Added backend-echoed active-parameter strip (`data.lookbackDays`, `data.expiryHorizonDays`, `data.asOfDate`) and cover-window clarification note in `SmartReorderTab.jsx`.
- Added 2 end-to-end API regression tests in `server/test/intelligence.test.js` proving `lookbackDays` (`14` vs `30`) changes velocity (`1` vs `0.467/day`) & order qty (`10` vs `6`), and `expiryHorizonDays` (`7` vs `14`) flips expiry flagging & reorder pause for a batch expiring in `10` days.

**Actual verification results:**
- `npm.cmd --prefix server run test`: **PASS** (`73/73`, `0` failed, 10 suites, `12879.3678ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2529 modules`, `PurchasesPage-C5jAuPNM.js 33.50 kB`, **0 warnings**, `15.89s`).

---

## 2026-12-26 — Local V1 QA Fix: Smart Reorder UI Visibility (`0.9.1`)

**Root cause confirmed:**
- Smart Reorder backend calculation in `server/src/services/intelligenceService.js` (`GET /api/intelligence/overview`) was already implemented and exact.
- Verified live on `Namma Fresh Mart` → **Amul Taaza Milk 500ml (`MILK001`)**: `sellableQty: 45`, `expiringSoonUnsoldQty: 35`, `usableSellableQty: 10`, `reorderLevel: 10`, `dailyVelocity: 5` (`observedDays: 1`), `leadTimeDays: 1`, `confirmedMissedDemandQty: 2`, `recommendedOrderQty: 62`, `estimatedOrderCostPaise: 155000` (`₹1,550.00`, batch `MILK-B001`), `hasActiveExpiryRisk: true`.
- However, **no React page rendered `overview.topReorderSuggestions` or `overview.skippedReorderReviews`** (`AlertsPage.jsx` fetched `/api/intelligence/overview` solely for the 4 summary cards and discarded the arrays).

**Changes made (minimal, zero duplicate math):**
- Created `client/src/components/purchases/SmartReorderTab.jsx` displaying the Actionable Reorder Queue (with sellable vs usable stock, excluded expiring-unsold count, velocity/cover, missed demand, priority/flags, order qty, est. cost, and **Receive** action) plus Paused & Zero-Sales Reviews (`skippedReorderReviews`).
- Updated `client/src/pages/PurchasesPage.jsx` with `Purchase History` / `Smart Reorder` tabs supporting `/purchases?tab=reorder` deep linking, and added optional `prefill` prop to `PurchaseFormModal.jsx` to pre-fill supplier, product, and recommended order qty when clicking **Receive**.
- Added direct `/purchases?tab=reorder` navigation links in `AlertsPage.jsx` (with live count badge) and `DashboardPage.jsx` (`Quick Navigation`).
- Added exact Amul Taaza Milk 500ml regression test in `server/test/intelligence.test.js`.

**Actual verification results:**
- `npm.cmd --prefix server run test`: **PASS** (`71/71`, `0` failed, 10 suites, `21315.0172ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2529 modules`, `index-O88F-Vba.js 298.71 kB` / `94.38 kB` gzip, `PurchasesPage-CQcAcVle.js 32.81 kB`, **0 warnings**, `20.89s`). *(Initial build caught a relative import path typo in `SmartReorderTab.jsx`, fixed immediately.)*

---

## 2026-12-26 — Phase 8: AI Business Assistant, Performance Optimisation, Security Hardening & Deployment Readiness

**Goal:** Ship a read-only Gemini-powered business assistant grounded in verified Phase 6.1/7 data, cut the `1.04 MB` initial frontend bundle via code splitting, harden HTTP security headers & verify dependencies, and prepare Turso + Render deployment configuration (`render.yaml`).

**Key changes:**
- **AI Business Assistant (`/api/ai`, `/ai-assistant`):**
  - Backend-only native `fetch` integration to Gemini REST API (`gemini-2.5-flash` default, configurable via `GEMINI_MODEL` & `GEMINI_TIMEOUT_MS`), passing `GEMINI_API_KEY` solely in `x-goog-api-key` header (zero extra npm deps).
  - Created `aiValidator.js`, `aiService.js` (`buildStoreAiContext`, `buildDeterministicFallbackAnswer`, `getAiStatus`, `askBusinessAssistant`), `aiController.js`, `aiRoutes.js` (mounted behind `requireAuth` + bounded `20/5m` user-keyed rate limiter; fixed `keyGenerator` option name during review).
  - Reuses Phase 6.1 & Phase 7 services verbatim; strips emails/phones/passwords/tokens; treats user & DB strings as untrusted data; ignores spoofed `storeId`/`role`; clamps output to `4,000` chars; gracefully falls back to accurate deterministic summaries on missing key, timeout, `429`, or `5xx`.
  - Created `AiAssistantPage.jsx` with 10 suggested prompts, period selector, read-only & mode badges, source tags, and bounded 6-turn history.
- **Performance optimization:** Converted all route pages in `AppRoutes.jsx` to `React.lazy()` + `<Suspense>` and extracted `SalesTrendChart.jsx` on `DashboardPage.jsx` as a lazy chunk. Initial bundle dropped from **`1,037.65 kB` → `297.84 kB`** (`282.48 kB` → `94.03 kB` gzip, **`-71.3%`** raw), eliminating all Vite chunk-size warnings without raising the warning threshold.
- **Security hardening:** Added security headers middleware in `app.js` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `CORP`, prod `HSTS`), disabled `X-Powered-By`, and verified `npm audit --omit=dev` (`0` vulnerabilities in both `server/` and `client/`).
- **Deployment readiness:** Created `render.yaml` Blueprint (`kiranaiq-api` + `kiranaiq-web`), updated `.env.example` (session/cookie + Gemini env vars) and `docs/DEPLOYMENT_GUIDE.md`.
- **Tests:** Added `server/test/ai.test.js` (8 deterministic tests covering headers, auth, validation, missing key fallback, header-only key + PII stripping + output clamping, timeout/`429`/`500` fallback, prompt-injection store isolation + read-only DB invariant, and AI rate limiting).

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`70/70`, `0` failed, 10 suites, `12873.3628ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2528 modules`, initial `index-DvZoRxIg.js 297.84 kB` / `94.03 kB` gzip, **0 warnings**, `17.08s`).
- `npm.cmd --prefix server audit --omit=dev` & `client`: **PASS** (`found 0 vulnerabilities` on both).
- Live `GET /api/health` → **HTTP 200** (`nosniff`, no `x-powered-by`, `databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/ai/status` & `/api/ai/ask` → **HTTP 401**.

---

## 2026-12-26 — Phase 7: Business Analytics, Trends & Camera Barcode Scanning

**Goal:** Deliver real database-backed business analytics (overview KPIs, sales trends, product/category rankings & drill-downs, exact batch-cost gross profitability, inventory/supplier/stockout analytics), upgrade Recharts to v3, connect the main Dashboard, and add browser camera barcode scanning integrated with POS and Products — preserving all Phase 0–6.1 invariants and migrations (`001`–`003` untouched).

**Key changes:**
- **Frontend packages:** Upgraded `recharts` to `v3` and installed `@zxing/browser` (dynamic lazy-loaded fallback when native `BarcodeDetector` is unavailable). Zero vulnerabilities reported.
- **Backend (`/api/analytics`):**
  - `analyticsValidator.js` (strict `400` validation for `7d`/`30d`/`90d`/`custom`, max 366d span, `dateFrom <= dateTo`, `granularity`).
  - `analyticsRepository.js` (fixed `fetchInventoryValuationSummary` placeholder arg count during review; fetches sale headers separately from lines and purchase headers separately from items to prevent join multiplication; fetches full bill lines before category filtering so discounts allocate across whole bills).
  - `analyticsService.js` (`allocateBillDiscountsHamilton`, `toStoreLocalDate`, `aggregatePeriodAnalytics`, `getAnalyticsOverview`, `getProductAndCategoryAnalytics`, `getProductDrilldown`, `getOperationsAnalytics`). Reuses Phase 6.1 `computeStoreIntelligence` for Capital-at-Risk, overstock, and reorder counts. Explicitly separates confirmed missed demand from unquantified shelf-empty observations and low-confidence heuristic estimates.
  - `analyticsController.js`, `analyticsRoutes.js`, mounted at `/api/analytics` behind `requireAuth`.
- **Frontend (`client/src/`):**
  - Created `SalesAnalyticsPage.jsx` (3 tabs, interactive Recharts v3 charts, honest gross-profit disclosure & cost-completeness banner), `ProductDrilldownModal.jsx`, and `CameraBarcodeScannerModal.jsx`.
  - Connected `DashboardPage.jsx` to live 30-day API metrics with honest empty states.
  - Integrated `CameraBarcodeScannerModal` into `BillingPage.jsx` (preserving USB keyboard-wedge Enter scanning) and `ProductsPage.jsx` (catalog barcode search).
- **Tests:** Added `server/test/analytics.test.js` (6 deterministic tests covering Hamilton rounding, IST day boundary rollover, exact FEFO multi-cost batch COGS, category-filtered proportional discount, drill-down, expired/quarantined exclusion, PO join-multiplication check, stockout separation, empty store, validation, isolation, and barcode lookup).

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`62/62`, `0` failed, 9 suites, `7674.4618ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `2526 modules`, `esm-VhSIMpCo.js 458.40 kB`, `index-sBKa23Wd.js 1,037.65 kB`, `index-1Z7oWzXt.css 40.10 kB`, `14.21s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/analytics/overview`, `/operations`, `/products` → **HTTP 401**.

---

## 2026-12-26 — Phase 6.1: Intelligence Engine Accuracy, Security & Reliability

**Goal:** Resolve all P1, P2, and P3 findings from the independent Phase 6 quality audit without altering applied migrations (`001`–`003`) or starting Phase 7.

**Key changes:**
- **Cumulative FEFO expiry forecasting:** `intelligenceQueryRepository.js` now sorts batches in strict FEFO order (`expiry_date ASC NULLS LAST, received_date ASC, created_at ASC, id ASC`), and `intelligenceService.js` consumes demand cumulatively across dated active batches so earlier batches consume forecast demand before later batches.
- **Stockout & missed-demand accuracy:** SQL never coerces `NULL` `requested_qty` to `1`; `shelf_empty` observations are separated from `confirmedMissedDemandQty` and never inflate reorder targets.
- **RBAC & alert lifecycle:** `alertService.js` restricts managerial actions (`snoozed`, `marked_discount`, `created_purchase_order`, `wrote_off_expired`, `dismissed`) to `owner`/`manager` (`cashier` gets `403` and may perform `acknowledged`/`note_added` only), blocks invalid transitions on terminal alerts (`409`), auto-resolves cleared active alerts on refresh with an auditable `note_added` entry, suppresses immediate re-creation of dismissed/manually resolved alerts while conditions persist, and sorts `GET /api/alerts` by `severity ASC`, then `json_extract(metrics_snapshot_json, '$.capitalAtRiskPaise') DESC` (guarded by `json_valid`).
- **Reordering, history, archived stock & cost floor:** Smart reorder excludes expiring-soon unsold units from `usableSellableQty`, skips zero-sales auto-orders (`skippedReorderReviews`), pauses reorders when active expiry risk exists and usable stock covers lead time, and uses deterministic latest batch cost. Uses earliest batch receipt/sale date for `observedDays` (labelling `<7d` as `insufficient_history` and preventing false dead stock). Includes archived products with remaining expired/expiring stock for write-off visibility only. Caps cost-floor discount guidance at MRP when `sellingPricePaise > mrpPaise` and tags `costFloorBasis: 'purchase_cost_only'`.
- **Hardening & validation:** Added `getLocalDayStartUtcIso` / `getLocalDayEndUtcIso` in `utils/date.js` (fixed `formatToParts` millisecond truncation caught by unit test), strict `400` validation for query params/date ranges/invalid `shelf_empty` combinations, and rejected new stockout observations for archived products (`400 ARCHIVED_PRODUCT`).
- **Frontend:** Replaced 100-item dropdown in `LogStockoutModal.jsx` with async searchable paginated active-product picker; added expandable action history & notes drawer + role-gated buttons in `AlertsPage.jsx`; added `Archived`, `Insufficient history`, and `Capped at MRP` badges in `ExpiryIntelligencePage.jsx`.
- **Tests:** Expanded `server/test/intelligence.test.js` from 4 → 9 deterministic tests covering all audit cases.

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`56/56`, `0` failed, 8 suites, `9655.0319ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1674 modules`, `index-wcX4vG8g.css 36.32 kB`, `index-CjBCz-xG.js 472.60 kB`, `6.16s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/alerts`, `/api/intelligence/expiry`, `/api/stockouts` → **HTTP 401**.

---

## 2026-12-26 — Phase 6: Stockouts, Alerts & Intelligence Engine (+ Capital-at-Risk)

**Innovation decision:** After evaluating 3 candidate opportunities against actual schema/data, selected **Capital-at-Risk Action Quantification & Cost-Floor Discount Guidance** (zero new tables/migrations) as the single Phase 6 signature enhancement. Clearly treated as a promising innovation hypothesis pending real-world shopkeeper validation.

**Key changes:**
- **Database:** Reused existing `stockout_events`, `alerts`, and `alert_actions` tables; zero new migrations (`001`–`003` untouched).
- **Backend (`/api/stockouts`, `/api/alerts`, `/api/intelligence`):**
  - Repositories: `stockoutRepository.js`, `alertRepository.js`, `intelligenceQueryRepository.js`.
  - Validators: `stockoutValidator.js`, `alertValidator.js`.
  - Services: `stockoutService.js`, `intelligenceService.js` (deterministic velocity, coverage, expiry risk `capitalAtRiskPaise`, `maxDiscountPctWithoutLoss`, overstock value, missed-demand-aware reorder qty, idempotent alert refresh), `alertService.js` (transactional action history & status transitions).
  - Controllers & Routes mounted under `/api/stockouts`, `/api/alerts`, `/api/intelligence`.
- **Frontend (`client/src/`):** Extended `apiClient.js`; created `LogStockoutModal.jsx`, `AlertsPage.jsx` (`Action Alerts` + `Missed Demand` tabs), and `ExpiryIntelligencePage.jsx` (ranked by ₹ Capital at Risk); wired in `AppRoutes.jsx` and `navigation.js`.
- **Tests:** Added `server/test/intelligence.test.js` (4 tests).

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`51/51`, `0` failed, `12674.9429ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1674 modules`, `index-BqwLQr0p.css 35.54 kB`, `index-BPnbewGg.js 464.76 kB`, `12.45s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/alerts`, `/api/stockouts`, `/api/intelligence/expiry` → **HTTP 401**.

---

## 2026-12-26 — Phase 5: Billing / Point of Sale (POS) & FEFO Stock Deduction

**Goal:** Build a responsive supermarket POS checkout and sales history module with strict atomic FEFO (First Expiry, First Out) batch deduction, concurrent oversell protection, server-authoritative pricing/totals, keyboard-wedge USB barcode scanner support, and printable customer receipts — without starting analytics charts, expiry forecasting, stockouts, alerts, or Gemini AI.

**Key changes:**
- **Database:** Reused existing `sales`, `sale_items`, and `stock_movements` schema from `001_initial_schema.sql`; no migration `004` required (`001`, `002`, `003` untouched).
- **Backend (`/api/sales`):** Created `saleRepository.js` (`findEligibleFefoBatches`, `listPosCatalog`, `insertSale`, `insertSaleItem`, `listSales`, `findSaleById`, `findSaleItemsBySaleId`), `saleValidator.js` (merges duplicate product IDs, restricts checkout payment methods to `cash`/`upi`/`card`), `saleService.js` (atomic write transaction, DB-authoritative pricing, FEFO splitting, optimistic CAS preventing overselling, unique `BILL-YYYYMMDD-<6HEX>` numbers), `saleController.js`, `saleRoutes.js`; mounted `/sales` in `routes/index.js`.
- **Frontend (`client/src/`):** Added `@media print` receipt CSS in `index.css`; extended `apiClient.js`; created `CartPanel.jsx`, `CheckoutModal.jsx`, `ReceiptModal.jsx`, `SalesHistoryTab.jsx`, `BillingPage.jsx`; wired `/billing` in `AppRoutes.jsx` and set `implemented: true` in `navigation.js`.
- **Tests:** Added `server/test/sales.test.js` (6 comprehensive tests covering catalog barcode lookup + expired exclusion, single-product FEFO split + spoofed price ignoring, multi-product decimal sale + unique bill numbers, insufficient stock/archived/invalid payment rollback, concurrent 4×3-unit checkout oversell protection against 5-unit batch + full ledger reconciliation, and sales history + cross-store isolation).

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`47/47`, `0` failed, `7554.2301ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1671 modules`, `index-CyebvWeZ.css 34.84 kB`, `index-C8GbNKFS.js 434.68 kB`, `11.02s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/sales` & `/api/sales/catalog` → **HTTP 401**.

---

## 2026-12-26 — Phase 4: Batch Inventory, Purchases & Stock Audit Ledger

**Goal:** Implement atomic multi-item purchase receiving, batch-level inventory summaries separating sellable vs. expired stock, opening stock, concurrent-safe batch adjustments/write-offs, and a paginated read-only `stock_movements` audit ledger — without starting Billing/POS, expiry forecasting, alerts, charts, barcode scanning, or AI.

**Key changes:**
- **Migration `003_inventory_purchase_indexes.sql`** (`001` & `002` preserved unmodified): added query indexes on `purchases`, `purchase_items`, and `stock_movements`.
- **Backend utilities & repositories:** `utils/date.js` (`getTodayIsoDate`, `roundQty`), `purchaseRepository.js`, `batchRepository.js` (with `updateBatchRemainingQtyIfUnchanged` CAS guard), `stockMovementRepository.js`.
- **Backend validators, services, controllers, routes:** `purchaseValidator.js`, `purchaseService.js`, `purchaseController.js`, `purchaseRoutes.js`, `inventoryValidator.js`, `inventoryService.js`, `inventoryController.js`, `inventoryRoutes.js`; mounted `/purchases` and `/inventory` in `routes/index.js`.
- **Frontend UI:** Extended `apiClient.js`; created `PurchaseFormModal.jsx`, `PurchasesPage.jsx`, `OpeningStockModal.jsx`, `BatchAdjustmentModal.jsx`, `InventoryPage.jsx` (`Stock & Batches` + `Movement Ledger` tabs); wired in `AppRoutes.jsx` and `navigation.js`.
- **Docs & tracker cleanup:** Updated `docs/FEATURE_ROADMAP.md` (aligned Phases 0–8) and removed duplicate Phase 2 heading in `TASK_TRACKER.md`; updated all memory files, `DATABASE_DESIGN.md`, `SYSTEM_ARCHITECTURE.md`, `TESTING_STRATEGY.md`, and `README.md`.
- **Tests:** Added `server/test/purchases.test.js` (6 tests) and `server/test/inventory.test.js` (6 tests); updated `database.test.js` for migration `003`.

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 1 | Skipped: 2`, repeat run `Applied: 0 | Skipped: 3`).
- `npm.cmd --prefix server run test`: **PASS** (`41/41`, `0` failed, `6250.8179ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1666 modules`, `index-BbWOkNrv.css 32.34 kB`, `index-DepoUVRC.js 405.35 kB`, `9.16s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauth `/api/purchases` & `/api/inventory` → **HTTP 401**.

**Known limitations noted:**
- Purchase & Opening Stock modal product dropdowns currently fetch `limit: 100` active products; upgrade to server-backed searchable picker for catalogs >100 SKUs (the demo store has 150).
- Live Chrome browser walkthrough was not run in this CLI session (`DevToolsActivePort ENOENT`).

---

## 2026-12-26 — Phase 3: Real Authentication, Products & Suppliers Management

**Goal:** Implement the approved architecture & security plan: revocable cookie-based auth compatible with the Phase 2 seeded demo user, strict store-isolated `products` and `suppliers` APIs, CSRF Origin validation, bounded rate limiting, and live frontend integration (Login, Register, Products, Suppliers) while leaving future billing/inventory/AI modules untouched.

**Key changes:**
- **Database migration `002_auth_sessions_and_supplier_status.sql`** (`001` untouched): added `sessions`, `suppliers.is_active`, query indexes, and unique `LOWER(email)` index.
- **Backend shared security utilities:** `AppError.js`, `password.js` (async `scrypt` + `timingSafeEqual` + dummy verification), `cookies.js` (SHA-256 token hashing + `HttpOnly`/`SameSite`/`Secure`/`__Host-` helpers), `dbResolver.js`, `originCheck.js` (exact Origin validation, required for `SameSite=None` + cookies), `rateLimiter.js` (bounded self-cleaning single-instance sliding-window limiter).
- **Backend layered APIs:**
  - Auth: `storeRepository`, `userRepository`, `sessionRepository`, `authValidator`, `authService`, `authMiddleware`, `authController`, `authRoutes`.
  - Suppliers: `supplierRepository`, `supplierValidator`, `supplierService`, `supplierController`, `supplierRoutes`.
  - Products: `productRepository`, `productValidator`, `productService`, `productController`, `productRoutes`.
  - Mounted `/auth`, `/products`, `/suppliers` in `routes/index.js`; updated `app.js` (`100kb` JSON limit, `trust proxy` in prod, `createOriginGuard()`, dynamic CORS allowlist) and `errorHandler.js` (`details` support on `4xx`).
- **Frontend integration:** `currency.js`, upgraded `apiClient.js` (`credentials: 'include'`), `AuthContext.jsx`, `ProtectedRoute`/`GuestOnlyRoute`, real `LoginPage`/`RegisterPage` (preview banners removed), live store/user/logout in `AppLayout`, live store card in `DashboardPage` (analytics cards remain honest empty states), `ProductsPage` + `ProductFormModal`, `SuppliersPage` + `SupplierFormModal`.
- **Tests:** Added `server/test/auth.test.js`, `products.test.js`, `suppliers.test.js`, and updated `database.test.js` for migration `002`.

**Actual verification results:**
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 1 | Skipped: 1`, then repeat run `Applied: 0 | Skipped: 2`).
- `npm.cmd --prefix server run test`: **PASS** (`29/29`, `0` failed, `5703.9967ms`).
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1661 modules`, `index-CPW4Efiy.css 30.78 kB`, `index-Cx7E2XcJ.js 354.29 kB`, `9.07s`).
- Live `GET /api/health` → **HTTP 200** (`databaseStatus: "connected"`, `databaseMode: "local"`); unauthenticated `GET /api/auth/me` → **HTTP 401** (`UNAUTHORIZED`).

**Notes / Limitations:**
- In-memory rate limiter is single-instance only (documented in `SYSTEM_ARCHITECTURE.md` & `DEPLOYMENT_GUIDE.md`).
- No new npm dependencies were added.
- Manual interactive browser smoke check remains a recommended post-phase check.

---

## 2026-12-26 — Phase 2: Database Foundation, Schema and Demo Data

**Goal:** Implement a reliable Turso/libSQL-compatible database foundation with centralized async config, versioned SQL migrations for all 13 tables, deterministic idempotent demo seeding, DB-aware `/api/health`, and isolated automated tests — without building product/billing/AI UI workflows.

**Files created / updated:**
- Updated `server/src/config/env.js` (loads `server/.env` safely; defaults to local `file:<server>/data/kiranaiq-dev.db` in non-production when `TURSO_DATABASE_URL` is empty; requires explicit URL in production)
- Updated `server/src/config/db.js` (`createDbClient`, `enableForeignKeys`, `getDbClient`, `checkDatabaseHealth`)
- Updated `server/src/controllers/healthController.js` (async DB connectivity reporting; HTTP `200` connected/unconfigured, HTTP `503` degraded/disconnected; zero secret/URL leakage)
- Created `server/src/db/migrations/001_initial_schema.sql` (13 tables, `is_demo` flags, partial unique barcode index, query indexes, FK/CHECK constraints)
- Created `server/src/db/migrate.js` (transactional migration runner with `schema_migrations` tracking)
- Created `server/src/db/seedData.js` & `server/src/db/seed.js` (deterministic Mulberry32 generator & idempotent seeder for 1 store, 1 admin user, 15 suppliers, 150 products, 300 batches, 90-day sales history, purchases, reconciled `stock_movements`, `stockout_events`, `alerts`, `alert_actions`)
- Created `server/test/database.test.js` (12 isolated `node --test` checks)
- Added scripts (`db:migrate`, `db:seed`, `test`/`test:server`) to `server/package.json` and root `package.json`
- Added `server/data/` to `.gitignore`
- Created `docs/DEPLOYMENT_GUIDE.md` and updated `docs/DATABASE_DESIGN.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/TESTING_STRATEGY.md`, `docs/DEMO_DATA_PLAN.md`, and root memory docs.

**Actual verification results:**
- `npm.cmd --prefix server run test`: **PASS** (`12/12`, `0` failed, `1202.712ms`)
- `npm.cmd --prefix server run db:migrate`: **PASS** (`Applied: 1 | Skipped: 0`, `001_initial_schema`)
- `npm.cmd --prefix server run db:seed` (1st run): **PASS** (`stores:1, users:1, suppliers:15, products:150, batches:300, purchases:15, purchase_items:300, sales:432, sale_items:2341, stock_movements:2641, stockout_events:8, alerts:5, alert_actions:1`)
- `npm.cmd --prefix server run db:seed` (2nd run): **PASS** (`Skipped (already seeded): true`, identical counts)
- Live `GET /api/health`: **PASS** (`HTTP 200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"`)
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1655 modules`, `8.23s`)

**Notes / Follow-ups:**
- On Windows, temp SQLite handle release can briefly throw `EPERM` on `fs.rmSync`; wrapped in `try/catch` with retries in `database.test.js`.
- Stopped after Phase 2; ready for Phase 3.

---

## 2026-12-26 — Phase 1: Application UI and User Experience

**Goal:** Build a polished, commercial-grade, responsive light-theme retail SaaS interface with Login/Registration UI, 11-item sidebar navigation, honest Dashboard empty states, and placeholder pages for planned modules — without implementing database, auth, billing, inventory, barcode, or AI logic.

**Files created / updated (`client/src/`):**
- Created `config/navigation.js` (11 sidebar items grouped into Overview, Operations, Intelligence, System)
- Created `components/ui/`: `Card.jsx`, `EmptyState.jsx`, `StatusBadge.jsx`, `Feedback.jsx`, `PasswordInput.jsx`
- Updated `components/layout/AppLayout.jsx` (fixed desktop sidebar, tablet/mobile slide-over drawer, sticky top bar with current date and live API status badge)
- Created `pages/auth/AuthLayout.jsx`, `pages/auth/LoginPage.jsx`, `pages/auth/RegisterPage.jsx` (client-side validation, password visibility toggle, honest pending-auth notice)
- Created `pages/DashboardPage.jsx` (welcome section, current date, store placeholder, `—` summary slots, quick actions, honest empty states for all 6 intelligence/activity sections, live `/api/health` card)
- Created `pages/ModulePlaceholderPage.jsx` (reusable placeholder for all 10 future modules)
- Updated `routes/AppRoutes.jsx` (wired `/login`, `/register`, `/`, `/dashboard` redirect, and all 10 module routes)
- Express backend (`server/`) was not modified. No new dependencies were added.

**Key design decisions:**
- Light slate/white surface palette with emerald primary accents for calm, high-contrast retail readability; no excessive gradients or animations.
- Zero fake metrics — every unpopulated section explicitly states no data is available yet.
- Auth screens validate locally and clearly disclose that backend authentication and database persistence are pending.
- Retained `client/src/pages/HomePage.jsx` untouched (superseded by `DashboardPage.jsx`).

**Actual verification results:**
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, `1655 modules`, `index-C9eL6D_F.css 26.78 kB`, `index-BtsU66ON.js 316.05 kB`, `5.74s`).
- Backend probe via Node `fetch` against `createApp().listen(0, '127.0.0.1')`:
  - `GET /api/health` → **HTTP 200**, `{"status":"ok","service":"kirana-iq-api","environment":"development","databaseConfigured":false,...}`
  - `GET /api/unknown` → **HTTP 404**, `{"error":{"code":"NOT_FOUND","message":"Route GET /api/unknown not found"}}`
- PowerShell `Start-Process` + `Invoke-RestMethod http://localhost:5000/api/health` timed out / failed to connect inside sandbox; resolved verification via in-process Node `fetch` on `127.0.0.1`.
- Static route check on `client/src/config/navigation.js`: **PASS** (11 unique routes verified).
- Interactive browser visual/responsive testing: **Not run** in this terminal session.

**Follow-ups:**
- Visually inspect `/`, `/login`, `/register`, and sidebar drawer on laptop & tablet widths.
- Phase 1 complete; stopped before Phase 2.

---

## 2026-12-26 — Phase 0 Review: Permanent Project Memory System

**Goal:** Add root-level memory files so every future developer or AI coding agent starts with accurate, verified project context before Phase 1 begins.

**Work performed:**
- Read existing root configs (`package.json`, `server/package.json`, `client/package.json`, `.env.example`) and all six `docs/*.md` files to ensure accuracy.
- Created root memory files:
  - `PROJECT_CONTEXT.md`
  - `PROJECT_STATUS.md`
  - `DEVELOPMENT_LOG.md`
  - `TASK_TRACKER.md`
  - `AGENTS.md`
  - `CHANGELOG.md`
- Left all working `client/` and `server/` code untouched.
- Did **not** start Phase 1.

**Verification:** Confirmed only documentation/memory files were added; no application code modified.

---

## 2026-12-26 — Phase 0: Project Foundation

**Goal:** Inspect empty repository and establish clean monorepo scaffolding, comprehensive design documentation, buildable React/Vite frontend shell, and modular Express API with health endpoint.

**Environment discovered:**
- Workspace `c:\Users\revan\OneDrive\Desktop\kiranaiq` initially contained only `.git`.
- Node.js `v24.15.0` installed.
- PowerShell execution policy blocks `npm.ps1`; `npm.cmd` works cleanly.

**Key decisions:**
- Used independent `client/` and `server/` packages with root `--prefix` scripts for clean Render deployment separation.
- Selected Express 5 (`^5.1.0`), Tailwind CSS v4 (`@tailwindcss/vite`), React 19, Vite 6, React Router 7, Lucide React, Recharts, and `@libsql/client`.
- Used Node's native `node --watch` for backend dev instead of adding `nodemon`.
- Designed `server/src/config/db.js` to initialize `@libsql/client` lazily so `/api/health` runs before Turso credentials exist.
- Modeled `money` in integer paise and `store_id` foreign keys across store-scoped tables for future multi-store readiness.
- Documented all 13 database tables and core invariants (multi-batch expiry, traceable `sale_items.batch_id`, `stock_movements` audit ledger, separate `stockout_events`).

**Verification results (actual):**
- `npm.cmd --prefix server install --no-audit --no-fund`: **PASS** (`89 packages` in `12s`; deprecation warning on transitive `node-domexception@1.0.0`).
- `npm.cmd --prefix client install --no-audit --no-fund`: **PASS** (`124 packages` in `42s`; deprecation warning on `recharts@2.15.4` suggesting v3).
- Backend runtime probe:
  - `GET http://localhost:5000/api/health` → **HTTP 200**, `{"status":"ok","service":"kirana-iq-api","environment":"development","databaseConfigured":false,"timestamp":"2026-12-26T08:29:10.551Z","uptimeSeconds":2}`
  - `GET http://localhost:5000/api/unknown` → **HTTP 404**
- `npm.cmd --prefix client run build`: **PASS** (`vite v6.4.6`, 1645 modules, `dist/index.html 0.48 kB`, `dist/assets/index-B_9oxvMF.css 12.10 kB`, `dist/assets/index-wOIrXfBL.js 279.97 kB`, `6.59s`).
- `git status -s`: Clean untracked root configs, `docs/`, `client/`, and `server/`; no secrets or build artifacts tracked.

**Notes / Follow-ups:**
- Note `npm.cmd` usage on Windows PowerShell.
- Consider upgrading `recharts` to v3 before building charts in Phase 5.
- Phase 0 stopped for user review before Phase 1.
