# KiranaIQ — Task Tracker

Status legend: `[x]` Done · `[ ]` Pending · `[~]` In Progress · `[!]` Blocked

---

## Phase 0 — Project Foundation (`Complete`)

- [x] Inspect empty repository and verify Node.js environment (`v24.15.0`)
- [x] Create root files (`README.md`, `.gitignore`, `.env.example`, `package.json`)
- [x] Create `docs/` planning documents (`PROJECT_PLAN`, `SYSTEM_ARCHITECTURE`, `DATABASE_DESIGN`, `FEATURE_ROADMAP`, `TESTING_STRATEGY`, `DEMO_DATA_PLAN`)
- [x] Scaffold modular Express backend (`server/`) with `GET /api/health` and JSON `404`/error middleware
- [x] Scaffold React + Vite + Tailwind CSS v4 frontend shell (`client/`) with live health check card
- [x] Install backend (`89` pkgs) and frontend (`124` pkgs) dependencies
- [x] Add permanent project memory system (`PROJECT_CONTEXT`, `PROJECT_STATUS`, `DEVELOPMENT_LOG`, `TASK_TRACKER`, `AGENTS`, `CHANGELOG`)

---

## Phase 1 — Application UI & User Experience (`Complete`)

- [x] Centralized 11-item navigation config (`client/src/config/navigation.js`)
- [x] Reusable UI primitives (`Card`, `EmptyState`, `StatusBadge`, `Feedback`, `PasswordInput`)
- [x] Responsive desktop sidebar, tablet/mobile drawer, topbar, and live API badge (`AppLayout.jsx`)
- [x] Login/Register UI pages, honest Dashboard empty states, and placeholder pages
- [x] Wire routes in `AppRoutes.jsx` and verify Vite build
- [ ] Manual browser check of responsive layouts (`1280px`, `768px`, `390px`)

---

## Phase 2 — Database Foundation, Schema & Demo Data (`Complete`)

- [x] Centralized async `@libsql/client` helper with local file dev default and Turso production compatibility
- [x] Versioned SQL migration `001_initial_schema.sql` (13 domain tables, constraints, indexes, `is_demo`)
- [x] Transactional idempotent migration runner (`server/src/db/migrate.js`) with `schema_migrations`
- [x] Deterministic, repeatable demo seed (`seedData.js`, `seed.js`: 1 store, 1 user, 15 suppliers, 150 products, 300 batches, 90-day sales, 2,641 stock movements)
- [x] DB-aware `GET /api/health` without URL/credential leakage
- [x] 12 isolated database tests (`server/test/database.test.js`) and `docs/DEPLOYMENT_GUIDE.md`

---

## Phase 3 — Auth & Core Master Data APIs/UI (`Complete`)

- [x] Migration `002_auth_sessions_and_supplier_status.sql` (`sessions`, `suppliers.is_active`, `idx_users_email_lower`)
- [x] Async `scrypt` hashing (demo-user compatible), revocable SHA-256-hashed sessions, `HttpOnly`/`SameSite`/`Secure` cookies
- [x] Exact Origin CSRF guard (`originCheck.js`) and bounded single-instance rate limiter (`rateLimiter.js`)
- [x] `/api/auth/register`, `/login`, `/logout`, `/me` with atomic registration and escalation prevention
- [x] Store-scoped `products` and `suppliers` CRUD, search, filters, pagination, and archive/restore APIs + UI
- [x] `auth.test.js`, `products.test.js`, `suppliers.test.js` (`29/29 PASS` through Phase 3)
- [ ] Manual browser walkthrough of Login, Register, Products, Suppliers, Sign out (blocked in CLI session by missing Chrome remote debugging port)

---

## Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger (`Complete`)

- [x] Migration `003_inventory_purchase_indexes.sql` (indexes for purchases and stock movements; `001` & `002` untouched)
- [x] Store-scoped repositories (`purchaseRepository.js`, `batchRepository.js`, `stockMovementRepository.js`)
- [x] Validators (`purchaseValidator.js`, `inventoryValidator.js`) with decimal quantity & perishable expiry validation
- [x] Atomic `purchaseService.js` (`purchases` + `purchase_items` + `batches` + `stock_movements`, server-computed integer paise totals)
- [x] Atomic `inventoryService.js` (sellable vs. expired stock separation, opening stock, concurrent-safe CAS adjustments/write-offs with mandatory reasons)
- [x] Controllers & routes (`/api/purchases`, `/api/inventory`) with `requireAuth` and `requireRole('owner', 'manager')`
- [x] React `PurchasesPage` + `PurchaseFormModal` and `InventoryPage` (`Stock & Batches` + `Movement Ledger` tabs) + `OpeningStockModal` + `BatchAdjustmentModal`
- [x] Automated suites `purchases.test.js` (6 tests) & `inventory.test.js` (6 tests) — total **`41/41 PASS`**
- [x] Verify `db:migrate` idempotency (`Applied: 0 | Skipped: 3`), full backend tests, `client/` Vite build, and live `/api/health`
- [x] Update all project docs & memory files, fix duplicate Phase headings, align `FEATURE_ROADMAP.md`
- [ ] Manual interactive browser walkthrough of Purchases & Inventory UI

---

## Phase 5 — Billing (POS) & FEFO Deduction (`Complete`)

- [x] Reuse existing `sales`, `sale_items`, and `stock_movements` schema (no migration `004` needed)
- [x] Create `saleRepository.js`, `saleValidator.js`, `saleService.js`, `saleController.js`, `saleRoutes.js`
- [x] Enforce strict FEFO allocation across active, non-expired batches with optimistic CAS oversell protection
- [x] Enforce DB-authoritative prices/totals, duplicate-line merging, integer-paise discounts, and unique `BILL-YYYYMMDD-<6HEX>` numbers
- [x] Build responsive `BillingPage.jsx` (`POS Checkout` + `Sales History` tabs), keyboard-wedge USB scanner support, `CartPanel`, `CheckoutModal`, `ReceiptModal` (`@media print`), and `SalesHistoryTab`
- [x] Add `server/test/sales.test.js` (6 tests) — total **`47/47 PASS`**
- [x] Verify `db:migrate`, full backend test suite, `client/` Vite build, and live `/api/health`
- [x] Update all project docs & memory files
- [ ] Manual browser check of POS checkout, scanner Enter-key flow, and print receipt preview

## Phase 6 — Stockouts, Alerts & Intelligence Engine (`Complete`)

- [x] Complete Innovation & Market-Gap Discovery Report — selected **Capital-at-Risk Action Quantification & Cost-Floor Discount Guidance** (zero new tables/migrations)
- [x] Create repositories (`stockoutRepository.js`, `alertRepository.js`, `intelligenceQueryRepository.js`)
- [x] Create validators (`stockoutValidator.js`, `alertValidator.js`)
- [x] Create deterministic `intelligenceService.js` (daily velocity, days-of-stock, expiry risk `capitalAtRiskPaise`, `maxDiscountPctWithoutLoss`, overstock cash trapped, missed-demand-aware reorder qty, idempotent alert refresh)
- [x] Create `stockoutService.js` (strictly separate from `sales`), `alertService.js` (transactional action history & status transitions), controllers & routes (`/api/stockouts`, `/api/alerts`, `/api/intelligence`)
- [x] Build `AlertsPage.jsx` (`Action Alerts` + `Missed Demand` tabs), `LogStockoutModal.jsx`, and `ExpiryIntelligencePage.jsx`
- [x] Add `server/test/intelligence.test.js` (4 tests) — total **`51/51 PASS`**
- [x] Update all docs & memory files (including innovation rationale & limitations)
- [ ] Manual browser check of Alerts refresh, alert actions, stockout logging, and Expiry Intelligence table

## Phase 6.1 — Intelligence Accuracy, Security & Reliability (`Complete`)

- [x] Fix cumulative FEFO multi-batch expiry forecasting (`expiry_date ASC, received_date ASC`) and verify ₹100 audit example (`0` and `2` unsold)
- [x] Separate unquantified `shelf_empty` observations from confirmed missed demand (`NULL` never converted to `1`)
- [x] Enforce role permissions on `POST /api/alerts/:id/actions` (`cashier`: `acknowledged`/`note_added` only; `owner`/`manager`: full actions) and terminal-state `409` guards
- [x] Harden smart reordering (exclude expiring-soon stock, avoid zero-sales auto-orders, pause on active expiry risk when cover suffices, deterministic latest batch cost)
- [x] Track observed product history (`observedDays`) with `insufficient_history` labelling preventing false dead-stock flags
- [x] Include archived products' remaining expired/expiring stock in Expiry Intelligence (write-off only, never reorder/overstock)
- [x] Auto-resolve stale active alerts on refresh with audit note, suppress dismissed duplicates while persisting condition, and recreate on recurrence/escalation
- [x] Upgrade `LogStockoutModal` to searchable paginated picker (removes `limit: 100` truncation), add expandable alert action history & notes panel in `AlertsPage`, sort alerts by `severity + capitalAtRiskPaise DESC`
- [x] Add store-timezone UTC day boundaries (`Asia/Kolkata`), strict query/date-range validation, invalid `shelf_empty` rejection, archived stockout rejection, and MRP cap on cost-floor guidance
- [x] Expand `server/test/intelligence.test.js` to 9 tests — total **`56/56 PASS`**, client build **`PASS`**, live `/api/health` **`200`**
- [ ] Manual browser check of searchable stockout picker, expandable history drawer, and archived/low-history badges

## Phase 7 — Business Analytics, Trends & Camera Barcode Scanning (`Complete`)

- [x] Upgrade `recharts` to `v3` and install `@zxing/browser` fallback (0 vulnerabilities)
- [x] Build `/api/analytics` (`overview`, `products`, `products/:productId`, `operations`) with store-scoped SQL & zero join multiplication
- [x] Implement exact batch-level COGS (`sale_items.batch_id → batches.unit_cost_paise`) and Largest-Remainder (Hamilton) proportional bill-level discount allocation
- [x] Build `SalesAnalyticsPage.jsx` (8 KPIs + prev period delta, daily/weekly/monthly charts, category bar/donut, product rankings, inventory/supplier/stockout analytics) and `ProductDrilldownModal.jsx`
- [x] Connect `DashboardPage.jsx` to live 30-day metrics & trend chart (preserving honest empty states for zero-data stores)
- [x] Build `CameraBarcodeScannerModal.jsx` (on-demand permission, native `BarcodeDetector` + lazy ZXing fallback, camera switching, duplicate cooldown, cleanup on unmount, manual fallback) and integrate into `BillingPage` (POS) & `ProductsPage`
- [x] Add `server/test/analytics.test.js` (6 tests) — total **`62/62 PASS`**, Vite build **`PASS`**, live `/api/health` **`200`**
- [x] Update all docs & memory files
- [ ] Manual browser verification of charts, drill-down modal, and live webcam/phone camera scanning

## Phase 8 — Gemini AI Assistant, Hardening & Deployment (`Complete`)

- [x] Implement strictly read-only `/api/ai/status` and rate-limited `/api/ai/ask` (native `fetch` to Gemini REST API via `x-goog-api-key` header, zero new backend deps)
- [x] Ground AI strictly in Phase 6.1/7 verified store summaries (`buildStoreAiContext`), strip all PII/secrets, frame user/DB text as untrusted data, clamp oversized responses, and fall back gracefully to deterministic summaries on missing key/timeout/`429`/`5xx`
- [x] Build `AiAssistantPage.jsx` with suggested prompts, period selector, read-only badge, mode indicator, data-source tags, and bounded 6-turn history
- [x] Optimize frontend via route-level `React.lazy()` + `<Suspense>` and lazy-loaded `SalesTrendChart` — cut initial JS **`1,037.65 kB` → `297.84 kB`** (`-71.3%`, 0 chunk warnings)
- [x] Harden Express security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`, `CORP`, prod `HSTS`, removed `X-Powered-By`) and run `npm audit --omit=dev` (`0` vulnerabilities in server & client)
- [x] Fix `aiRoutes.js` rate-limiter option (`keyGenerator`), add `render.yaml` Blueprint, update `.env.example` and `docs/DEPLOYMENT_GUIDE.md`
- [x] Add `server/test/ai.test.js` (8 tests) — total **`70/70 PASS`**, client build **`PASS`**, live `/api/health` **`200`**
- [x] Update all docs & project memory files
- [x] Fix Smart Reorder UI visibility defect — add `SmartReorderTab.jsx` at `/purchases?tab=reorder`, prefill `PurchaseFormModal`, link from `AlertsPage` & `DashboardPage`, add Amul Taaza Milk 500ml regression test (`71/71 PASS`)
- [x] Fix Expiry Clearance Discount workflow — add `ApplyDiscountModal.jsx` and atomic `applyDiscount` support distinguishing live price updates, offline-only records, and alert resolution (`74/74 PASS`)
- [x] Phase 9 Deployment Preparation — audit & harden `render.yaml`, CORS/origin normalization, graceful shutdown, CLI cleanup, `deploy:check` preflight, and staging runbook in `docs/DEPLOYMENT_GUIDE.md`
- [ ] Provision Turso + Render staging secrets, run remote `db:migrate` + `deploy:check`, and complete live staging browser/camera/printer QA
