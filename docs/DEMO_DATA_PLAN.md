# KiranaIQ — Demo Data Plan

> **Note:** No demo data is seeded in Phase 0. This document defines the realistic Indian kirana / small supermarket dataset to be implemented as an idempotent seed script in Phase 1+.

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
