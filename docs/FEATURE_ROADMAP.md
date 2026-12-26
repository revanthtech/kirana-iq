# KiranaIQ — Feature Roadmap

> **Current status:** All planned Phases 0–8 **Complete** (ready for live Render + Turso deployment and manual QA).

## Phase 0 — Project Foundation (`Complete`)
- Monorepo scaffold (`client/`, `server/`, `docs/`), root scripts, `.env.example`, `.gitignore`.
- Modular Express 5 API with `/api/health` and React 19 + Vite 6 + Tailwind v4 shell.
- Permanent root project memory system (`PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`, `TASK_TRACKER.md`, `AGENTS.md`, `CHANGELOG.md`).

## Phase 1 — Application UI & User Experience (`Complete`)
- Light-theme commercial retail SaaS shell with 11-item responsive sidebar/drawer.
- Login & Registration UI pages, honest Dashboard empty states, and reusable placeholder pages.

## Phase 2 — Database Foundation, Schema & Demo Data (`Complete`)
- Centralized Turso/libSQL connection helper with local dev file default (`server/data/kiranaiq-dev.db`).
- Versioned SQL migration runner (`schema_migrations`) and `001_initial_schema.sql` (13 domain tables + constraints + indexes).
- Deterministic, repeatable demo dataset (1 store, 1 admin user, 15 suppliers, 150 products, 300 batches, 90 days of sales, 2,641 stock movements).
- DB-aware `/api/health` endpoint and 12 isolated database tests.

## Phase 3 — Real Authentication, Products & Suppliers (`Complete`)
- Migration `002_auth_sessions_and_supplier_status.sql` (`sessions`, `suppliers.is_active`, unique `LOWER(email)`).
- Async `scrypt` password hashing (demo-user compatible), revocable SHA-256-hashed DB sessions, `HttpOnly`/`SameSite`/`Secure` cookies, exact Origin CSRF guard, bounded rate limiting, and role middleware.
- Store-scoped `products` and `suppliers` CRUD, search, filters, pagination, and archive/restore APIs + React UI.

## Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger (`Complete`)
- Migration `003_inventory_purchase_indexes.sql` (query indexes for purchases and stock movements).
- Atomic multi-item purchase receiving (`purchases`, `purchase_items`, `batches`, `stock_movements`).
- Product-level inventory summary separating sellable vs. expired stock, expandable batch breakdowns, opening stock, and concurrent-safe batch adjustments/write-offs with mandatory reasons.
- Paginated, filterable read-only `stock_movements` audit ledger + React `PurchasesPage` and `InventoryPage`.

## Phase 5 — Billing (POS) & FEFO Deduction (`Complete`)
- Fast, responsive billing screen for laptop/tablet with keyboard-wedge USB barcode scanner input.
- Multi-product cart with DB-authoritative pricing, integer-paise discounts, and cash/UPI/card checkout.
- Transactional FEFO (First-Expired, First-Out) batch deduction with optimistic CAS oversell protection, unique `BILL-YYYYMMDD-<6HEX>` numbers, linked `sale_items`, and `sale_deduction` `stock_movements`.
- Paginated sales history and printable customer receipts (`@media print`).

## Phase 6 — Stockouts, Alerts & Intelligence Engine (`Complete`)
- Separate `stockout_events` missed-demand logging (`customer_request`, `shelf_empty`, `partial_fulfillment`).
- Deterministic backend services computing daily sales velocity, days-of-stock remaining, expiry risk scores, overstock exposure, and reorder recommendations factoring lead time and missed demand.
- **Signature enhancement:** *Capital-at-Risk Action Quantification & Cost-Floor Discount Guidance* — ranks expiry risks by estimated ₹ purchase cost at risk and shows maximum loss-free discount %.
- Persistent idempotent `alerts` and `alert_actions` workflow + React `AlertsPage` and `ExpiryIntelligencePage`.

## Phase 7 — Dashboards, Trends & Barcode Scanning (`Complete`)
- Upgraded Recharts to `v3` and added lazy-loaded `@zxing/browser` fallback for camera barcode scanning.
- Full `/api/analytics` backend (`overview`, `products`, `products/:productId`, `operations`) with batch-level COGS, Hamilton proportional discount allocation, store-timezone trends, inventory/supplier/stockout analytics, and zero join multiplication.
- Responsive `SalesAnalyticsPage`, `ProductDrilldownModal`, and live `DashboardPage`.
- `CameraBarcodeScannerModal` integrated into `BillingPage` (POS) and `ProductsPage` (catalog lookup).

## Phase 8 — Gemini AI Assistant, Hardening & Deployment (`Complete`)
- Backend-only read-only Gemini REST integration (`/api/ai`, `/ai-assistant`) grounded in Phase 6.1/7 summaries with deterministic fallback, PII stripping, prompt-injection framing, and rate limiting.
- Route-level `React.lazy()` code splitting cutting initial JS bundle by **71.3%** (`1,037.65 kB` → `297.84 kB`).
- Security response headers, `npm audit --omit=dev` (`0` vulnerabilities), `render.yaml` Blueprint, and updated deployment docs.

## Future Horizon (Post-v1 SaaS)
- Multi-store switching & consolidated reporting (leveraging existing `store_id` columns).
- Role-based invite workflow for cashiers/managers.
- GST invoice formatting and WhatsApp/SMS alert digests.
