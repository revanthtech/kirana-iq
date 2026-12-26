# KiranaIQ — Deployment Guide

> Production deployment guide for **KiranaIQ** using **Turso (libSQL)**, **Render** (`render.yaml` Blueprint included), and **GitHub**. Updated for Phase 8 deployment readiness.

## 1. Database Setup (Turso / libSQL)

### Local Development (No Turso Account Needed)
When `NODE_ENV` is not `production` and `TURSO_DATABASE_URL` is unset, `server/src/config/env.js` automatically defaults to:

```text
file:<repo>/server/data/kiranaiq-dev.db
```

This directory is excluded by `.gitignore`.

### Production (Turso Cloud)
1. Create a Turso database in your preferred region.
2. Generate a database auth token.
3. Configure these environment variables on your backend host (never commit them):
   - `NODE_ENV=production`
   - `TURSO_DATABASE_URL=libsql://<your-db-name>.turso.io`
   - `TURSO_AUTH_TOKEN=<your-turso-token>`
   - `CLIENT_ORIGIN=https://<your-frontend-domain>` (comma-separated list supported for exact origin allowlisting)
   - `COOKIE_SAME_SITE=none` *(required if frontend and backend live on separate `.onrender.com` subdomains, which are cross-site; automatically enforces `Secure` and `__Host-` cookie prefix. Use `lax` when sharing a custom apex domain.)*
   - `SESSION_TTL_HOURS=24` *(optional)*
   - `REMEMBER_SESSION_TTL_DAYS=14` *(optional)*
   - `GEMINI_API_KEY=<optional-gemini-api-key>` *(optional — when unset, `/api/ai/ask` falls back to accurate deterministic summaries)*
   - `GEMINI_MODEL=gemini-2.5-flash` *(optional)*
   - `GEMINI_TIMEOUT_MS=15000` *(optional)*
   - `PORT=5000` (or let Render assign `PORT`)
   - Note: Production runs `app.set('trust proxy', 1)` so rate limiting reads client IP accurately behind Render's proxy. In-memory rate limiting is single-instance only.
4. Run migrations against the production database:
   ```bash
   npm --prefix server run db:migrate
   ```
5. Optionally run demo seeding **only** on a dedicated demo/staging database:
   ```bash
   DEMO_ADMIN_PASSWORD=<strong-password> npm --prefix server run db:seed
   ```
   > Never seed demo data into a live customer store database.

## 2. Backend Service (Render Web Service)

- **Root directory:** `server`
- **Build command:** `npm install`
- **Start command:** `npm start`
- **Health check path:** `/api/health`
- Expected healthy response: HTTP `200` with `databaseStatus: "connected"`.
- Unreachable database response: HTTP `503` with `status: "degraded"` and `databaseStatus: "disconnected"` (no credentials or URLs leaked).

## 3. Frontend Site (Render Static Site)

- **Root directory:** `client`
- **Build command:** `npm install && npm run build`
- **Publish directory:** `dist`
- **Environment variable:**
  - `VITE_API_BASE_URL=https://<your-backend-service>.onrender.com/api`
- Add a rewrite rule `/* → /index.html` for React Router SPA routes.

## 4. Security Checklist

- [ ] `.env` files are never committed to Git.
- [ ] `TURSO_AUTH_TOKEN` and `GEMINI_API_KEY` are set only on the backend service.
- [ ] `CLIENT_ORIGIN` matches the exact production frontend URL.
- [ ] Verify `/api/health` does not expose database URLs, tokens, or stack traces.
