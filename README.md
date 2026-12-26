# KiranaIQ — AI-Powered Supermarket Inventory Intelligence Platform

> Smart inventory, expiry risk, sales velocity, missed-demand tracking, and explainable purchasing recommendations for small supermarkets and kirana stores in India.

## Status

**Current Phase:** Phase 1 — Application UI & User Experience (**Complete**)

Implemented so far:
- Monorepo scaffold (`client/`, `server/`, `docs/`) and permanent project memory files (`PROJECT_CONTEXT.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`, `TASK_TRACKER.md`, `AGENTS.md`, `CHANGELOG.md`).
- Modular Express 5 API with `GET /api/health` and JSON `404`/error handling.
- Commercial-style, responsive light-theme React SaaS interface featuring:
  - Login and Registration UI preview pages (validation & password visibility toggle; backend auth pending).
  - 11-item sidebar navigation (fixed on laptop, slide-over drawer on tablet/mobile).
  - Dashboard with honest empty states (no fabricated metrics) and live `/api/health` status check.
  - Clearly labelled placeholder pages for planned modules.

Database persistence, authentication, billing, inventory transactions, expiry calculations, barcode scanning, and Gemini AI integration are intentionally **not** implemented yet.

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
