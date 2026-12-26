# KiranaIQ — AI-Powered Supermarket Inventory Intelligence Platform

> Smart inventory, expiry risk, sales velocity, missed-demand tracking, and explainable purchasing recommendations for small supermarkets and kirana stores in India.

## Status

**Current Phase:** Phase 8 — AI Business Assistant, Performance, Security & Deployment Readiness (**Complete**)

Implemented so far:
- Monorepo scaffold (`client/`, `server/`, `docs/`), `render.yaml` Blueprint, and permanent project memory files.
- Turso/libSQL database foundation with versioned migrations (`001`, `002`, `003`), deterministic demo seed (`npm run db:seed`), and DB-aware `GET /api/health`.
- Real cookie-based authentication (`/api/auth/register`, `/login`, `/logout`, `/me`) with async `scrypt`, SHA-256-hashed revocable sessions, exact Origin CSRF guard, bounded rate limiting, HTTP security headers, and role/store isolation.
- Store-scoped `products` and `suppliers` CRUD, search, filters, pagination, and archive/restore APIs + React UI.
- Atomic multi-item purchase receiving (`/api/purchases`), batch-level inventory summaries separating sellable vs. expired stock, opening stock, concurrent-safe adjustments/write-offs, and read-only `stock_movements` audit ledger (`/api/inventory`).
- Working POS checkout & sales history (`/api/sales`, `/billing`) with **both USB keyboard-wedge and browser camera barcode scanning** (`BarcodeDetector` + lazy `@zxing/browser`), strict FEFO batch deduction, oversell protection, cash/UPI/card payment, and printable customer receipts.
- Missed-demand logging (`/api/stockouts`), hardened Phase 6.1 deterministic intelligence engine (`/api/intelligence`) with cumulative FEFO expiry forecasting, **Capital-at-Risk & cost-floor discount guidance**, and persistent role-guarded alerts/actions (`/api/alerts`, `/alerts`, `/expiry-intelligence`).
- Full **Business Analytics & Trends** (`/api/analytics`, `/sales-analytics`, live Dashboard) powered by Recharts v3 with exact batch-level COGS, Hamilton proportional bill-discount allocation, product drill-downs, inventory/supplier/stockout analytics, and store-timezone date filtering.
- Read-only **Gemini AI Business Assistant** (`/api/ai`, `/ai-assistant`) grounded in verified store summaries with deterministic fallback, prompt-injection hardening, and rate limiting.
- Route-level `React.lazy()` code splitting cutting initial JS bundle by **71.3%** (`1,037.65 kB` → `297.84 kB`).

Live public Render + Turso deployment requires provisioning your own cloud credentials (see `docs/DEPLOYMENT_GUIDE.md` and `render.yaml`).

## Technology Stack

- **Frontend:** React, JavaScript, Vite, Tailwind CSS, React Router, Lucide React, Recharts
- **Backend:** Node.js, Express (ES Modules)
- **Database:** Turso / libSQL (`@libsql/client`)
- **AI (Planned):** Gemini API
- **Barcode (Planned):** Browser camera-based barcode scanning
- **Deployment (Planned):** GitHub + Render

## Repository Structure

```text
kiranaiq/
├── client/                  # React + Vite + Tailwind CSS frontend
├── server/                  # Modular Node.js + Express backend
├── docs/                    # Architecture, database, roadmap, and planning docs
├── .env.example             # Environment variable template (no real secrets)
├── .gitignore               # Git ignore rules
├── package.json             # Root convenience scripts
└── README.md
```

## Quick Start

### 1. Environment Setup

Copy `.env.example` into `server/.env` and `client/.env` (or configure environment variables directly):

- `server/.env`: `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`
- `client/.env`: `VITE_API_BASE_URL`

> Never commit `.env` files or API keys.

### 2. Install Dependencies

From the repository root:

```bash
npm run install:all
```

> **Windows PowerShell note:** If `npm` is blocked by PowerShell execution policy (`npm.ps1 cannot be loaded`), use `npm.cmd` instead (e.g., `npm.cmd run install:all`).

### 3. Run in Development

Start the backend server (default `http://localhost:5000`):

```bash
npm run dev:server
```

Start the frontend dev server (default `http://localhost:5173`):

```bash
npm run dev:client
```

### 4. Health Check

```bash
curl http://localhost:5000/api/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "kirana-iq-api",
  "environment": "development",
  "timestamp": "...",
  "uptimeSeconds": 12
}
```

### 5. Production Build (Frontend)

```bash
npm run build:client
npm run preview:client
```

## Documentation

- [Project Plan](docs/PROJECT_PLAN.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [Feature Roadmap](docs/FEATURE_ROADMAP.md)
- [Testing Strategy](docs/TESTING_STRATEGY.md)
- [Demo Data Plan](docs/DEMO_DATA_PLAN.md)
