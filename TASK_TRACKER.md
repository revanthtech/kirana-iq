# KiranaIQ — Task Tracker

Status legend: `[x]` Done · `[ ]` Pending · `[~]` In Progress · `[!]` Blocked

---

## Phase 0 — Project Foundation (`Complete`)

- [x] Inspect empty repository and verify Node.js environment (`v24.15.0`)
- [x] Create root files (`README.md`, `.gitignore`, `.env.example`, `package.json`)
- [x] Create `docs/PROJECT_PLAN.md`
- [x] Create `docs/SYSTEM_ARCHITECTURE.md`
- [x] Create `docs/DATABASE_DESIGN.md` (13 entities, ER diagram, constraints, planned indexes)
- [x] Create `docs/FEATURE_ROADMAP.md`
- [x] Create `docs/TESTING_STRATEGY.md`
- [x] Create `docs/DEMO_DATA_PLAN.md`
- [x] Scaffold modular Express backend (`server/`) with `GET /api/health` and JSON `404`/error middleware
- [x] Scaffold React + Vite + Tailwind CSS v4 frontend shell (`client/`) with live health check card
- [x] Install backend (`89` pkgs) and frontend (`124` pkgs) dependencies
- [x] Verify `GET /api/health` (`200 OK`), `GET /api/unknown` (`404`), and `vite build` (`dist/` in `6.59s`)
- [x] Add permanent project memory system (`PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`, `TASK_TRACKER.md`, `AGENTS.md`, `CHANGELOG.md`)

---

## Phase 1 — Application UI & User Experience (`Complete`)

- [x] Read project memory files and inspect existing `client/` and `server/` code
- [x] Create centralized 11-item navigation config (`client/src/config/navigation.js`)
- [x] Create reusable UI primitives (`Card`, `EmptyState`, `StatusBadge`, `Feedback`, `PasswordInput`)
- [x] Upgrade `AppLayout.jsx` with responsive desktop sidebar, tablet/mobile drawer, topbar, and live API badge
- [x] Create `LoginPage.jsx` and `RegisterPage.jsx` with validation, password visibility toggle, and honest pending-auth notice
- [x] Create `DashboardPage.jsx` with welcome header, date, store placeholder, quick actions, honest empty states, and live `/api/health` card
- [x] Create `ModulePlaceholderPage.jsx` for all 10 planned modules
- [x] Wire all routes in `AppRoutes.jsx` (`/login`, `/register`, `/`, `/dashboard`, and 10 module routes)
- [x] Verify Vite production build (`5.74s`), Express `/api/health` (`200`), `/api/unknown` (`404`), and route definitions
- [x] Update project memory files and `README.md`
- [ ] Manual browser check of responsive layouts (`1280px`, `768px`, `390px`) and drawer interaction

---

## Phase 2 — Database Foundation, Schema & Demo Data (`Complete`)

- [x] Configure centralized async `@libsql/client` helper with local file dev default and Turso production compatibility
- [x] Create versioned SQL migration `001_initial_schema.sql` (13 tables, `is_demo`, partial unique barcode index, FK/CHECK constraints, indexes)
- [x] Build transactional idempotent migration runner (`server/src/db/migrate.js`) with `schema_migrations` table
- [x] Build deterministic, repeatable demo seed (`server/src/db/seedData.js`, `seed.js`: 1 store, 1 user, 15 suppliers, 150 products, 300 batches, 90-day sales, purchases, 2,641 stock movements, 8 stockouts, 5 alerts, 1 alert action)
- [x] Upgrade `GET /api/health` to report live database connectivity without leaking URLs/credentials
- [x] Add 12 isolated automated database tests (`server/test/database.test.js`) — `12/12 PASS`
- [x] Add `docs/DEPLOYMENT_GUIDE.md` and update all project docs & memory files
- [x] Verify `db:migrate`, repeated `db:seed`, `npm run test:server`, live `/api/health`, and `client/` Vite build

---

## Phase 3 — Auth & Core Master Data APIs/UI (`Complete`)

- [x] Create migration `002_auth_sessions_and_supplier_status.sql` (`sessions`, `suppliers.is_active`, `idx_users_email_lower`, query indexes) without modifying `001`
- [x] Implement async `scrypt` password hashing compatible with seeded demo user + timing-safe comparison
- [x] Implement revocable server-side sessions (SHA-256 token hash in DB, `HttpOnly`/`SameSite`/`Secure` cookie)
- [x] Implement exact Origin CSRF guard (`originCheck.js`) and bounded single-instance rate limiter (`rateLimiter.js`)
- [x] Implement `/api/auth/register`, `/login`, `/logout`, `/me` with atomic registration and role/store escalation protection
- [x] Implement store-scoped `products` CRUD, search, filters, pagination, allowlisted sorting, archive/restore, and supplier ownership check
- [x] Implement store-scoped `suppliers` CRUD, search, pagination, archive/restore, and linked product counts
- [x] Integrate `AuthContext`, `ProtectedRoute`/`GuestOnlyRoute`, real Login/Register (preview banners removed), `ProductsPage`, `SuppliersPage`, and live store info
- [x] Add automated test suites (`auth.test.js`, `products.test.js`, `suppliers.test.js`, updated `database.test.js`) — `29/29 PASS`
- [x] Verify `db:migrate` idempotency, `npm run test:server`, `client/` Vite build, and live `/api/health`
- [x] Update all project docs & memory files
- [ ] Manual interactive browser smoke check (Login, Register, Products, Suppliers, Sign out)

---

## Phase 4 — Batch Inventory, Purchases & Stock Ledger (`Pending`)

## Phase 2 — Batch Inventory & Purchases (`Pending`)

- [ ] Implement `purchases` & `purchase_items` receiving workflow
- [ ] Automatically create `batches` with expiry date and initial quantity on receipt
- [ ] Write matching `stock_movements` records for opening stock, receipts, write-offs, adjustments
- [ ] Build inventory UI with product totals and expandable batch-level expiry breakdown

## Phase 3 — Billing (POS) & FEFO Deduction (`Pending`)

- [ ] Implement transactional FEFO batch selection & deduction service
- [ ] Link every `sale_items` row to the exact `batch_id` deducted (splitting across batches when needed)
- [ ] Enforce atomic rollback / zero negative inventory
- [ ] Build responsive laptop/tablet POS billing screen, bill history, and receipt view

## Phase 4 — Stockouts & Intelligence Engine (`Pending`)

- [ ] Implement `stockout_events` logging strictly separate from `sales`
- [ ] Build backend services for sales velocity, days-of-stock remaining, expiry risk, reorder suggestions
- [ ] Generate persistent `alerts` with `metrics_snapshot_json`, `recommended_action`, and `explanation`
- [ ] Implement `alert_actions` tracking and UI workflow

## Phase 5 — Dashboards, Trends & Barcode Scanning (`Pending`)

- [ ] Evaluate upgrading `recharts` from `2.15.x` to `v3`
- [ ] Build executive dashboard with semantic status badges
- [ ] Add Recharts trend, category, expiry exposure, and stockout visualizations
- [ ] Add browser camera-based barcode scanning for lookup, receiving, and billing

## Phase 6 — Gemini AI Assistant (`Pending`)

- [ ] Integrate Gemini API strictly in backend services
- [ ] Ground explanations in `metrics_snapshot_json` (no hallucinated stock numbers)
- [ ] Ensure graceful fallback to deterministic explanation text on AI failure

## Phase 7 — Testing, Hardening & Deployment (`Pending`)

- [ ] Expand automated unit, integration, and smoke test coverage
- [ ] Add realistic 30-day Indian kirana demo dataset per `docs/DEMO_DATA_PLAN.md`
- [ ] Complete security review, error boundaries, and empty/loading states
- [ ] Deploy backend & frontend to Render backed by managed Turso database
