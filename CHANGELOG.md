# Changelog

All notable changes to **KiranaIQ** will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [Unreleased]

### Planned
- Phase 2: Turso/libSQL migrations, single-store seed, real backend auth, and product/supplier CRUD.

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
