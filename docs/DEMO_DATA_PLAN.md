# KiranaIQ — Demo Data Plan

> **Status (Phase 2):** Implemented as a deterministic, idempotent seed script in `server/src/db/seedData.js` and `server/src/db/seed.js` (`npm run db:seed`). Repeat runs skip cleanly when `STORE-001` already exists. All generated records are clearly flagged with `is_demo = 1` and `[DEMO]` labels where appropriate.

## Actual Seeded Dataset Counts (Phase 2)

| Table | Row Count | Notes |
| --- | --- | --- |
| `stores` | `1` | `KiranaIQ Demo Mart` (`STORE-001`, Pune, Maharashtra) |
| `users` | `1` | `demo-admin@kiranaiq.local` (`owner`, scrypt-hashed password) |
| `suppliers` | `15` | Distributed across all 7 categories with `lead_time_days` 1–4 |
| `products` | `150` | Dairy (22), Bakery (18), Beverages (22), Snacks (22), Groceries (26), Personal care (20), Household essentials (20) |
| `batches` | `300` | Exactly 2 batches per product with distinct expiry dates |
| `purchases` | `15` | Consolidated supplier opening/replenishment receipts |
| `purchase_items` | `300` | One line item per batch receipt |
| `sales` | `432` | Multi-item bills across 90 days (`2026-09-28` to `2026-12-26`) |
| `sale_items` | `2341` | Every line linked to exact `batch_id` using FEFO allocation |
| `stock_movements` | `2641` | `300` `purchase_receipt` + `2341` `sale_deduction` (zero ledger drift) |
| `stockout_events` | `8` | Missed-demand events strictly separate from `sales` |
| `alerts` | `5` | Demo expiry-risk alerts linked to actual near-expiry batches |
| `alert_actions` | `1` | Sample acknowledgement record |

Scenario distribution across the 150 products: `fast_moving` (30), `slow_moving` (25), `increasing_demand` (20), `declining_demand` (15), `near_expiry` (20), `healthy_stock` (20), `low_stock` (10), `no_recent_sales` (10).

## 1. Purpose

The demo dataset must make KiranaIQ's core differentiator immediately visible during final-year project reviews and SaaS demos: showing **why** a shopkeeper should discount one product, reorder another, write off expired stock, and notice missed demand.

## 2. Store & Users

- **Store:** `KiranaIQ Demo Mart` (`STORE-001`, Pune, Maharashtra, INR, `Asia/Kolkata`)
- **Users:**
  - `owner` — Store Owner (demo credentials injected via env or local seed only, never hardcoded secrets)
  - `cashier` — Counter Staff (optional for later phases)

## 3. Suppliers (3–4 Realistic Distributors)

| Supplier | Category Focus | Typical Lead Time |
| --- | --- | --- |
| Sahyadri Dairy Distributors | Milk, curd, paneer, butter | 1 day |
| Shree Ganesh FMCG Wholesale | Biscuits, noodles, soaps, detergents | 2 days |
| Deccan Grain & Oil Traders | Rice, atta, dal, cooking oil | 3 days |
| Metro Beverage Agencies | Soft drinks, juices, packaged water | 2 days |

## 4. Product Catalog (20–30 Realistic SKUs)

Representative categories (with typical Indian pack sizes and MRP in paise):
- **Dairy & Fresh (perishable):** Full Cream Milk 500ml, Toned Milk 1L, Paneer 200g, Curd 400g, Salted Butter 100g.
- **Staples & Oils:** Chakki Atta 5kg, Basmati Rice 1kg, Toor Dal 1kg, Sunflower Oil 1L, Sugar 1kg.
- **Packaged Snacks & Noodles:** Instant Noodles 70g, Glucose Biscuits 100g, Cream Biscuits 120g, Salted Chips 52g.
- **Beverages:** Cola 750ml, Mango Drink 200ml, Tea Powder 250g, Bottled Water 1L.
- **Personal & Home Care:** Bath Soap 100g, Dishwash Bar 200g, Detergent Powder 1kg, Toothpaste 100g.

## 5. Intentional Scenario Coverage

The seed script should compute dates **relative to the current date** so demos never go stale:

1. **Healthy fast-mover:** Strong daily sales, ample stock, expiry > 60 days out.
2. **FEFO multi-batch item:** One product with 2–3 active batches (e.g., 5 days left, 25 days left, 90 days left) to visually demonstrate batch-level deductions.
3. **High expiry risk:** Perishable batch expiring in 3–5 days whose remaining quantity exceeds expected sales before expiry → triggers discount/clearance recommendation.
4. **Already expired batch:** 1 small batch past expiry date → flagged as `expired` for write-off workflow.
5. **Low stock / reorder urgency:** Fast-moving staple below `reorder_level` with supplier lead time factored in.
6. **Missed demand (stockouts):** Several `stockout_events` on a popular beverage or snack whose stock hit 0 → shows unfulfilled demand distinct from sales revenue.
7. **Slow-moving overstock:** Large remaining batch with very low sales velocity → demonstrates cash tied up in inventory.

## 6. Historical Activity Window

- **30 days of simulated `sales` + `sale_items`** linked to valid `batches`, with higher volume on weekends.
- **Corresponding `purchases` + `purchase_items`** and complete **`stock_movements`** ledger so batch balances always reconcile.
- **6–10 `stockout_events`** clustered around days when stock reached zero.
- **Generated `alerts`** reflecting the scenarios above once Phase 4 intelligence services are built.
