-- KiranaIQ Migration 002: Auth Sessions, Supplier Archiving, and Case-Insensitive Email Index
-- Compatible with SQLite / Turso libSQL.
-- Requires PRAGMA foreign_keys = ON; on each database connection.

-- 1. Revocable server-side sessions (only SHA-256 token hashes are stored)
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id
  ON sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions(expires_at);

-- 2. Soft-archive support for suppliers (matching users and products)
ALTER TABLE suppliers
  ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));

CREATE INDEX IF NOT EXISTS idx_suppliers_store_active_name
  ON suppliers(store_id, is_active, name);

-- 3. Store-scoped product listing/filtering index
CREATE INDEX IF NOT EXISTS idx_products_store_active_category
  ON products(store_id, is_active, category, name);

-- 4. Case-insensitive unique email index for users
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users(LOWER(email));
