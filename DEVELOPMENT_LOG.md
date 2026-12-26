# KiranaIQ — Development Log

Chronological record of phases, decisions, verification runs, and milestone reviews.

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
