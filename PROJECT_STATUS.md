# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.4.0`
**Current phase:** Phase 3 — Authentication, Products & Suppliers (**Complete**)
**Next phase:** Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger (**Not started**)

## 1. Executive Summary

KiranaIQ now has end-to-end real authentication (revocable server-side SHA-256-hashed sessions, `HttpOnly` cookies, exact Origin CSRF guard, bounded rate limiting, async `scrypt` compatible with the seeded demo user), strict store-isolated CRUD APIs for `products` and `suppliers` (with safe soft-archiving), and live frontend integration on Login, Register, Dashboard store info, Products, and Suppliers pages. All 29 isolated backend tests and the Vite production build pass.

## 2. Implemented Features

### Phase 0, 1 & 2 (Preserved)
- Monorepo configs, docs, and permanent project memory system.
- Light-theme responsive retail SaaS UI with 11-item sidebar and honest empty states on intelligence/analytics sections.
- Turso/libSQL foundation, migration `001_initial_schema.sql` (unmodified), deterministic 150-product / 300-batch / 90-day demo seed, and DB-aware `/api/health`.

### Phase 3 — Authentication, Products & Suppliers (New)
- **Migration `002_auth_sessions_and_supplier_status.sql`:** Added `sessions`, `suppliers.is_active`, `idx_suppliers_store_active_name`, `idx_products_store_active_category`, and unique expression index `idx_users_email_lower`.
- **Auth & Security (`server/src/`):**
  - `POST /api/auth/register` (atomic store + owner + session creation; rejects privileged `role`/`storeId`/`isDemo` fields; case-insensitive duplicate blocking).
  - `POST /api/auth/login` (async `scrypt` + `timingSafeEqual`, compatible with Phase 2 demo user; generic `401 INVALID_CREDENTIALS` errors; dummy `scrypt` timing equalization on missing users).
  - `POST /api/auth/logout` (DB session revocation + cookie clear).
  - `GET /api/auth/me` (returns sanitized user & store; never exposes `password_hash` or `token_hash`).
  - `requireAuth`, `requireRole('owner', 'manager')`, exact Origin CSRF guard (enforces Origin/Referer on state-changing requests, required for `SameSite=None` + cookies), and bounded self-cleaning in-memory rate limiters.
- **Products API (`/api/products`):** Store-scoped list/search/category/perishable/status filters, allowlisted sorting, pagination, create, retrieve, update, archive, restore. Validates SKU, barcode, unit, integer paise, `sellingPricePaise <= mrpPaise`, reorder level, and verifies `defaultSupplierId` belongs to the authenticated store and is active.
- **Suppliers API (`/api/suppliers`):** Store-scoped list/search/status filters, pagination, create, retrieve, update, archive, restore (preserving purchases/batches and exposing `linkedActiveProductsCount` / `linkedProductsCount`).
- **Frontend Integration (`client/src/`):**
  - Upgraded `apiClient.js` (`credentials: 'include'`, `ApiError`, modular helpers) and added `currency.js` (INR display / paise conversion).
  - Added `AuthContext.jsx`, `ProtectedRoute`, and `GuestOnlyRoute`.
  - Connected `LoginPage.jsx` and `RegisterPage.jsx` (preview banners removed).
  - Updated `AppLayout.jsx` (live store name/code/demo tag, user info, real Sign out) and `DashboardPage.jsx` (live store card; analytics/expiry/stockout sections remain honest empty states).
  - Built `ProductsPage.jsx` + `ProductFormModal.jsx` and `SuppliersPage.jsx` + `SupplierFormModal.jsx`.

## 3. Not Implemented Yet (Pending Later Phases)

- Batch inventory management UI & purchase receiving transactions
- Billing (POS) & atomic FEFO batch deduction
- Expiry calculations, demand forecasting, Missed Demand Detector, alerts generation
- Barcode scanning & Recharts analytics
- Gemini AI assistant
- Live production Render + Turso deployment

## 4. Latest Verified Test Results (Phase 3)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` (1st run) | **PASS** | `Applied: 1 | Skipped: 1` (`002_auth_sessions_and_supplier_status`) |
| `npm.cmd --prefix server run db:migrate` (2nd run) | **PASS** | `Applied: 0 | Skipped: 2` (idempotent) |
| `npm.cmd --prefix server run test` | **PASS** | **`29/29`** passed across 4 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`), `0` failed, `5704ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1661 modules`, `dist/assets/index-CPW4Efiy.css` (`30.78 kB`), `dist/assets/index-Cx7E2XcJ.js` (`354.29 kB`), `9.07s` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauthenticated `GET /api/auth/me` | **PASS** | HTTP `401`, `{"error":{"code":"UNAUTHORIZED","message":"Authentication required."}}` |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| In-memory rate limiter is single-instance only | Low for v1 Render web service | Swap to Redis/shared store before multi-instance scaling |
| Cross-site `.onrender.com` cookies require `COOKIE_SAME_SITE=none` | Deployment config detail | Documented in `docs/DEPLOYMENT_GUIDE.md`; use custom domain or `SameSite=None; Secure` |
| Interactive browser click-through not executed in this CLI session | Low | Manually verify Login, Register, Products, Suppliers, and logout in browser (`npm.cmd run dev:server` + `npm.cmd run dev:client`) |
| `client/src/pages/HomePage.jsx` is unused Phase 0 file | Cosmetic | Safe to delete in a future cleanup |
| Windows PowerShell blocks `npm.ps1` / temp SQLite `rmSync` EPERM | Low | Use `npm.cmd`; `try/catch` cleanup already handles temp test files |
| `recharts@2.15.4` deprecation warning | Low | Upgrade to Recharts v3 before analytics charts |

## 6. Next Phase

**Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger:**
Build purchase receiving workflows creating `batches` with expiry dates and matching `stock_movements` audit rows inside atomic transactions, plus inventory views showing batch-level breakdowns per product.
