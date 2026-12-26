# KiranaIQ — Testing Strategy

## 1. Guiding Principles

- Test **business invariants** rigorously — especially batch deductions, negative-stock prevention, audit trail completeness, and separation of stockouts from sales.
- Keep unit tests fast and isolated by testing `services/` independently of Express and live Turso networks.
- Use a disposable local libSQL file (`file:./test.db`) or in-memory libSQL database for repository/integration tests.
- Run tests in CI before deploying to Render.

## 2. Testing Pyramid

| Layer | Scope | Tooling (planned) | Priority |
| --- | --- | --- | --- |
| **Unit tests** | Pure domain calculations (FEFO selection, expiry risk, sales velocity, reorder math) | Node built-in test runner (`node --test`) or Vitest | High |
| **Integration tests** | Express routes + controllers + repositories against a temp libSQL DB | `node --test` + Supertest (added in Phase 1) | High |
| **Frontend build & component checks** | Vite build succeeds; critical forms/tables render cleanly | `npm run build` + React Testing Library (later) | Medium |
| **Manual / E2E smoke tests** | Key shopkeeper flows (receive stock → sell across batches → log stockout → review alert) | Checklist / Playwright (later) | Medium |

## 3. Critical Test Scenarios (Future Phases)

### Batch & FEFO Integrity
- Selling fewer units than the earliest-expiring batch deducts only from that batch.
- Selling more units than the earliest batch splits deduction across multiple batches in expiry order, creating one `sale_items` row per batch.
- Expired batches are excluded from normal FEFO sale deduction.
- Attempting to sell more than total sellable stock fails atomically with no partial batch mutations.

### Stock Audit Ledger
- Every purchase receipt, sale deduction, expiry write-off, and manual adjustment creates exactly one matching `stock_movements` row per affected batch.
- Sum of `stock_movements.quantity_delta` for a batch always equals `batches.remaining_qty`.

### Stockout Separation
- Logging a `stockout_events` row never increments revenue, sales count, or `sale_items`.
- Reorder intelligence recognizes missed demand separately from historical fulfilled sales.

### Alerts & AI Grounding
- Alerts persist `metrics_snapshot_json` matching the exact deterministic calculation.
- Gemini API failure degrades gracefully to the deterministic `explanation` text without breaking the dashboard.

## 4. Phase 2 Database Verification Suite

Automated test file: `server/test/database.test.js` (run with `npm.cmd --prefix server run test` using Node's built-in `node --test` runner against an isolated temporary libSQL file in `os.tmpdir()`).

Covers 12 checks:
1. Database connection (`SELECT 1`)
2. Versioned migration execution (all 13 domain tables + `schema_migrations`)
3. Migration idempotency (second run skips already-applied migrations)
4. Foreign-key enforcement (`PRAGMA foreign_keys = ON`)
5. Non-negative batch `remaining_qty` CHECK constraint
6. Unique product barcode per store while allowing multiple `NULL`s
7. Purchase, `purchase_items`, and linked batch insertion
8. Sale and `sale_items` insertion linked to exact `batch_id`
9. Stock movement insertion and non-zero `quantity_delta` CHECK constraint
10. Deterministic demo seed execution and duplicate-prevention on repeat run
11. `PRAGMA foreign_key_check`, zero stock ledger drift (`SUM(quantity_delta) == remaining_qty` across all 300 batches), and distinct expiry dates per product
12. `/api/health` reporting accurate `connected` (`200`) and `disconnected` (`503`) states without leaking credentials, paths, or raw error messages

## 5. Phase 3 Auth, Products & Suppliers Test Suites

Run all suites together with `npm.cmd --prefix server run test` (`29/29` tests across 4 files):
- `server/test/database.test.js` (12 tests) — updated to verify both `001_initial_schema` and `002_auth_sessions_and_supplier_status`, `sessions` table, idempotency, constraints, demo seed reconciliation, and DB health checks.
- `server/test/auth.test.js` (8 tests) — atomic registration (store + owner + hashed session), SHA-256 token storage, case-insensitive duplicate email blocking, rejection of privileged `role`/`storeId` fields, compatibility with seeded demo user, identical generic `401` errors (unknown/wrong/inactive), logout revocation & expired session rejection, exact Origin CSRF guard (including `SameSite=None`), and bounded `429` rate limiting.
- `server/test/products.test.js` (5 tests) — unauth `401`, cashier read-only `403`, search/filters/pagination/allowlisted sorting, validation & duplicate SKU/barcode (`409`), archive/restore preserving historical batches/sales, and cross-store isolation including `defaultSupplierId` rejection (`400`).
- `server/test/suppliers.test.js` (4 tests) — unauth `401`, cashier read-only `403`, CRUD + search + validation + archive/restore preserving purchases & linked product counts, and cross-store isolation (`404`).

## 6. Phase 4 Purchases & Batch Inventory Test Suites

Total across all 6 suites (`npm.cmd --prefix server run test`): **`41/41 PASS`**:
- `server/test/purchases.test.js` (6 tests) — unauth `401`, cashier read-only `403`, atomic multi-item purchase receiving (decimal qty + server-calculated `totalCostPaise`), full transaction rollback on invalid/archived line items, perishable `expiryDate` requirement, search/filter, and cross-store isolation.
- `server/test/inventory.test.js` (6 tests) — unauth `401`, cashier read-only `403`, opening stock with decimal qty & movement ledger row, strict exclusion of expired batches from `sellableQty`, `damage_writeoff`/`expiry_writeoff`/`manual_adjustment` + negative/over-initial/missing-reason rejections + adjusting archived-product batches, concurrent adjustment safety with zero ledger drift (`SUM(quantity_delta) == remaining_qty`), movement filtering, and cross-store isolation.

## 7. Phase 5 Billing / POS & FEFO Test Suite

Total across all 7 suites (`npm.cmd --prefix server run test`): **`47/47 PASS`**:
- `server/test/sales.test.js` (6 tests) — unauth `401`, cashier POS catalog barcode lookup excluding expired stock, single-product FEFO split across multiple batches (ignoring expired batches and spoofed client prices), multi-product decimal sale with unique bill numbers and discount math, invalid payment / archived product / insufficient stock full atomic rollback, concurrent 4×3-unit checkout oversell protection against 5-unit batch with zero ledger drift, and sales history search/detail cross-store isolation.

## 8. Phase 6 & 6.1 Intelligence, Capital-at-Risk, Stockouts & Alerts Test Suite

Total across all 8 suites (`npm.cmd --prefix server run test`): **`56/56 PASS`**:
- `server/test/intelligence.test.js` (9 tests) — deterministic Capital-at-Risk & cost-floor discount math; cumulative multi-batch FEFO expiry forecasting (audit example: `0` and `2` unsold, `₹100` risk, plus quarantined exclusion); smart reorder with soon-to-expire stock, zero sales, expiry-risk pause, and latest batch cost; observed-history velocity for new SKUs, false dead-stock prevention, MRP-capped cost floor, same-day expiry, and archived remaining stock; `Asia/Kolkata` UTC day boundaries; `NULL` `shelf_empty` separation + invalid combinations + strict `400` query validation + archived stockout rejection; idempotent alert refresh + `severity + capitalAtRiskPaise` sorting; full `cashier` vs `owner` RBAC across all 7 action types + `409` terminal guards + cross-store isolation; and full alert lifecycle (auto-resolve after POS sale, audit note, new batch alert, dismissed suppression).

## 9. Phase 7 Business Analytics, Batch COGS & Barcode Lookup Test Suite

Total across all 9 suites (`npm.cmd --prefix server run test`): **`62/62 PASS`**:
- `server/test/analytics.test.js` (6 tests) — exact Largest-Remainder (Hamilton) bill-level discount allocation (zero rounding drift across equal & weighted splits); store-timezone (`Asia/Kolkata`) local date rollover; hand-calculated KPIs, FEFO multi-cost batch COGS, daily/weekly/monthly trend rollups, and category-filtered proportional discounts; product/category rankings & drill-down; expired/quarantined exclusion from sellable valuation, expiry write-off totals, zero purchase join multiplication, and strict separation of confirmed vs shelf-empty vs low-confidence estimated missed demand; empty-store safe zeros/nulls, strict `400` validation, cross-store isolation (`404`), and exact/unknown barcode catalog lookups.

## 10. Phase 8 AI Business Assistant & Security Hardening Test Suite

Total across all 10 suites (`npm.cmd --prefix server run test`): **`70/70 PASS`**:
- `server/test/ai.test.js` (8 tests) — HTTP security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`, removed `X-Powered-By`); unauth `401` and secret-free `/api/ai/status`; strict `400` validation (length, history size, `system` role rejection, range); missing `GEMINI_API_KEY` graceful deterministic fallback grounded in actual store data; header-only `x-goog-api-key` transmission (never URL), PII/secret stripping, and `4,000`-char output clamping; graceful fallback on timeout, `429` quota, and `500` upstream errors; cross-store isolation against prompt injection & read-only DB invariant; and `429` + `Retry-After` rate limiting.
