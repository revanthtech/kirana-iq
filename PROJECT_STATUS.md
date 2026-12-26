# KiranaIQ — Project Status

**Last updated:** 2026-12-26
**Current version:** `0.5.0`
**Current phase:** Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger (**Complete**)
**Next phase:** Phase 5 — Billing (POS) & FEFO Deduction (**Not started**)

## 1. Executive Summary

KiranaIQ now supports full store-scoped purchase receiving (atomically creating `purchases`, `purchase_items`, `batches`, and `purchase_receipt` `stock_movements` with server-computed integer-paise totals), batch-level inventory summaries that strictly exclude expired batches from sellable totals, opening stock entry, concurrent-safe adjustments/write-offs (optimistic CAS inside write transactions with mandatory reasons), and a paginated read-only `stock_movements` audit ledger — integrated into polished `PurchasesPage` and `InventoryPage` views. All **`41/41`** isolated backend tests and the Vite production build pass.

## 2. Implemented Features

### Phases 0–3 (Preserved)
- Monorepo configs, docs, permanent memory system, and responsive light-theme retail SaaS UI.
- Turso/libSQL foundation, migrations `001` & `002` (unmodified), deterministic demo seed, DB-aware `/api/health`.
- Revocable cookie-based auth (`scrypt`, SHA-256 sessions, exact Origin CSRF guard, bounded rate limiter), store-scoped `products` and `suppliers` APIs & React UI.

### Phase 4 — Batch Inventory, Purchases & Stock Audit Ledger (New)
- **Migration `003_inventory_purchase_indexes.sql`:** Added query indexes on `purchases`, `purchase_items`, and `stock_movements`.
- **Purchases API (`/api/purchases`):** Paginated history with search/supplier/status filters, detail view with linked batches, and atomic multi-item `POST /api/purchases` (decimal qty support, perishable `expiryDate` requirement, archived product/supplier rejection, server-calculated integer-paise totals).
- **Inventory & Ledger API (`/api/inventory`):**
  - `GET /api/inventory` — product-level summaries separating `sellableQty`, `expiredQty`, and `quarantinedQty` (expired batches never silently counted as sellable).
  - `GET /api/inventory/products/:productId/batches` — FEFO-ordered batch breakdown.
  - `POST /api/inventory/opening-stock` — standalone batch + `opening_stock` movement for active products.
  - `POST /api/inventory/batches/:batchId/adjust` — `expiry_writeoff`, `damage_writeoff`, and `manual_adjustment` with mandatory reasons, decimal qty support, negative/over-initial rejection, archived-product residual adjustment allowed, and optimistic compare-and-swap (`409 STOCK_MODIFIED_CONCURRENTLY`) preventing lost updates.
  - `GET /api/inventory/movements` — paginated read-only audit ledger with product/batch/movement-type/date filters.
- **Frontend UI (`client/src/`):** `PurchasesPage` + `PurchaseFormModal`, `InventoryPage` (`Stock & Batches` expandable table + `Movement Ledger` tab) + `OpeningStockModal` + `BatchAdjustmentModal`, wired in `AppRoutes.jsx` and `navigation.js`.

## 3. Not Implemented Yet (Pending Later Phases)

- Billing/POS cart, sales deduction, and FEFO checkout (`Phase 5`)
- Stockout/missed-demand logging, expiry risk velocity scoring, reorder engine, alerts (`Phase 6`)
- Recharts analytics dashboards & camera barcode scanning (`Phase 7`)
- Gemini AI assistant & production Render + Turso deployment (`Phase 8`)

## 4. Latest Verified Test Results (Phase 4)

| Check | Result | Notes |
| --- | --- | --- |
| `npm.cmd --prefix server run db:migrate` (1st run) | **PASS** | `Applied: 1 \| Skipped: 2` (`003_inventory_purchase_indexes`) |
| `npm.cmd --prefix server run db:migrate` (2nd run) | **PASS** | `Applied: 0 \| Skipped: 3` (idempotent) |
| `npm.cmd --prefix server run test` | **PASS** | **`41/41`** passed across 6 suites (`database: 12`, `auth: 8`, `products: 5`, `suppliers: 4`, `purchases: 6`, `inventory: 6`), `0` failed, `6250.8ms` |
| `npm.cmd --prefix client run build` | **PASS** | `vite v6.4.6`, `1666 modules`, `dist/assets/index-BbWOkNrv.css` (`32.34 kB`), `dist/assets/index-DepoUVRC.js` (`405.35 kB`), `9.16s` |
| Live `GET /api/health` | **PASS** | HTTP `200`, `databaseConfigured: true`, `databaseStatus: "connected"`, `databaseMode: "local"` |
| Live unauth `/api/purchases` & `/api/inventory` | **PASS** | HTTP `401` on both |
| Interactive Chrome browser walkthrough | **NOT RUN** | Earlier Chrome DevTools connection failed (`DevToolsActivePort ENOENT`); not claimed as completed |

## 5. Known / Unresolved Issues & Limitations

| Issue | Impact | Recommended Action |
| --- | --- | --- |
| Automated browser walkthrough blocked in this CLI environment (`DevToolsActivePort ENOENT`) | Low | Enable Chrome remote debugging (`chrome://inspect/#remote-debugging`) or verify interactively locally |
| Product/Supplier dropdowns in Purchase & Opening Stock modals load up to `limit: 100` active records | Medium for >100 SKU catalogs (demo store has 150 active SKUs!) | Add server-backed searchable async autocomplete selector in a future UX polish pass |
| In-memory rate limiter is single-instance only | Low for v1 | Swap to Redis before horizontal scaling |
| `client/src/pages/HomePage.jsx` unused Phase 0 file | Cosmetic | Safe to delete in future cleanup |
| `recharts@2.15.4` deprecation notice | Low | Upgrade to Recharts v3 before Phase 7 charts |

## 6. Next Phase

**Phase 5 — Billing (POS) & FEFO Deduction:**
Implement transactional FEFO batch deduction creating `sales`, batch-linked `sale_items`, and `sale_deduction` `stock_movements`, plus a responsive laptop/tablet POS billing screen and receipt history view.
