# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.9.3`
**Current phase:** Phase 9 — Deployment Preparation (**Complete**)
**Next phase:** Execute staging deploy on Render + Turso (manual cloud credentials required)

## 1. Executive Summary

All planned Phases 0–8 are complete. KiranaIQ now includes a strictly **read-only Gemini AI Business Assistant** grounded in Phase 6.1/7 verified store summaries (with graceful deterministic fallback when `GEMINI_API_KEY` is absent, timed out, or rate-limited), **route-level code splitting** cutting the initial JS bundle by **71.3%** (`1,037.65 kB` → `297.84 kB`, zero Vite chunk warnings), hardened HTTP security headers & dependency audit (`0` vulnerabilities), and a Render Blueprint (`render.yaml`) ready for Turso-backed deployment. All **`70/70`** automated backend tests pass.

## 2. Implemented Features

### Phases 0–7 (Preserved & Hardened)
- Monorepo scaffold, libSQL migrations `001`–`003`, deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter).
- Store-scoped `products`, `suppliers`, `purchases`, `inventory`, read-only `stock_movements` ledger, **POS Billing** (`/api/sales`, `/billing`) with USB + camera barcode scanning (`BarcodeDetector` + lazy `@zxing/browser`), FEFO batch splitting, and printable receipts.
- **Stockouts, Intelligence & Alerts** (`/api/stockouts`, `/api/intelligence`, `/api/alerts`): cumulative FEFO expiry forecasting, Capital-at-Risk & MRP-capped cost-floor discounts, hardened reorder logic, observed-history tracking, role-guarded actions, lifecycle auto-resolution/suppression, and searchable stockout logging.
- **Business Analytics & Trends** (`/api/analytics`, `/sales-analytics`, live Dashboard): Recharts v3 charts, batch-level COGS, Hamilton proportional discount allocation, drill-downs, inventory/supplier/stockout analytics.

### Phase 8 — AI Assistant, Performance, Security & Deployment Readiness (New)
- **Read-Only AI Business Assistant (`/api/ai`, `/ai-assistant`):**
  - `GET /api/ai/status` & rate-limited `POST /api/ai/ask` (keyed by `userId`, `20` req / `5m`).
  - Reuses Phase 6.1 & Phase 7 services verbatim; sends `GEMINI_API_KEY` only in `x-goog-api-key` header (never in URL); strips all PII/secrets/phones/emails.
  - Treats user text & catalog labels as untrusted data; ignores spoofed `storeId`/`role`; clamps output to `4,000` chars; gracefully falls back to accurate deterministic summaries on missing key, timeout, `429` quota, or `5xx`.
- **Frontend Performance:** Route-level `React.lazy()` + `<Suspense>` across all pages plus lazy-loaded `SalesTrendChart` on `DashboardPage`. Initial JS dropped **`1,037.65 kB` → `297.84 kB`** (`282.48 kB` → `94.03 kB` gzip) with **zero chunk-size warnings**.
- **Security Hardening:** Disabled `X-Powered-By`; added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `Cross-Origin-Resource-Policy: same-site`, and production `Strict-Transport-Security`. Confirmed `0` prod vulnerabilities in `server/` and `client/`.
- **Deployment Readiness:** Added `render.yaml` Blueprint (`kiranaiq-api` + `kiranaiq-web`), updated `.env.example` and `docs/DEPLOYMENT_GUIDE.md` with Turso, Render, cookie/CORS, and Gemini env configuration.

### Phase 9 — Deployment Preparation (`0.9.3`)
- Audited Render (`render.yaml`), Turso (`@libsql/client`), CORS/CSRF origin normalization, migrations (`001`–`003`), env vars, and server lifecycle.
- Fixed real blockers: unified URL-based origin normalization across `env.js` & `app.js`, added `getProductionConfigWarnings()`, bound server to `0.0.0.0` with graceful `SIGTERM`/`SIGINT` shutdown (`closeDbClient()`), closed libSQL clients in `migrate.js`/`seed.js` `finally` blocks, added read-only `deploy:check` preflight script (`server/src/db/preflight.js`), and hardened `render.yaml` (`--omit=dev` for API, `--include=dev` for static build, cache headers for `index.html` vs `/assets/*`, session TTL env vars).
- Rewrote `docs/DEPLOYMENT_GUIDE.md` into a step-by-step staging runbook.

### Post-Phase-8 Local QA Fix — Smart Reorder UI Visibility (`0.9.1`)
- **Root cause:** `GET /api/intelligence/overview` already computed and returned `topReorderSuggestions` and `skippedReorderReviews` accurately (verified live on Amul Taaza Milk 500ml: `45` sellable − `35` expiring unsold = `10` usable, `2` confirmed missed, `62` recommended order qty, `₹1,550.00` est. cost), but no frontend page rendered them.
- **Fix:** Added `SmartReorderTab.jsx` under **`/purchases?tab=reorder`** (reusing existing `fetchIntelligenceOverview` with zero duplicate math), optional prefill on `PurchaseFormModal` when clicking **Receive**, and direct discovery links from `AlertsPage` and `DashboardPage`.

## 3. Latest Verified Test Results (Phase 8.1)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` | **PASS** | `Applied: 0 \| Skipped: 3` (no new migration needed) |
| `npm.cmd --prefix server run test` | **PASS** | **`76/76`** passed across 10 suites (`ai: 10`, incl. `thinkingLevel: LOW`, `30000ms` default timeout, `15`-query `buildStoreAiContext()` cap, `MAX_TOKENS` & timeout diagnostics), `0` failed, `13370.8799ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `2530 modules`, initial `index-DHnmIgXa.js` **`298.71 kB`** (`94.38 kB` gzip), `AlertsPage-B0uEK820.js` (`40.01 kB`), **0 chunk warnings**, `25.22s` |
| `npm.cmd --prefix server audit --omit=dev` | **PASS** | `found 0 vulnerabilities` |
| `npm.cmd --prefix client audit --omit=dev` | **PASS** | `found 0 vulnerabilities` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `nosniff`, no `x-powered-by`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/ai/status` & `/api/ai/ask` | **PASS** | HTTP `401`, `401` |
| Interactive browser / webcam / printer QA | **NOT RUN** | Chrome remote debugging (`DevToolsActivePort`), webcam, and physical printer unavailable in CLI environment |

## 4. Known Issues & Manual Deployment Requirements

| Item | Impact | Next Step |
| --- | --- | --- |
| Live production Render & Turso credentials (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CLIENT_ORIGIN`, `VITE_API_BASE_URL`, optional `GEMINI_API_KEY`) not provisioned yet | Required for live deploy | Set secrets in Render dashboard, run `db:migrate` against Turso |
| Interactive Chrome QA (charts, camera barcode scanner, print receipt, mobile viewports) unverified in CLI | Medium | Run manual walkthrough on laptop webcam & Android Chrome after deploy |
| Single-instance in-memory rate limiter (auth & AI) | Low (single Render instance) | Replace with Redis if scaling horizontally |
| `Purchase` & `Opening Stock` modal dropdowns fetch `limit: 100` active products; unused `HomePage.jsx` | Low | Future UX polish |
| No formal penetration test or external security certification claimed | Informational | Internal hardening review completed only |

## 5. Next Steps

Complete manual browser/webcam/printer smoke testing, provision Turso database + Render services using `render.yaml`, set production secrets, and run `npm --prefix server run db:migrate`.
