# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.3.0`
**Current phase:** Phase 2 — Database Foundation, Schema and Demo Data (**Complete**)
**Next phase:** Phase 3 — Authentication & Core Master Data APIs/UI (`products`, `suppliers`) (**Not started**)

## 1. Executive Summary

KiranaIQ now has a complete, tested Turso/libSQL-compatible database foundation: automatic local libSQL dev database (`server/data/kiranaiq-dev.db`, gitignored) with production Turso env compatibility, versioned SQL migration runner (`schema_migrations`), all 13 documented domain tables with integrity constraints and indexes, deterministic idempotent demo seeding (1 store, 1 admin user, 15 suppliers, 150 products, 300 batches, 90 days of sales, 2,641 stock movements), a DB-aware `/api/health` endpoint, and 12/12 passing isolated database tests.

## 2. Implemented Features

### Phase 0 & Phase 1 (Preserved)
- Monorepo configs, docs, and permanent root project memory system.
- Commercial light-theme SaaS frontend (`client/`) with Login/Registration UI preview, 11-item responsive sidebar, honest Dashboard empty states, and placeholder pages.

### Phase 2 — Database Foundation, Schema & Demo Data (New)
- **Database config (`server/src/config/env.js`, `db.js`):** Centralized async `@libsql/client` factory, `PRAGMA foreign_keys = ON`, local file fallback for non-production, strict `TURSO_DATABASE_URL` requirement in production, and safe `checkDatabaseHealth()` probe.
- **Versioned migrations (`server/src/db/migrate.js`, `migrations/001_initial_schema.sql`):** Creates `schema_migrations` + all 13 tables (`stores`, `users`, `suppliers`, `products`, `batches`, `purchases`, `purchase_items`, `sales`, `sale_items`, `stock_movements`, `stockout_events`, `alerts`, `alert_actions`), `is_demo` flag, partial unique barcode index, and query indexes.
- **Deterministic demo data (`server/src/db/seedData.js`, `seed.js`):** Fixed-PRNG, repeatable seed with duplicate-prevention guard (`STORE-001`), covering 7 categories and 8 demand/expiry/stock scenarios with exact `stock_movements` ledger reconciliation.
- **DB-aware health endpoint (`server/src/controllers/healthController.js`):** Reports `databaseConfigured`, `databaseStatus` (`connected` / `disconnected` / `unconfigured`), and `databaseMode` (`local` / `remote` / `test`) with zero credential/URL leakage. Returns HTTP `503` (`degraded`) if a configured DB fails `SELECT 1`.
- **Automated tests (`server/test/database.test.js`):** 12 isolated tests using `node --test` against a temporary libSQL database.
- **Deployment documentation (`docs/DEPLOYMENT_GUIDE.md`):** Local vs. Turso Cloud + Render setup instructions.

## 3. Not Implemented Yet (Pending Later Phases)

- Product/supplier management CRUD APIs and UI
- Real backend authentication (login/register endpoints, session/JWT middleware)
- Barcode scanning & checkout UI
- Inventory dashboard integration & billing workflows
- Expiry calculations, demand forecasting, Missed Demand Detector
- Gemini AI assistant
- Live production Render + Turso deployment

## 4. Latest Verified Test Results (Phase 2)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run test` | **PASS** | `12/12` passed (`0` failed, `1202.7ms` suite duration) |
| `npm.cmd --prefix server run db:migrate` | **PASS** | Applied `001_initial_schema` on local libSQL DB |
| `npm.cmd --prefix server run db:seed` (1st run) | **PASS** | `1` store, `1` user, `15` suppliers, `150` products, `300` batches, `15` purchases, `300` purchase_items, `432` sales, `2341` sale_items, `2641` stock_movements, `8` stockout_events, `5` alerts, `1` alert_action |
| `npm.cmd --prefix server run db:seed` (2nd run) | **PASS** | `Skipped (already seeded): true`, identical counts (idempotent) |
| Live `GET /api/health` (Node `fetch` on `127.0.0.1`) | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1655 modules`, `dist/assets/index-BtsU66ON.js` (`316.05 kB`), `8.23s` |

## 5. Known / Unresolved Issues

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| Windows PowerShell may briefly retain temp SQLite file handle on `rmSync` | Low (caught safely in test cleanup) | Keep `try/catch` cleanup in `database.test.js` |
| Windows PowerShell blocks `npm.ps1` (`PSSecurityException`) | Low | Use `npm.cmd` on Windows PowerShell |
| `recharts@2.15.4` deprecation warning | Low (no charts built yet) | Upgrade to Recharts v3 before Phase 5 analytics |
| `node-domexception@1.0.0` transitive deprecation notice | None / cosmetic | Monitor upstream dependency |
| Demo admin password uses non-secret local fallback when `DEMO_ADMIN_PASSWORD` is unset | Acceptable for local demo | Always set `DEMO_ADMIN_PASSWORD` for shared/staging demo DBs; never seed production customer stores |

## 6. Exact Next Task for Phase 3

Build real backend authentication (`POST /api/auth/login`, `POST /api/auth/register`, session/JWT middleware) and repository/service/controller/route CRUD + UI wiring for **`products`** and **`suppliers`**, backed by the Phase 2 libSQL schema.
