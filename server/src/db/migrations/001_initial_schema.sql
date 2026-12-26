-- KiranaIQ Migration 001: Initial Core Schema (13 Tables + Indexes)
-- Compatible with SQLite / Turso libSQL.
-- Requires PRAGMA foreign_keys = ON; on each database connection.

-- 1. stores
CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  city TEXT,
  state TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT
);

-- 3. suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  lead_time_days INTEGER NOT NULL DEFAULT 2 CHECK (lead_time_days >= 0),
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT
);

-- 4. products (no mutable stock or single expiry column; batches own stock & expiry)
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  default_supplier_id TEXT,
  sku TEXT NOT NULL,
  barcode TEXT,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  mrp_paise INTEGER NOT NULL CHECK (mrp_paise >= 0),
  selling_price_paise INTEGER NOT NULL CHECK (selling_price_paise >= 0),
  reorder_level REAL NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  is_perishable INTEGER NOT NULL DEFAULT 0 CHECK (is_perishable IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (store_id, sku),
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (default_supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
);

-- 5. purchases
CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  created_by TEXT,
  invoice_number TEXT,
  purchased_at TEXT NOT NULL,
  total_cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (total_cost_paise >= 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'received', 'cancelled')),
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 6. purchase_items
CREATE TABLE IF NOT EXISTS purchase_items (
  id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  batch_code TEXT NOT NULL,
  expiry_date TEXT,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_cost_paise INTEGER NOT NULL CHECK (unit_cost_paise >= 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

-- 7. batches (each product can have multiple batches with distinct expiry & remaining qty)
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  supplier_id TEXT,
  purchase_item_id TEXT,
  batch_code TEXT NOT NULL,
  received_date TEXT NOT NULL,
  expiry_date TEXT,
  unit_cost_paise INTEGER NOT NULL CHECK (unit_cost_paise >= 0),
  initial_qty REAL NOT NULL CHECK (initial_qty > 0),
  remaining_qty REAL NOT NULL CHECK (remaining_qty >= 0 AND remaining_qty <= initial_qty),
  status TEXT NOT NULL CHECK (status IN ('active', 'depleted', 'expired', 'quarantined')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  FOREIGN KEY (purchase_item_id) REFERENCES purchase_items(id) ON DELETE SET NULL
);

-- 8. sales
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  cashier_id TEXT,
  bill_number TEXT NOT NULL,
  sold_at TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'credit')),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  status TEXT NOT NULL CHECK (status IN ('completed', 'voided', 'refunded')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (store_id, bill_number),
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 9. sale_items (always linked to exact batch_id deducted for FEFO traceability)
CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT
);

-- 10. stock_movements (immutable audit ledger for every stock change)
CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'opening_stock',
    'purchase_receipt',
    'sale_deduction',
    'customer_return',
    'expiry_writeoff',
    'damage_writeoff',
    'manual_adjustment'
  )),
  quantity_delta REAL NOT NULL CHECK (quantity_delta != 0),
  balance_after REAL NOT NULL CHECK (balance_after >= 0),
  reference_type TEXT,
  reference_id TEXT,
  reason TEXT,
  performed_by TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
  FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 11. stockout_events (missed demand strictly separate from sales/sale_items)
CREATE TABLE IF NOT EXISTS stockout_events (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  logged_by TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('customer_request', 'shelf_empty', 'partial_fulfillment')),
  requested_qty REAL CHECK (requested_qty IS NULL OR requested_qty > 0),
  fulfilled_qty REAL NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
  observed_at TEXT NOT NULL,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (logged_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 12. alerts (explainable intelligence recommendations)
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  batch_id TEXT,
  alert_type TEXT NOT NULL CHECK (alert_type IN (
    'expiry_risk',
    'expired_stock',
    'low_stock',
    'stockout_risk',
    'reorder_recommendation',
    'overstock'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  title TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  explanation TEXT NOT NULL,
  metrics_snapshot_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
);

-- 13. alert_actions (recommendation & alert response history)
CREATE TABLE IF NOT EXISTS alert_actions (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL,
  acted_by TEXT,
  action_type TEXT NOT NULL CHECK (action_type IN (
    'acknowledged',
    'marked_discount',
    'created_purchase_order',
    'wrote_off_expired',
    'dismissed',
    'snoozed',
    'note_added'
  )),
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
  FOREIGN KEY (acted_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_store_barcode
  ON products(store_id, barcode)
  WHERE barcode IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_batches_product_expiry
  ON batches(product_id, expiry_date);

CREATE INDEX IF NOT EXISTS idx_batches_store_status
  ON batches(store_id, status, remaining_qty);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale
  ON sale_items(sale_id);

CREATE INDEX IF NOT EXISTS idx_sale_items_batch
  ON sale_items(batch_id);

CREATE INDEX IF NOT EXISTS idx_sales_store_sold_at
  ON sales(store_id, sold_at);

CREATE INDEX IF NOT EXISTS idx_stock_movements_batch
  ON stock_movements(batch_id, created_at);

CREATE INDEX IF NOT EXISTS idx_stockout_events_product_date
  ON stockout_events(product_id, observed_at);

CREATE INDEX IF NOT EXISTS idx_alerts_store_status
  ON alerts(store_id, status, severity);
