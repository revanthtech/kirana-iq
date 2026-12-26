# KiranaIQ — System Architecture

## 1. High-Level Overview

KiranaIQ uses a decoupled client-server architecture inside a simple monorepo:

```text
┌─────────────────────────────┐        HTTP / JSON        ┌──────────────────────────────┐
│  React + Vite Frontend      │ ◄───────────────────────► │  Node.js + Express API       │
│  (client/)                  │                           │  (server/)                   │
│  • Tailwind CSS             │                           │  • Routes → Controllers      │
│  • React Router             │                           │  • Services (business logic) │
│  • Lucide React             │                           │  • Repositories (SQL/libSQL) │
│  • Recharts v3              │                           │  • Validation & error layer  │
│  • Camera Barcode (ZXing)   │                           └──────────────┬───────────────┘
└─────────────────────────────┘                                          │
                                                          ┌──────────────┴───────────────┐
                                                          │                              │
                                               ┌──────────▼──────────┐        ┌──────────▼──────────┐
                                               │  Turso / libSQL     │        │  Gemini REST API    │
                                               │  (@libsql/client)   │        │  (read-only, Phase 8)│
                                               └─────────────────────┘        └─────────────────────┘
```

## 2. Repository Layout

```text
kiranaiq/
├── client/                     # Frontend SPA
│   ├── src/
│   │   ├── components/         # Shared UI components (layout, badges, cards)
│   │   ├── pages/              # Route-level pages
│   │   ├── routes/             # React Router configuration
│   │   ├── services/           # API client helpers (fetch wrapper)
│   │   ├── hooks/              # Reusable React hooks (added as needed)
│   │   └── utils/              # Formatting/display helpers (no business math)
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/                     # Backend REST API
│   ├── src/
│   │   ├── config/             # Environment config & database client setup
│   │   ├── routes/             # Express route definitions
│   │   ├── controllers/        # HTTP request/response mapping
│   │   ├── services/           # Domain & business logic (future phases)
│   │   ├── repositories/       # Parameterized SQL access via @libsql/client
│   │   ├── validators/         # Request payload validation (future phases)
│   │   ├── middleware/         # Error handling, 404, auth (future), logging
│   │   ├── db/                 # Schema/migrations & seed scripts (future phases)
│   │   ├── app.js              # Express app factory (testable without listen)
│   │   └── server.js           # Entry point that loads env & starts HTTP server
│   └── package.json
├── docs/                       # Architecture & planning documentation
├── .env.example                # Shared environment variable template
├── .gitignore
├── package.json                # Root convenience scripts
└── README.md
```

## 3. Backend Layer Responsibilities

Strict downward dependency flow keeps the backend modular, testable, and maintainable:

1. **Routes (`routes/`)**: Map HTTP method + path to middleware and controller handlers. No SQL or business rules.
2. **Middleware (`middleware/`)**: Cross-cutting concerns — CORS, JSON parsing, request validation, centralized error handler, and 404 handler.
3. **Controllers (`controllers/`)**: Extract validated inputs, invoke service methods, and return consistent JSON responses with proper HTTP status codes.
4. **Services (`services/`)**: Own all business logic — FEFO batch selection, expiry risk scoring, sales velocity, stockout impact, reorder calculations, and AI prompt grounding. Orchestrate repositories and transactions.
5. **Repositories (`repositories/`)**: Own all `@libsql/client` SQL queries (async/await, parameterized statements). Convert raw database rows into clean objects. No Express `req`/`res` references.
6. **Config (`config/`)**: Centralize `process.env` parsing and defaults so modules never read env variables ad hoc.

## 4. API Design Conventions

- **Base path:** `/api`
- **Health endpoint:** `GET /api/health` → `{ status, service, environment, databaseConfigured, databaseStatus, databaseMode, timestamp, uptimeSeconds }` (returns HTTP `200` when connected or unconfigured, HTTP `503` with `status: "degraded"` when a configured database fails `SELECT 1`; never leaks URLs, tokens, or credentials)
- **Database connection:** Centralized in `server/src/config/db.js` (`createDbClient`, `getDbClient`, `enableForeignKeys`, `checkDatabaseHealth`). Defaults to a local libSQL file (`server/data/kiranaiq-dev.db`) in non-production when `TURSO_DATABASE_URL` is unset.
- **Migrations & seed:** Versioned SQL migrations live in `server/src/db/migrations/` (run via `server/src/db/migrate.js` with a `schema_migrations` table); deterministic demo seeding lives in `server/src/db/seedData.js` and `server/src/db/seed.js`.
- **Response consistency:** Return JSON payloads; errors follow:
  ```json
  {
    "error": {
      "code": "ERROR_CODE",
      "message": "Human-readable message"
    }
  }
  ```
- **Async errors:** Express 5 / async-safe wrappers pass rejected promises to the centralized error middleware.
- **Validation:** Validate inputs at the boundary before invoking services or executing SQL.

## 5. Single-Store Now, Multi-Store Ready Later

- **Initial version:** Operates against a single configured store (created during Phase 1 seeding).
- **Future expansion:** Store-scoped entities (`users`, `products`, `suppliers`, `batches`, `purchases`, `sales`, `stock_movements`, `stockout_events`, `alerts`) include a `store_id` foreign key referencing `stores(id)`.
- **No premature complexity:** No tenant-switching UI, subdomain routing, or organization billing logic is built in v1. Later, multi-store support simply binds `store_id` from the authenticated user's session instead of the default store config.

## 6. Security & Configuration

- All secrets (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`) live strictly in backend environment variables — never in `client/` or Git.
- Only `VITE_`-prefixed public values (like `VITE_API_BASE_URL`) are exposed to the React bundle.
- SQL queries must always use bound parameters via `@libsql/client` to prevent SQL injection.
- CORS restricts browser access using `CLIENT_ORIGIN` (comma-separated allowlist supported). In addition, `createOriginGuard()` enforces **exact Origin validation** on state-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`), and requires `Origin`/`Referer` whenever `COOKIE_SAME_SITE=None` and a session cookie is present.
- **Sessions & Cookies:** Opaque 256-bit tokens stored only as SHA-256 digests in `sessions`. Cookies are `HttpOnly`, `Path=/`, `SameSite=Lax` (configurable), and `Secure` in production (`__Host-kiranaiq_session`).
- **Rate Limiting:** Bounded, self-cleaning in-memory sliding-window limiter (`maxEntries = 5000`) on login and registration endpoints. **Limitation:** single-instance process memory only; horizontally scaled deployments should use a shared store (e.g., Redis).
- **Store Isolation:** Every authenticated query derives `store_id` strictly from `req.auth.storeId` (never request bodies/params). Product `defaultSupplierId` assignments, purchase supplier/product references, and inventory batch adjustments are all explicitly verified inside `req.auth.storeId`.
- **Inventory & POS Integrity:** All batch creation, purchase receiving, adjustments, and FEFO POS deductions occur atomically with matching `stock_movements` inserts inside `db.transaction('write')`. Concurrent batch adjustments and POS checkouts use optimistic compare-and-swap (`ABS(remaining_qty - expected) < 0.00001`) returning `409 STOCK_MODIFIED_CONCURRENTLY` on conflict. Expired batches (`status = 'expired'` or `expiry_date < today` in store timezone) are excluded from `sellableQty` and FEFO allocation. POS checkout reads authoritative prices from the DB and generates unique `BILL-YYYYMMDD-<6HEX>` numbers.

## 7. Deployment Topology (Planned — Render)

- **Backend:** Render Web Service pointing to `server/` (start command: `npm start`).
- **Frontend:** Render Static Site pointing to `client/` (build: `npm run build`, publish dir: `dist`).
- **Database:** Managed Turso cloud database accessed over `libsql://` with auth token stored in Render environment secrets.
