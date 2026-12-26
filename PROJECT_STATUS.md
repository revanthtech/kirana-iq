# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.7.1`
**Current phase:** Phase 6.1 — Intelligence Engine Accuracy, Security & Reliability (**Complete**)
**Next phase:** Phase 7 — Dashboards, Trends & Barcode Scanning (**Not started**)

## 1. Executive Summary

All P1, P2, and P3 findings from the independent Phase 6 quality audit have been resolved with zero new schema migrations (`001`–`003` untouched). Expiry forecasting now consumes demand cumulatively in FEFO order, `shelf_empty` sightings never fabricate missed units, alert action permissions and terminal-state transitions are enforced, reorder math accounts for soon-to-expire stock/zero sales/expiry-risk pauses/latest batch cost, insufficient history is accurately tracked, archived remaining batches stay visible for write-off, alert refresh auto-resolves cleared conditions while suppressing dismissed duplicates, and `LogStockoutModal` uses a searchable paginated picker. All **`56/56`** isolated backend tests and the Vite production build pass.

## 2. Implemented Features

### Phases 0–6 (Preserved & Hardened)
- Monorepo scaffold, docs, permanent memory system, light-theme retail SaaS UI.
- Turso/libSQL foundation, migrations `001`–`003`, deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter).
- Store-scoped `products`, `suppliers`, `purchases`, `inventory`, read-only `stock_movements` ledger, **POS Billing** (`/api/sales`, `/billing`) with keyboard-wedge USB scanner, FEFO batch splitting, and printable receipts.
- **Stockouts, Intelligence & Alerts (`/api/stockouts`, `/api/intelligence`, `/api/alerts`):**
  - Cumulative FEFO multi-batch expiry risk (`projectedUnsoldQty * unitCostPaise`), MRP-capped cost-floor discount guidance (disclosed as purchase cost only), archived remaining stock visibility.
  - Strict separation of unquantified `shelf_empty` observations from confirmed customer-requested missed demand (`requested_qty - fulfilled_qty`; zero `NULL → 1` fabrication).
  - Smart reordering excludes expiring-soon stock from usable cover, pauses on active expiry risk when usable stock covers lead time, avoids auto-ordering zero-sales items, and uses deterministic latest batch purchase cost.
  - Observed-history velocity (`observedDays`) with `insufficient_history` labelling preventing false dead-stock flags on new SKUs.
  - Role-enforced alert actions (`cashier`: `acknowledged`/`note_added` only; `owner`/`manager`: full actions), terminal-state transition guards (`409`), severity + `capitalAtRiskPaise` sorting, auto-resolution of cleared alerts, suppression of dismissed duplicates, and preserved `alert_actions` history.
  - Store-timezone (`Asia/Kolkata`) UTC day boundaries, strict query validation (`400`), archived stockout rejection (`400`), invalid `shelf_empty` rejection (`400`).
  - Frontend: searchable paginated `LogStockoutModal` (no 100-SKU truncation), expandable alert action history + notes panel in `AlertsPage`, `Archived`/`Insufficient history`/`MRP cap` badges in `ExpiryIntelligencePage`.

## 3. Not Implemented Yet (Pending Later Phases)

- Executive Recharts analytics dashboards & camera barcode scanning (`Phase 7`)
- Gemini AI natural-language explanations grounded in `metrics_snapshot_json` & production Render + Turso deployment (`Phase 8`)

## 4. Latest Verified Test Results (Phase 6.1)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` | **PASS** | `Applied: 0 \| Skipped: 3` (no new migration needed) |
| `npm.cmd --prefix server run test` | **PASS** | **`56/56`** passed across 8 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`, `purchases: 6`, `inventory: 6`, `sales: 6`, `intelligence: 9`), `0` failed, `9655.0319ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1674 modules`, `dist/assets/index-wcX4vG8g.css` (`36.32 kB`), `dist/assets/index-CjBCz-xG.js` (`472.60 kB`), `6.16s` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/alerts`, `/api/stockouts`, `/api/intelligence/expiry` | **PASS** | HTTP `401` on all three |
| Interactive browser verification | **NOT RUN** | Chrome remote debugging (`DevToolsActivePort`) unavailable in CLI environment |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| Capital-at-Risk is a **promising hypothesis** (not yet validated with paying store owners); constant velocity ignores festival/seasonal spikes | Medium | Validate discount-floor usability with real shopkeeper feedback |
| Cost-floor discount excludes indirect overhead/spoilage handling | Low | Clearly disclosed in API & UI copy (`costFloorBasis: 'purchase_cost_only'`) |
| Purchase & Opening Stock modal dropdowns still fetch `limit: 100` active products (`LogStockoutModal` is now fixed) | Low-Medium for >100 SKUs | Reuse searchable picker in Phase 7 UX polish |
| Single-instance in-memory rate limiter; `recharts@2.15.4` deprecation warning (before Phase 7 charts); unused `HomePage.jsx` | Low | Documented previously |

## 6. Next Phase

**Phase 7 — Dashboards, Trends & Barcode Scanning:**
Upgrade Recharts to v3, connect the main Dashboard with real store summaries and trend charts, and add browser camera-based barcode scanning.
