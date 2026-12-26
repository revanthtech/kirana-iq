-- KiranaIQ Migration 003: Purchase and Stock Movement Query Indexes
-- Compatible with SQLite / Turso libSQL.
-- Migrations 001 and 002 are preserved unmodified.

CREATE INDEX IF NOT EXISTS idx_purchases_store_purchased_at
  ON purchases(store_id, purchased_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id
  ON purchase_items(purchase_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_store_created_at
  ON stock_movements(store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created_at
  ON stock_movements(product_id, created_at DESC);
