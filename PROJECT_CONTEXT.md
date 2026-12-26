# KiranaIQ — Project Context

> Permanent architecture and engineering context for developers and AI coding agents. Read this file together with `PROJECT_STATUS.md` and `AGENTS.md` before making changes.

## 1. Product Vision

**KiranaIQ** is an AI-powered supermarket inventory intelligence platform for small supermarkets and kirana stores in India. Built as a final-year engineering portfolio project with a path to a lightweight commercial SaaS.

Its core differentiator is connecting five operational signals into explainable shopkeeper actions (**what to do** and **why**):
1. **Expiry risk** — batch-level shelf life and FEFO visibility.
2. **Sales velocity** — how fast each SKU sells over time.
3. **Stock availability** — current sellable quantity across active batches.
4. **Missed demand** — unfulfilled customer requests tracked separately from sales.
5. **Purchasing recommendations** — data-backed reorder suggestions factoring lead time and demand.

## 2. Architecture Principles

1. **Single-store v1, multi-store ready:** Operate as a single default store initially; keep `store_id` foreign keys on store-scoped tables for future SaaS expansion without implementing multi-tenancy now.
2. **Decoupled frontend and backend:** Independent `client/` (React + Vite) and `server/` (Express REST API) packages inside one monorepo (no npm workspaces hoisting, so Render can deploy each independently).
3. **Layered backend:** Strict downward flow — `routes → middleware → controllers → services → repositories → @libsql/client`.
4. **Server-side business logic:** All FEFO deductions, expiry risk math, velocity calculations, reorder recommendations, and AI prompt grounding live in `server/src/services/`, never in React.
5. **Async database access:** Parameterized SQL via `@libsql/client` strictly inside `server/src/repositories/`.
6. **Lazy DB client:** `server/src/config/db.js` initializes `@libsql/client` only when `TURSO_DATABASE_URL` is set, allowing `/api/health` to run without live credentials during early foundation work.
7. **Secrets safety:** Never commit `.env`, tokens, or API keys. Only `VITE_`-prefixed public values are exposed to the browser.
8. **Design direction:** Clean, high-contrast retail SaaS UI responsive for laptop and tablet; semantic stock indicators; minimal clutter and animation.

## 3. Technology Stack

| Layer | Technology | Installed Version (package.json) |
| --- | --- | --- |
| **Runtime** | Node.js | `v24.15.0` local (`>=20.0.0` engine) |
| **Frontend framework** | React / React DOM | `^19.1.0` |
| **Build tool** | Vite | `^6.3.5` (resolved `6.4.6`) |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `^4.1.7` |
| **Routing** | React Router (`react-router-dom`) | `^7.6.0` |
| **Icons** | Lucide React | `^0.511.0` |
| **Charts** | Recharts | `^3` (upgraded in Phase 7) |
| **Barcode** | Native `BarcodeDetector` + `@zxing/browser` (lazy fallback) | Installed in `client/` (Phase 7) |
| **Backend framework** | Express (ES Modules) | `^5.1.0` |
| **CORS / Env** | `cors` / `dotenv` | `^2.8.5` / `^16.5.0` |
| **Database client** | Turso / libSQL (`@libsql/client`) | `^0.15.15` |
| **AI** | Gemini REST API (`gemini-2.5-flash` default, backend-only) | Implemented (native `fetch`, no SDK bloat) |
| **Deployment** | GitHub + Render (`render.yaml`) + Turso | Blueprint ready (manual secrets pending) |

## 4. Actual Folder Structure

```text
kiranaiq/
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js               # React + Tailwind v4 plugins; /api proxy → localhost:5000
│   └── src/
│       ├── main.jsx
│       ├── App.jsx                  # BrowserRouter + AuthProvider wrapper
│       ├── index.css                # Tailwind v4 import
│       ├── context/AuthContext.jsx  # Cookie session state (login/register/logout/me)
│       ├── utils/currency.js        # INR formatting & paise conversion helpers
│       ├── config/navigation.js     # 11 sidebar routes (Dashboard, Products, Suppliers, Inventory, Purchases, Billing, Expiry, Alerts live)
│       ├── routes/AppRoutes.jsx     # ProtectedRoute, GuestOnlyRoute, module routes
│       ├── components/
│       │   ├── layout/AppLayout.jsx # Responsive SaaS sidebar drawer, live store/user/logout
│       │   ├── products/ProductFormModal.jsx
│       │   ├── suppliers/SupplierFormModal.jsx
│       │   ├── purchases/PurchaseFormModal.jsx
│       │   ├── alerts/LogStockoutModal.jsx
│       │   ├── billing/
│       │   │   ├── CartPanel.jsx
│       │   │   ├── CheckoutModal.jsx
│       │   │   ├── ReceiptModal.jsx
│       │   │   └── SalesHistoryTab.jsx
│       │   ├── inventory/
│       │   │   ├── OpeningStockModal.jsx
│       │   │   └── BatchAdjustmentModal.jsx
│       │   └── ui/
│       │       ├── Card.jsx
│       │       ├── EmptyState.jsx
│       │       ├── Feedback.jsx     # LoadingState & ErrorBanner
│       │       ├── PasswordInput.jsx
│       │       └── StatusBadge.jsx
│       ├── pages/
│       │   ├── DashboardPage.jsx    # Live store card, honest empty states, live /api/health
│       │   ├── ProductsPage.jsx     # Full search/filter/sort/paginate/CRUD/archive UI
│       │   ├── SuppliersPage.jsx    # Full search/filter/paginate/CRUD/archive UI
│       │   ├── PurchasesPage.jsx    # Search/filter/history/detail/multi-line receiving UI
│       │   ├── InventoryPage.jsx    # Stock & Batches + Movement Ledger tabs
│       │   ├── BillingPage.jsx      # POS checkout (keyboard-wedge scanner) + Sales History tabs
│       │   ├── AlertsPage.jsx       # Action Alerts (Capital-at-Risk) + Missed Demand tabs
│       │   ├── ExpiryIntelligencePage.jsx # ₹ Capital-at-Risk ranked batches + cost-floor discount guidance
│       │   ├── ModulePlaceholderPage.jsx # Placeholder for Phase 7+ modules
│       │   ├── HomePage.jsx         # Phase 0 page (retained, unused)
│       │   └── auth/
│       │       ├── AuthLayout.jsx
│       │       ├── LoginPage.jsx    # Real /api/auth/login integration
│       │       └── RegisterPage.jsx # Real /api/auth/register integration
│       └── services/apiClient.js    # Centralized fetch wrapper (credentials: 'include')
├── server/
│   ├── package.json                 # type: module; dev uses node --watch; db:migrate, db:seed, test
│   ├── test/
│   │   ├── database.test.js         # 12 isolated libSQL DB, migration & health tests
│   │   ├── auth.test.js             # 8 auth, session, CSRF origin & rate-limit tests
│   │   ├── products.test.js         # 5 product CRUD, validation, archive & isolation tests
│   │   ├── suppliers.test.js        # 4 supplier CRUD, archive & isolation tests
│   │   ├── purchases.test.js        # 6 atomic purchase receiving & isolation tests
│   │   ├── inventory.test.js        # 6 batch inventory, CAS concurrency & ledger tests
│   │   ├── sales.test.js            # 6 POS checkout, FEFO splitting & oversell tests
│   │   └── intelligence.test.js     # 9 FEFO Capital-at-Risk, stockout, RBAC, lifecycle & boundary tests
│   └── src/
│       ├── server.js                # Boots HTTP listener on env.port (default 5000)
│       ├── app.js                   # Express app factory (CORS, JSON limit, Origin guard, routes)
│       ├── config/env.js            # dotenv + local libSQL default + cookie/session settings
│       ├── config/db.js             # createDbClient, getDbClient, enableForeignKeys, checkDatabaseHealth
│       ├── routes/index.js          # Mounts /health, /auth, /products, /suppliers, /purchases, /inventory, /sales, /stockouts, /alerts, /intelligence
│       ├── routes/healthRoutes.js
│       ├── routes/authRoutes.js
│       ├── routes/productRoutes.js
│       ├── routes/supplierRoutes.js
│       ├── routes/purchaseRoutes.js
│       ├── routes/inventoryRoutes.js
│       ├── routes/saleRoutes.js
│       ├── routes/stockoutRoutes.js
│       ├── routes/alertRoutes.js
│       ├── routes/intelligenceRoutes.js
│       ├── controllers/healthController.js # Async DB-aware /api/health endpoint
│       ├── controllers/authController.js
│       ├── controllers/productController.js
│       ├── controllers/supplierController.js
│       ├── controllers/purchaseController.js
│       ├── controllers/inventoryController.js
│       ├── controllers/saleController.js
│       ├── controllers/stockoutController.js
│       ├── controllers/alertController.js
│       ├── controllers/intelligenceController.js
│       ├── middleware/errorHandler.js # JSON 404 + centralized error handler (supports details)
│       ├── middleware/authMiddleware.js # requireAuth & requireRole
│       ├── middleware/originCheck.js # Exact Origin CSRF guard
│       ├── middleware/rateLimiter.js # Bounded in-memory sliding-window limiter
│       ├── services/
│       │   ├── authService.js
│       │   ├── productService.js
│       │   ├── supplierService.js
│       │   ├── purchaseService.js
│       │   ├── inventoryService.js
│       │   ├── saleService.js
│       │   ├── stockoutService.js
│       │   ├── intelligenceService.js
│       │   └── alertService.js
│       ├── repositories/
│       │   ├── storeRepository.js
│       │   ├── userRepository.js
│       │   ├── sessionRepository.js
│       │   ├── productRepository.js
│       │   ├── supplierRepository.js
│       │   ├── purchaseRepository.js
│       │   ├── batchRepository.js
│       │   ├── stockMovementRepository.js
│       │   ├── saleRepository.js
│       │   ├── stockoutRepository.js
│       │   ├── alertRepository.js
│       │   └── intelligenceQueryRepository.js
│       ├── validators/
│       │   ├── authValidator.js
│       │   ├── productValidator.js
│       │   ├── supplierValidator.js
│       │   ├── purchaseValidator.js
│       │   ├── inventoryValidator.js
│       │   ├── saleValidator.js
│       │   ├── stockoutValidator.js
│       │   └── alertValidator.js
│       ├── utils/
│       │   ├── AppError.js
│       │   ├── password.js          # Async scrypt + timingSafeEqual (demo hash compatible)
│       │   ├── cookies.js           # SHA-256 token hash + HttpOnly/SameSite/Secure helpers
│       │   ├── date.js              # Store-timezone YYYY-MM-DD, local UTC day bounds + roundQty helpers
│       │   └── dbResolver.js
│       └── db/
│           ├── migrate.js           # Versioned SQL migration runner (schema_migrations)
│           ├── migrations/
│           │   ├── 001_initial_schema.sql # 13 tables + indexes + constraints
│           │   ├── 002_auth_sessions_and_supplier_status.sql # sessions, suppliers.is_active, LOWER(email) unique
│           │   └── 003_inventory_purchase_indexes.sql # purchase & stock_movement indexes
│           ├── seedData.js          # Deterministic 150-product / 300-batch / 90-day generator
│           └── seed.js              # Idempotent demo data seeder
├── docs/
│   ├── PROJECT_PLAN.md
│   ├── SYSTEM_ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── FEATURE_ROADMAP.md
│   ├── TESTING_STRATEGY.md
│   └── DEMO_DATA_PLAN.md
├── .env.example
├── .gitignore
├── package.json                     # Root convenience scripts
├── README.md
├── PROJECT_CONTEXT.md
├── PROJECT_STATUS.md
├── DEVELOPMENT_LOG.md
├── TASK_TRACKER.md
├── AGENTS.md
└── CHANGELOG.md
```

## 5. Database Design Summary (13 Planned Tables)

Full schema, ER diagram, column constraints, and planned indexes live in `docs/DATABASE_DESIGN.md`. No tables or migrations exist in code yet (scheduled for Phase 1).

| Table | Purpose | Key Design Rule |
| --- | --- | --- |
| `stores` | Store metadata (`STORE-001` default) | Multi-store ready root entity |
| `users` | Owners/managers/cashiers | Password hashes only; FK → `stores` |
| `suppliers` | Distributors/vendors | Tracks `lead_time_days` for reorder math |
| `products` | Catalog master data | **No** mutable stock or single expiry column |
| `batches` | Physical stock lots | 1 product → N batches; own `expiry_date` & `remaining_qty >= 0` |
| `purchases` | Purchase order/receipt headers | FK → `suppliers` |
| `purchase_items` | Purchase line items | Receiving creates/links `batches` |
| `sales` | Customer bill headers | 1 sale → N `sale_items` |
| `sale_items` | Sold line items | Required `batch_id` FK for exact FEFO deduction traceability |
| `stock_movements` | Immutable stock audit ledger | Every `batches.remaining_qty` change logs delta + `balance_after` |
| `stockout_events` | Missed demand observations | Strictly separate from `sales` / `sale_items` |
| `alerts` | Explainable recommendations | Persists `recommended_action`, `explanation`, `metrics_snapshot_json` |
| `alert_actions` | Shopkeeper responses to alerts | Tracks acknowledgement, discounts, POs, write-offs |

**Conventions:** TEXT UUID PKs, ISO-8601 UTC timestamps, `YYYY-MM-DD` expiry dates, monetary amounts as integer **paise**, `PRAGMA foreign_keys = ON`.

## 6. Environment Variables

Defined in `.env.example`:
- **Server:** `NODE_ENV`, `PORT` (`5000`), `CLIENT_ORIGIN` (`http://localhost:5173`)
- **Database:** `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
- **AI (Phase 6):** `GEMINI_API_KEY`
- **Client:** `VITE_API_BASE_URL` (`http://localhost:5000/api`)

## 7. Useful Commands

Run from repository root (`c:\Users\revan\OneDrive\Desktop\kiranaiq`):

| Task | Command |
| --- | --- |
| Install both apps | `npm run install:all` |
| Start backend dev (`node --watch`) | `npm run dev:server` |
| Start backend prod | `npm run start:server` |
| Start frontend dev (Vite :5173) | `npm run dev:client` |
| Build frontend prod (`client/dist/`) | `npm run build:client` |
| Preview frontend prod build | `npm run preview:client` |
| Run database migrations | `npm run db:migrate` |
| Seed deterministic demo data | `npm run db:seed` |
| Run isolated database tests | `npm run test:server` |

> **Windows PowerShell:** If `npm` is blocked by execution policy (`PSSecurityException`), replace `npm` with `npm.cmd`.

## 8. Planned Roadmap

See `docs/FEATURE_ROADMAP.md` for full details:
- **Phase 0:** Project foundation, docs, health API, React shell *(Complete)*
- **Phase 1:** Application UI & UX — Login/Register UI, 11-item SaaS sidebar, honest Dashboard, placeholder routes *(Complete)*
- **Phase 2:** Database foundation — local/Turso libSQL config, 13-table versioned migration, deterministic demo seed, DB-aware `/api/health`, 12 isolated DB tests *(Complete)*
- **Phase 3:** Real authentication (scrypt + revocable HttpOnly sessions + CSRF Origin guard + rate limiting) & store-scoped `products` / `suppliers` CRUD APIs and UI *(Complete)*
- **Phase 4:** Batch inventory, purchase receiving, `stock_movements` audit ledger *(Complete)*
- **Phase 5:** Billing (POS) & transactional FEFO batch deduction *(Complete)*
- **Phase 6 & 6.1:** Stockout logging, cumulative FEFO expiry/velocity/reorder intelligence, Capital-at-Risk cost-floor guidance, role-guarded alerts, lifecycle auto-resolution/suppression & audit notes *(Complete)*
- **Phase 7:** Business Analytics (Recharts v3, batch COGS, Hamilton discount allocation), live Dashboard & browser camera barcode scanning *(Complete)*
- **Phase 8:** Read-only Gemini AI assistant (with deterministic fallback), `React.lazy()` code splitting (`-71.3%` initial JS), security headers & audit, Render Blueprint *(Complete)*
