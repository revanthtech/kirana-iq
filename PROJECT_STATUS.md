# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.7.0`
**Current phase:** Phase 6 — Stockouts, Alerts & Intelligence Engine (**Complete**)
**Next phase:** Phase 7 — Dashboards, Trends & Barcode Scanning (**Not started**)

## 1. Executive Summary

KiranaIQ now connects expiry risk, sales velocity, stock availability, missed demand (`stockout_events`), and reorder recommendations into a deterministic, explainable intelligence engine — enhanced with our Phase 6 signature feature: **Capital-at-Risk Action Quantification & Cost-Floor Discount Guidance** (zero new schema migrations). All **`51/51`** isolated backend tests and the Vite production build pass.

## 2. Implemented Features

### Phases 0–5 (Preserved)
- Monorepo scaffold, docs, permanent memory system, light-theme retail SaaS UI.
- Turso/libSQL foundation, migrations `001`–`003`, deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter).
- Store-scoped `products`, `suppliers`, `purchases` (atomic multi-item receiving), `inventory` (sellable vs. expired separation, opening stock, concurrent-safe adjustments/write-offs), read-only `stock_movements` ledger, and **POS Billing** (`/api/sales`, `/billing`) with keyboard-wedge USB barcode scanner, FEFO batch splitting, oversell protection, and printable receipts.

### Phase 6 — Stockouts, Alerts & Intelligence Engine (New)
- **Signature Feature (Hypothesis):** *Capital-at-Risk Action Quantification & Cost-Floor Discount Guidance* — calculates projected unsold rupee loss (`projectedUnsoldQty * unitCostPaise`), expired loss exposure, cash trapped in overstock, and maximum loss-free discount % against batch purchase cost floor.
- **Stockouts API (`/api/stockouts`):** Log and list `customer_request`, `shelf_empty`, and `partial_fulfillment` missed-demand events strictly separate from `sales`/`sale_items`.
- **Intelligence API (`/api/intelligence`):** `GET /overview` & `GET /expiry` (batches ranked by `capitalAtRiskPaise DESC`).
- **Alerts & Actions API (`/api/alerts`):** `GET /`, `GET /:id`, idempotent `POST /refresh` (`owner`/`manager`), and transactional `POST /:id/actions` (`acknowledged`, `marked_discount`, `created_purchase_order`, `wrote_off_expired`, `dismissed`).
- **Frontend (`client/src/`):** `AlertsPage` (`Action Alerts` + `Missed Demand` tabs), `LogStockoutModal`, and `ExpiryIntelligencePage`.

## 3. Not Implemented Yet (Pending Later Phases)

- Executive Recharts analytics dashboards & camera barcode scanning (`Phase 7`)
- Gemini AI natural-language explanations grounded in `metrics_snapshot_json` & production Render + Turso deployment (`Phase 8`)

## 4. Latest Verified Test Results (Phase 6)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` | **PASS** | `Applied: 0 \| Skipped: 3` (no new migration needed) |
| `npm.cmd --prefix server run test` | **PASS** | **`51/51`** passed across 8 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`, `purchases: 6`, `inventory: 6`, `sales: 6`, `intelligence: 4`), `0` failed, `12674.9ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1674 modules`, `dist/assets/index-BqwLQr0p.css` (`35.54 kB`), `dist/assets/index-BPnbewGg.js` (`464.76 kB`), `12.45s` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/alerts`, `/api/stockouts`, `/api/intelligence/expiry` | **PASS** | HTTP `401` on all three |
| Interactive browser verification | **NOT RUN** | Not claimed as completed in CLI session |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| Capital-at-Risk is a **promising hypothesis** (not yet validated with paying store owners); constant velocity ignores festival/seasonal spikes | Medium | Validate discount-floor usability with real shopkeeper feedback |
| Cost-floor discount excludes indirect overhead/spoilage handling | Low | Clearly disclosed in UI copy |
| Alerts & Stockout modal product selector loads up to `limit: 100` active products | Medium for >100 SKUs | Upgrade modal selects to async searchable picker in a UX polish pass |
| Single-instance in-memory rate limiter; `recharts@2.15.4` deprecation warning (before Phase 7 charts); unused `HomePage.jsx` | Low | Documented previously |

## 6. Next Phase

**Phase 7 — Dashboards, Trends & Barcode Scanning:**
Upgrade Recharts to v3, connect the main Dashboard with real store summaries and trend charts, and add browser camera-based barcode scanning.
