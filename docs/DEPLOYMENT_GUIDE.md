# KiranaIQ — Deployment & Staging Guide

> Production & staging deployment runbook for **KiranaIQ** using **Turso (libSQL)**, **Render** (`render.yaml` Blueprint), and **GitHub**. Updated in **Phase 9 (Deployment Preparation)**.

---

## 1. Prerequisites

- GitHub repository pushed cleanly (`origin main`).
- [Turso](https://turso.tech/) account & CLI (`turso` installed locally or dashboard access).
- [Render](https://render.com/) account connected to GitHub.
- Optional: Google AI Studio API key (`GEMINI_API_KEY`) — if omitted, `/api/ai/ask` safely serves deterministic summaries from verified store metrics.

---

## 2. Step-by-Step Staging Deployment (Turso + Render)

### Step 1 — Create Staging Turso Database
```bash
turso auth login
turso db create kiranaiq-staging
turso db show kiranaiq-staging --url
turso db tokens create kiranaiq-staging
```
Save both values securely (never commit them):
- `TURSO_DATABASE_URL` (e.g., `libsql://kiranaiq-staging-<org>.turso.io`)
- `TURSO_AUTH_TOKEN`

### Step 2 — Run Versioned Migrations Against Staging Turso
Run once from your machine against the staging Turso database (do **not** rely on automatic migration during container boot):
```powershell
# Windows PowerShell
$env:NODE_ENV="production"
$env:TURSO_DATABASE_URL="libsql://kiranaiq-staging-<org>.turso.io"
$env:TURSO_AUTH_TOKEN="<your-staging-token>"
npm.cmd --prefix server run db:migrate
npm.cmd --prefix server run deploy:check
```
Expected: `Applied: 3 | Skipped: 0` on first run (`001_initial_schema`, `002_auth_sessions_and_supplier_status`, `003_inventory_purchase_indexes`), then `Migrations applied: 3/3` and `DB Health: connected`.

> **Optional demo seed (staging/demo DB ONLY):** `DEMO_ADMIN_PASSWORD` is required to seed `STORE-001`. Note that seeding ~5,700 sequential rows over a remote Turso HTTP link can be slow; prefer creating a fresh store via `/register` for clean QA, or seed only on a dedicated demo DB. **Never** run `db:seed` against a live customer store database.

### Step 3 — Deploy Blueprint on Render (`render.yaml`)
1. Render Dashboard → **New → Blueprint** → select `revanthtech/kirana-iq` (`main` branch).
2. Render creates two services defined in [render.yaml](../render.yaml):
   - **`kiranaiq-api`** (Node Web Service, `rootDir: server`, `buildCommand: npm install --omit=dev`, `startCommand: npm start`, `healthCheckPath: /api/health`)
   - **`kiranaiq-web`** (Static Site, `rootDir: client`, `buildCommand: npm install --include=dev && npm run build`, `staticPublishPath: dist`, SPA rewrite `/* → /index.html`, cache headers for `/index.html` and `/assets/*`)
3. Fill the `sync: false` secrets:
   - On **`kiranaiq-api`**:
     - `TURSO_DATABASE_URL` = your Turso URL
     - `TURSO_AUTH_TOKEN` = your Turso token
     - `CLIENT_ORIGIN` = exact frontend URL (e.g., `https://kiranaiq-web.onrender.com`, no trailing slash; comma-separated allowed)
     - `GEMINI_API_KEY` = optional Gemini API key
   - On **`kiranaiq-web`** (baked at build time!):
     - `VITE_API_BASE_URL` = `https://<your-kiranaiq-api>.onrender.com/api`
4. **Two-step URL wiring:** After `kiranaiq-api` deploys first, verify `VITE_API_BASE_URL` on `kiranaiq-web` matches the exact Render API URL, verify `CLIENT_ORIGIN` on `kiranaiq-api` matches the exact Render Static Site URL, and trigger a manual rebuild of `kiranaiq-web` so Vite bakes the final `VITE_API_BASE_URL`.

> **Render free-tier note:** Free Node services sleep after inactivity; cold starts take ~30–60s on first request.

### Step 4 — Verify Staging Smoke Checklist
- [ ] `GET https://<api>/api/health` → HTTP `200`, `databaseStatus: "connected"`, `databaseMode: "remote"`, header `X-Content-Type-Options: nosniff`, no `X-Powered-By`, no URLs/tokens leaked.
- [ ] `GET https://<api>/api/auth/me` (unauthenticated) → HTTP `401`.
- [ ] Open `https://<web>/register`, register a staging owner account, refresh the page → session persists (`__Host-kiranaiq_session`, `HttpOnly`, `Secure`, `SameSite=None`).
- [ ] Check cookie-authenticated `POST` works (`Origin` matches `CLIENT_ORIGIN`) and mismatched origin returns `403 ORIGIN_NOT_ALLOWED`.
- [ ] Create a supplier, product, receive a purchase batch, complete a POS sale (FEFO deduction), log a stockout, check **Smart Reorder** (`/purchases?tab=reorder`), **Expiry Intelligence**, **Apply / Record Discount**, **Sales Analytics**, and **AI Assistant** (`/ai-assistant`).
- [ ] Test camera barcode scanner on HTTPS (`https://<web>/billing`) on laptop/mobile Chrome.
- [ ] Check direct deep-link refresh (e.g. F5 on `/sales-analytics` and `/purchases?tab=reorder`) serves the app cleanly via SPA rewrite.

---

## 3. Environment Variables Reference

| Variable | Service | Required in Prod | Default / Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | API | Yes | `production` |
| `PORT` | API | Auto (Render) | `5000` locally |
| `CLIENT_ORIGIN` | API | **Yes** | Exact allowed origin(s), comma-separated; `*` is ignored with warning |
| `COOKIE_SAME_SITE` | API | Yes | `none` for separate `.onrender.com` subdomains; `lax` for same apex domain |
| `COOKIE_SECURE` | API | Yes | `true` (automatically enforced when `NODE_ENV=production` or `SameSite=None`) |
| `TRUST_PROXY` | API | Yes | `true` on Render for accurate IP rate limiting |
| `SESSION_TTL_HOURS` | API | No | `24` |
| `REMEMBER_SESSION_TTL_DAYS` | API | No | `14` |
| `TURSO_DATABASE_URL` | API | **Yes** | `libsql://...` or `https://...` (never `file:` in prod) |
| `TURSO_AUTH_TOKEN` | API | **Yes** (remote) | Keep secret, backend only |
| `GEMINI_API_KEY` | API | No | Backend only; deterministic fallback when unset |
| `GEMINI_MODEL` | API | No | `gemini-3.8-flash` |
| `GEMINI_TIMEOUT_MS` | API | No | `30000` |
| `VITE_API_BASE_URL` | Web | **Yes** | Public URL ending in `/api`, baked at Vite build time |

---

## 4. Security & Operational Safeguards

- `server/src/server.js` binds to `0.0.0.0`, prints non-secret startup warnings via `getProductionConfigWarnings()`, and handles `SIGTERM`/`SIGINT` graceful shutdown (`server.close()` + `closeDbClient()`).
- `server/src/db/migrate.js` and `seed.js` close libSQL clients in `finally` so CLI runs never hang on remote WebSockets.
- Security response headers enforced on every API response (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`, `CORP`, production `HSTS`; `X-Powered-By` disabled).
- Single-instance limitation: in-memory rate limiters (auth & AI) are per-process; replace with Redis if horizontally scaling beyond 1 instance.
- Rollback: redeploy a previous commit in Render Dashboard; migrations `001`–`003` are additive and safe to leave in place.

---

## 5. Local Development (No Turso Account Required)

When `NODE_ENV` is not `production` and `TURSO_DATABASE_URL` is blank, `server/src/config/env.js` defaults to `file:<repo>/server/data/kiranaiq-dev.db` (gitignored). Run:
```powershell
npm.cmd --prefix server run db:migrate
npm.cmd --prefix server run deploy:check
npm.cmd --prefix server run dev
npm.cmd --prefix client run dev
```
