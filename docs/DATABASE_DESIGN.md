# KiranaIQ — Database Design

## 1. Database Engine & Conventions

- **Engine:** Turso / libSQL (SQLite-compatible), accessed asynchronously via `@libsql/client`.
- **Foreign Keys:** Enable `PRAGMA foreign_keys = ON;` on connections/migrations.
- **Primary Keys:** TEXT UUIDs (or ULIDs) generated in application code for clean portability across local SQLite files and distributed Turso replicas.
- **Timestamps:** ISO-8601 UTC strings (`TEXT`, e.g., `2026-12-26T08:21:54.000Z`).
- **Dates (e.g., expiry dates):** `YYYY-MM-DD` (`TEXT`) for unambiguous lexicographical sorting and comparison.
- **Money:** Store monetary amounts as integer **paise** (`INTEGER`, e.g., ₹45.50 → `4550`) or carefully validated numeric values; integer paise is recommended to avoid floating-point rounding drift in totals and GST/discount calculations.
- **Quantities:** `REAL` or `INTEGER` depending on unit support (using `REAL` allows future loose items like `0.5 kg`, while enforcing `>= 0` constraints).
- **Multi-store readiness:** Store-scoped tables carry `store_id` referencing `stores(id)`, even though v1 operates as a single store.

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    stores ||--o{ users : employs
    stores ||--o{ products : stocks
    stores ||--o{ suppliers : orders_from
    stores ||--o{ batches : holds
    stores ||--o{ purchases : records
    stores ||--o{ sales : records
    stores ||--o{ stock_movements : audits
    stores ||--o{ stockout_events : tracks
    stores ||--o{ alerts : generates

    suppliers ||--o{ purchases : supplies
    purchases ||--|{ purchase_items : contains
    products ||--o{ purchase_items : purchased_as
    purchase_items ||--o| batches : creates_batch

    products ||--o{ batches : has_batches
    suppliers ||--o{ batches : sourced_from

    sales ||--|{ sale_items : contains
    products ||--o{ sale_items : sold_as
    batches ||--o{ sale_items : deducted_from

    products ||--o{ stock_movements : tracks
    batches ||--o{ stock_movements : affects
    users ||--o{ stock_movements : performed_by

    products ||--o{ stockout_events : missed_for
    users ||--o{ stockout_events : logged_by

    products ||--o{ alerts : about
    batches ||--o{ alerts : about_batch
    alerts ||--o{ alert_actions : resolved_by
    users ||--o{ alert_actions : acted_by
```

## 3. Core Entities (13 Tables)

### 3.1 `stores`
Represents a store location. In v1, a single default store row is seeded.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `name` | TEXT | NOT NULL | Store display name |
| `code` | TEXT | UNIQUE, NOT NULL | Short identifier (e.g., `STORE-001`) |
| `city` | TEXT | | Location city |
| `state` | TEXT | | Location state |
| `currency` | TEXT | NOT NULL DEFAULT 'INR' | ISO currency code |
| `timezone` | TEXT | NOT NULL DEFAULT 'Asia/Kolkata' | Local reporting timezone |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

### 3.2 `users`
Operators/owners who interact with the system.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | Owning store |
| `name` | TEXT | NOT NULL | Full name |
| `email` | TEXT | UNIQUE, NOT NULL | Login identifier |
| `password_hash` | TEXT | NOT NULL | Never store plaintext |
| `role` | TEXT | NOT NULL CHECK (`role` IN ('owner','manager','cashier')) | Access role |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | Soft disable |
| `created_at` | TEXT | NOT NULL | |
| `updated_at` | TEXT | NOT NULL | |

### 3.3 `suppliers`
Distributors, wholesalers, or FMCG vendors.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `name` | TEXT | NOT NULL | Vendor name |
| `phone` | TEXT | | Contact number |
| `email` | TEXT | | Optional email |
| `lead_time_days` | INTEGER | NOT NULL DEFAULT 2 CHECK (`lead_time_days` >= 0) | Used later for reorder point math |
| `notes` | TEXT | | Delivery schedule, MOQ notes |
| `created_at` | TEXT | NOT NULL | |
| `updated_at` | TEXT | NOT NULL | |

### 3.4 `products`
Catalog master data. Does **not** store a single mutable expiry date or un-audited stock count — stock and expiry live on `batches`.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `default_supplier_id` | TEXT | FK → `suppliers(id)` | Nullable |
| `sku` | TEXT | NOT NULL | Internal SKU; UNIQUE with `store_id` |
| `barcode` | TEXT | | EAN/UPC; UNIQUE with `store_id` when not null |
| `name` | TEXT | NOT NULL | Product name |
| `brand` | TEXT | | Optional brand |
| `category` | TEXT | NOT NULL | e.g., Dairy, Staples, Beverages |
| `unit` | TEXT | NOT NULL DEFAULT 'pcs' | `pcs`, `kg`, `g`, `L`, `ml`, `pack` |
| `mrp_paise` | INTEGER | NOT NULL CHECK (`mrp_paise` >= 0) | Maximum retail price |
| `selling_price_paise` | INTEGER | NOT NULL CHECK (`selling_price_paise` >= 0) | Default selling price |
| `reorder_level` | REAL | NOT NULL DEFAULT 0 CHECK (`reorder_level` >= 0) | Low-stock threshold |
| `is_perishable` | INTEGER | NOT NULL DEFAULT 0 | Drives expiry monitoring priority |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | Soft delete/archive |
| `created_at` | TEXT | NOT NULL | |
| `updated_at` | TEXT | NOT NULL | |

### 3.5 `batches`
Each physical stock lot received for a product. **A product can have multiple batches**, and **each batch has its own expiry date and remaining quantity**.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | Parent product |
| `supplier_id` | TEXT | FK → `suppliers(id)` | Source supplier |
| `purchase_item_id` | TEXT | FK → `purchase_items(id)` | Originating purchase line (nullable for opening stock) |
| `batch_code` | TEXT | NOT NULL | Lot/batch identifier |
| `received_date` | TEXT | NOT NULL | `YYYY-MM-DD` |
| `expiry_date` | TEXT | | `YYYY-MM-DD` (nullable for non-expiring goods) |
| `unit_cost_paise` | INTEGER | NOT NULL CHECK (`unit_cost_paise` >= 0) | Purchase cost per unit |
| `initial_qty` | REAL | NOT NULL CHECK (`initial_qty` > 0) | Quantity received |
| `remaining_qty` | REAL | NOT NULL CHECK (`remaining_qty` >= 0 AND `remaining_qty` <= `initial_qty`) | Current sellable quantity |
| `status` | TEXT | NOT NULL CHECK (`status` IN ('active','depleted','expired','quarantined')) | Lifecycle state |
| `created_at` | TEXT | NOT NULL | |
| `updated_at` | TEXT | NOT NULL | |

### 3.6 `purchases`
Purchase order / goods-receipt header from a supplier.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `supplier_id` | TEXT | FK → `suppliers(id)`, NOT NULL | |
| `created_by` | TEXT | FK → `users(id)` | Staff member |
| `invoice_number` | TEXT | | Supplier bill reference |
| `purchased_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `total_cost_paise` | INTEGER | NOT NULL DEFAULT 0 CHECK (`total_cost_paise` >= 0) | Sum of line totals |
| `status` | TEXT | NOT NULL CHECK (`status` IN ('draft','received','cancelled')) | |
| `notes` | TEXT | | |
| `created_at` | TEXT | NOT NULL | |

### 3.7 `purchase_items`
Line items within a purchase. Receiving a purchase item creates/links a corresponding `batches` record.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `purchase_id` | TEXT | FK → `purchases(id)`, NOT NULL | |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | |
| `batch_code` | TEXT | NOT NULL | Lot received |
| `expiry_date` | TEXT | | `YYYY-MM-DD` |
| `quantity` | REAL | NOT NULL CHECK (`quantity` > 0) | Units received |
| `unit_cost_paise` | INTEGER | NOT NULL CHECK (`unit_cost_paise` >= 0) | Cost per unit |
| `line_total_paise` | INTEGER | NOT NULL CHECK (`line_total_paise` >= 0) | `quantity * unit_cost_paise` |

### 3.8 `sales`
Customer invoice/bill header. **A sale can contain multiple products** via `sale_items`.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `cashier_id` | TEXT | FK → `users(id)` | Staff member |
| `bill_number` | TEXT | NOT NULL | UNIQUE with `store_id` |
| `sold_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `payment_method` | TEXT | NOT NULL CHECK (`payment_method` IN ('cash','upi','card','credit')) | |
| `subtotal_paise` | INTEGER | NOT NULL CHECK (`subtotal_paise` >= 0) | Before discounts |
| `discount_paise` | INTEGER | NOT NULL DEFAULT 0 CHECK (`discount_paise` >= 0) | Bill-level discount |
| `total_paise` | INTEGER | NOT NULL CHECK (`total_paise` >= 0) | Net payable |
| `status` | TEXT | NOT NULL CHECK (`status` IN ('completed','voided','refunded')) | |
| `created_at` | TEXT | NOT NULL | |

### 3.9 `sale_items`
Line items linking each sold product **directly to the stock batch deducted** (`batch_id`). If a customer buys 5 units of milk and Batch A only has 2 left while Batch B has 10, the backend creates **two `sale_items` rows**: 2 units from Batch A and 3 units from Batch B (FEFO deduction).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `sale_id` | TEXT | FK → `sales(id)`, NOT NULL | Parent sale |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | Product sold |
| `batch_id` | TEXT | FK → `batches(id)`, NOT NULL | **Exact batch deducted** |
| `quantity` | REAL | NOT NULL CHECK (`quantity` > 0) | Units deducted from this batch |
| `unit_price_paise` | INTEGER | NOT NULL CHECK (`unit_price_paise` >= 0) | Selling price at time of sale |
| `discount_paise` | INTEGER | NOT NULL DEFAULT 0 CHECK (`discount_paise` >= 0) | Line discount |
| `line_total_paise` | INTEGER | NOT NULL CHECK (`line_total_paise` >= 0) | Net line amount |

### 3.10 `stock_movements`
Immutable audit ledger of **every stock quantity change**. `batches.remaining_qty` must only be mutated inside a database transaction that also inserts a matching `stock_movements` row.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | |
| `batch_id` | TEXT | FK → `batches(id)`, NOT NULL | Affected batch |
| `movement_type` | TEXT | NOT NULL CHECK (`movement_type` IN ('opening_stock','purchase_receipt','sale_deduction','customer_return','expiry_writeoff','damage_writeoff','manual_adjustment')) | Reason category |
| `quantity_delta` | REAL | NOT NULL CHECK (`quantity_delta` != 0) | Positive for inflows, negative for outflows |
| `balance_after` | REAL | NOT NULL CHECK (`balance_after` >= 0) | Batch remaining qty right after this movement |
| `reference_type` | TEXT | | e.g., `purchase`, `sale`, `adjustment` |
| `reference_id` | TEXT | | ID of source document |
| `reason` | TEXT | | Required for manual adjustments/write-offs |
| `performed_by` | TEXT | FK → `users(id)` | Actor |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

### 3.11 `stockout_events`
Captures **missed demand** when a product is unavailable or insufficient when a customer asks for it. Kept strictly separate from `sales` and `sale_items` so analytics never confuse unfulfilled demand with completed revenue.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | Unavailable product |
| `logged_by` | TEXT | FK → `users(id)` | Staff who observed it |
| `event_type` | TEXT | NOT NULL CHECK (`event_type` IN ('customer_request','shelf_empty','partial_fulfillment')) | Observation kind |
| `requested_qty` | REAL | CHECK (`requested_qty` > 0) | Optional quantity requested |
| `fulfilled_qty` | REAL | NOT NULL DEFAULT 0 CHECK (`fulfilled_qty` >= 0) | Usually 0; > 0 for partial fulfillment |
| `observed_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `notes` | TEXT | | Customer feedback / substitute bought |

### 3.12 `alerts`
System-generated, explainable intelligence items connecting expiry risk, stock availability, sales velocity, missed demand, and reorder suggestions.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `store_id` | TEXT | FK → `stores(id)`, NOT NULL | |
| `product_id` | TEXT | FK → `products(id)`, NOT NULL | Target product |
| `batch_id` | TEXT | FK → `batches(id)` | Nullable (batch-level for expiry alerts) |
| `alert_type` | TEXT | NOT NULL CHECK (`alert_type` IN ('expiry_risk','expired_stock','low_stock','stockout_risk','reorder_recommendation','overstock')) | Category |
| `severity` | TEXT | NOT NULL CHECK (`severity` IN ('low','medium','high','critical')) | Priority |
| `title` | TEXT | NOT NULL | Short headline |
| `recommended_action` | TEXT | NOT NULL | What the shopkeeper should do |
| `explanation` | TEXT | NOT NULL | Why (metrics & context) |
| `metrics_snapshot_json` | TEXT | | Deterministic inputs used to compute alert |
| `status` | TEXT | NOT NULL CHECK (`status` IN ('open','acknowledged','resolved','dismissed')) | Workflow state |
| `created_at` | TEXT | NOT NULL | |
| `resolved_at` | TEXT | | Nullable |

### 3.13 `alert_actions`
Tracks what the shopkeeper actually did in response to an alert (enabling accountability and future feedback loops).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | TEXT | PK | UUID |
| `alert_id` | TEXT | FK → `alerts(id)`, NOT NULL | Parent alert |
| `acted_by` | TEXT | FK → `users(id)` | Staff member |
| `action_type` | TEXT | NOT NULL CHECK (`action_type` IN ('acknowledged','marked_discount','created_purchase_order','wrote_off_expired','dismissed','snoozed','note_added')) | Action taken |
| `notes` | TEXT | | Optional details |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

## 4. Key Integrity Constraints & Invariants

1. **Multi-batch per product:** `products` 1—N `batches`. Expiry dates and `remaining_qty` belong exclusively to `batches`, never collapsed into a single column on `products`.
2. **Traceable sale deductions:** Every `sale_items` row requires a non-null `batch_id`. One logical product request spanning multiple batches produces multiple `sale_items` rows, each deducting from its exact batch.
3. **Zero negative inventory:** `CHECK (remaining_qty >= 0)` on `batches` prevents overselling at the database layer, reinforced by atomic transactions in backend services.
4. **Full auditability:** Every inflow/outflow writes a `stock_movements` row with `quantity_delta` and `balance_after` in the same transaction as the `batches.remaining_qty` update.
5. **Stockouts ≠ Sales:** `stockout_events` is completely decoupled from `sales`/`sale_items`, ensuring revenue metrics remain pure while demand-loss metrics reflect unfulfilled requests.
6. **Explainable alerts:** Every alert persists `recommended_action`, `explanation`, and a `metrics_snapshot_json` so AI explanations in later phases stay grounded in verified numbers.

## 5. Implemented Migration & Indexes (Phase 2)

- **Migration file:** `server/src/db/migrations/001_initial_schema.sql`
- **Tracking table:** `schema_migrations (id, name, applied_at)` managed by `server/src/db/migrate.js`
- **Demo flag:** `is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1))` added to `stores`, `users`, `suppliers`, `products`, `batches`, `purchases`, `sales`, `stock_movements`, `stockout_events`, and `alerts` to clearly distinguish seeded demonstration records.
- **Implemented indexes:**
  - `idx_products_store_barcode` (UNIQUE partial index on `products(store_id, barcode) WHERE barcode IS NOT NULL`) — prevents duplicate barcodes per store while permitting multiple `NULL`s for loose/unlabeled goods.
  - `idx_batches_product_expiry` on `batches(product_id, expiry_date)` — fast FEFO lookup & expiry dashboards.
  - `idx_batches_store_status` on `batches(store_id, status, remaining_qty)` — active stock queries.
  - `idx_sale_items_sale` on `sale_items(sale_id)` and `idx_sale_items_batch` on `sale_items(batch_id)`.
  - `idx_sales_store_sold_at` on `sales(store_id, sold_at)` — sales velocity windows.
  - `idx_stock_movements_batch` on `stock_movements(batch_id, created_at)` — batch audit trail.
  - `idx_stockout_events_product_date` on `stockout_events(product_id, observed_at)`.
  - `idx_alerts_store_status` on `alerts(store_id, status, severity)`.

## 6. Migration 002 — Auth Sessions & Supplier Archiving (Phase 3)

- **Migration file:** `server/src/db/migrations/002_auth_sessions_and_supplier_status.sql` (`001_initial_schema.sql` preserved unmodified).
- **New table `sessions`:** Revocable server-side sessions (`id`, `user_id`, `store_id`, `token_hash UNIQUE` [SHA-256 only, never raw token], `expires_at`, `revoked_at`, `user_agent`, `ip_address`, `created_at`, `last_seen_at`), with `ON DELETE CASCADE` to `users` and `stores`.
- **Supplier soft-archive:** Added `suppliers.is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))` to preserve historical purchase/batch references.
- **New indexes:**
  - `idx_sessions_user_id` on `sessions(user_id)` and `idx_sessions_expires_at` on `sessions(expires_at)`
  - `idx_suppliers_store_active_name` on `suppliers(store_id, is_active, name)`
  - `idx_products_store_active_category` on `products(store_id, is_active, category, name)`
  - `idx_users_email_lower` (UNIQUE expression index on `users(LOWER(email))`) — case-insensitive email uniqueness.

## 7. Migration 003 — Purchase & Stock Movement Indexes (Phase 4)

- **Migration file:** `server/src/db/migrations/003_inventory_purchase_indexes.sql` (`001` and `002` preserved unmodified).
- **New indexes:**
  - `idx_purchases_store_purchased_at` on `purchases(store_id, purchased_at DESC)`
  - `idx_purchase_items_purchase_id` on `purchase_items(purchase_id)`
  - `idx_stock_movements_store_created_at` on `stock_movements(store_id, created_at DESC)`
  - `idx_stock_movements_product_created_at` on `stock_movements(product_id, created_at DESC)`
- **Operational invariant note:** Because `batches` enforces `CHECK (remaining_qty >= 0 AND remaining_qty <= initial_qty)`, positive `manual_adjustment` updates on an existing batch cannot raise `remaining_qty` above `initial_qty`; net-new stock must be recorded via **Purchase Receipt** or **Opening Stock** (creating a new batch + movement row). Concurrent updates use an optimistic compare-and-swap predicate (`ABS(remaining_qty - expected) < 0.00001`) inside a write transaction.

## 8. Phase 5 — POS / Sales Schema Reuse

- **No migration `004` required:** Existing `sales`, `sale_items`, `stock_movements`, `UNIQUE (store_id, bill_number)`, `idx_sales_store_sold_at`, `idx_sale_items_sale`, and `idx_sale_items_batch` from `001_initial_schema.sql` fully support FEFO POS billing and sales history.
- Checkout UI supports `cash`, `upi`, and `card` (schema retains `credit` for future credit/udhar workflows).

## 9. Phases 6, 6.1 & 7 — Intelligence & Analytics Schema Reuse

- **No new migrations required (`001`–`003` preserved unmodified):** Existing `stockout_events`, `alerts`, `alert_actions`, `sales`, `sale_items`, `batches`, `purchases`, `purchase_items`, and `stock_movements` tables and indexes fully support Phase 6/6.1 intelligence and Phase 7 analytics.
- **Exact COGS & discount allocation:** Analytics joins `sale_items.batch_id → batches.unit_cost_paise` for batch-level COGS, reads `sales` and `purchases` headers separately from line items to prevent join multiplication, and allocates bill-level `sales.discount_paise` proportionally via the Largest-Remainder (Hamilton) method in integer paise.
