# Changelog

All notable changes to **KiranaIQ** will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [Unreleased]

### Planned
- Phase 1: Turso/libSQL migrations, single-store seed, auth basics, and product/supplier CRUD.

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
