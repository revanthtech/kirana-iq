import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbClient, enableForeignKeys } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDemoData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

const EXPECTED_TABLES = [
  'stores',
  'users',
  'suppliers',
  'products',
  'batches',
  'purchases',
  'purchase_items',
  'sales',
  'sale_items',
  'stock_movements',
  'stockout_events',
  'alerts',
  'alert_actions',
  'sessions',
  'schema_migrations',
];

describe('KiranaIQ Phase 2 Database Foundation', () => {
  let tempDir;
  let dbPath;
  let client;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-db-test-'));
    dbPath = path.join(tempDir, 'test.db');
    client = createDbClient({ url: `file:${dbPath}`, authToken: '' });
    await enableForeignKeys(client);
  });

  after(() => {
    try {
      client?.close();
    } catch {
      // ignore close errors
    }
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
      } catch {
        // Windows may briefly keep SQLite temp handles open after close()
      }
    }
  });

  it('1. connects to an isolated local libSQL database', async () => {
    const res = await client.execute('SELECT 1 AS ok;');
    assert.equal(Number(res.rows[0].ok), 1);
  });

  it('2. runs versioned migrations and creates all 13 domain tables + sessions + schema_migrations', async () => {
    const result = await runMigrations(client);
    assert.deepEqual(result.applied, [
      '001_initial_schema',
      '002_auth_sessions_and_supplier_status',
      '003_inventory_purchase_indexes',
    ]);

    const res = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
    );
    const names = new Set(res.rows.map((r) => String(r.name)));
    for (const table of EXPECTED_TABLES) {
      assert.ok(names.has(table), `Expected table "${table}" to exist`);
    }
  });

  it('3. migration runner is idempotent and skips already-applied migrations', async () => {
    const result = await runMigrations(client);
    assert.equal(result.applied.length, 0);
    assert.deepEqual(result.skipped, [
      '001_initial_schema',
      '002_auth_sessions_and_supplier_status',
      '003_inventory_purchase_indexes',
    ]);
  });

  it('4. enforces foreign-key constraints', async () => {
    await assert.rejects(async () => {
      await client.execute({
        sql: `INSERT INTO products (
          id, store_id, sku, name, category, unit, mrp_paise, selling_price_paise, reorder_level, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        args: ['bad-prod', 'non-existent-store', 'SKU-BAD', 'Bad Item', 'Dairy', 'pcs', 1000, 900, 5, '2026-12-26T00:00:00.000Z', '2026-12-26T00:00:00.000Z'],
      });
    }, /FOREIGN KEY constraint failed/i);
  });

  it('5. prevents negative batch remaining_qty via CHECK constraint', async () => {
    const now = '2026-12-26T00:00:00.000Z';
    await client.execute({
      sql: 'INSERT INTO stores (id, name, code, created_at, updated_at) VALUES (?, ?, ?, ?, ?);',
      args: ['t-store', 'Test Store', 'TEST-001', now, now],
    });
    await client.execute({
      sql: `INSERT INTO products (
        id, store_id, sku, barcode, name, category, unit, mrp_paise, selling_price_paise, reorder_level, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      args: ['t-prod-1', 't-store', 'T-001', '8909999000001', 'Test Milk', 'Dairy', 'pack', 3000, 2800, 5, now, now],
    });

    await assert.rejects(async () => {
      await client.execute({
        sql: `INSERT INTO batches (
          id, store_id, product_id, batch_code, received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        args: ['t-batch-neg', 't-store', 't-prod-1', 'B-NEG', '2026-12-01', '2027-01-01', 2000, 10, -1, 'active', now, now],
      });
    }, /CHECK constraint failed/i);
  });

  it('6. enforces unique product barcode per store while allowing multiple NULLs', async () => {
    const now = '2026-12-26T00:00:00.000Z';
    await assert.rejects(async () => {
      await client.execute({
        sql: `INSERT INTO products (
          id, store_id, sku, barcode, name, category, unit, mrp_paise, selling_price_paise, reorder_level, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        args: ['t-prod-dup', 't-store', 'T-002', '8909999000001', 'Dup Barcode', 'Dairy', 'pack', 3000, 2800, 5, now, now],
      });
    }, /UNIQUE constraint failed/i);

    // Multiple products with NULL barcode must be allowed (loose/unlabeled goods)
    await client.execute({
      sql: `INSERT INTO products (
        id, store_id, sku, barcode, name, category, unit, mrp_paise, selling_price_paise, reorder_level, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?);`,
      args: ['t-prod-null-1', 't-store', 'T-NULL-1', 'Loose Sugar', 'Groceries', 'kg', 4800, 4500, 5, now, now],
    });
    await client.execute({
      sql: `INSERT INTO products (
        id, store_id, sku, barcode, name, category, unit, mrp_paise, selling_price_paise, reorder_level, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?);`,
      args: ['t-prod-null-2', 't-store', 'T-NULL-2', 'Loose Rice', 'Groceries', 'kg', 6500, 6000, 5, now, now],
    });
  });

  it('7. inserts purchase, purchase_item, and linked batch records', async () => {
    const now = '2026-12-26T00:00:00.000Z';
    await client.execute({
      sql: 'INSERT INTO suppliers (id, store_id, name, lead_time_days, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
      args: ['t-sup-1', 't-store', 'Test Supplier', 2, now, now],
    });
    await client.execute({
      sql: 'INSERT INTO purchases (id, store_id, supplier_id, invoice_number, purchased_at, total_cost_paise, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      args: ['t-po-1', 't-store', 't-sup-1', 'INV-001', now, 20000, 'received', now],
    });
    await client.execute({
      sql: 'INSERT INTO purchase_items (id, purchase_id, product_id, batch_code, expiry_date, quantity, unit_cost_paise, line_total_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      args: ['t-pi-1', 't-po-1', 't-prod-1', 'B-001', '2027-01-15', 10, 2000, 20000],
    });
    await client.execute({
      sql: `INSERT INTO batches (
        id, store_id, product_id, supplier_id, purchase_item_id, batch_code, received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      args: ['t-batch-1', 't-store', 't-prod-1', 't-sup-1', 't-pi-1', 'B-001', '2026-12-26', '2027-01-15', 2000, 10, 10, 'active', now, now],
    });

    const batchRes = await client.execute({
      sql: 'SELECT remaining_qty FROM batches WHERE id = ?;',
      args: ['t-batch-1'],
    });
    assert.equal(Number(batchRes.rows[0].remaining_qty), 10);
  });

  it('8. inserts sale and sale_item linked to an exact batch_id', async () => {
    const now = '2026-12-26T00:00:00.000Z';
    await client.execute({
      sql: 'INSERT INTO sales (id, store_id, bill_number, sold_at, payment_method, subtotal_paise, discount_paise, total_paise, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
      args: ['t-sale-1', 't-store', 'BILL-001', now, 'upi', 5600, 0, 5600, 'completed', now],
    });
    await client.execute({
      sql: 'INSERT INTO sale_items (id, sale_id, product_id, batch_id, quantity, unit_price_paise, discount_paise, line_total_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      args: ['t-si-1', 't-sale-1', 't-prod-1', 't-batch-1', 2, 2800, 0, 5600],
    });

    const siRes = await client.execute({
      sql: 'SELECT batch_id, quantity FROM sale_items WHERE id = ?;',
      args: ['t-si-1'],
    });
    assert.equal(String(siRes.rows[0].batch_id), 't-batch-1');
    assert.equal(Number(siRes.rows[0].quantity), 2);
  });

  it('9. inserts valid stock movements and rejects zero quantity_delta', async () => {
    const now = '2026-12-26T00:00:00.000Z';
    await client.execute({
      sql: `INSERT INTO stock_movements (
        id, store_id, product_id, batch_id, movement_type, quantity_delta, balance_after, reference_type, reference_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      args: ['t-mov-1', 't-store', 't-prod-1', 't-batch-1', 'purchase_receipt', 10, 10, 'purchase', 't-po-1', now],
    });

    await assert.rejects(async () => {
      await client.execute({
        sql: `INSERT INTO stock_movements (
          id, store_id, product_id, batch_id, movement_type, quantity_delta, balance_after, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        args: ['t-mov-zero', 't-store', 't-prod-1', 't-batch-1', 'manual_adjustment', 0, 10, now],
      });
    }, /CHECK constraint failed/i);
  });

  it('10. seeds deterministic demo data and skips duplicates on repeat run', async () => {
    const demoDbPath = path.join(tempDir, 'demo.db');
    const demoClient = createDbClient({ url: `file:${demoDbPath}`, authToken: '' });

    try {
      await runMigrations(demoClient);
      const firstRun = await seedDemoData(demoClient);
      assert.equal(firstRun.skipped, false);
      assert.equal(firstRun.counts.stores, 1);
      assert.equal(firstRun.counts.users, 1);
      assert.equal(firstRun.counts.suppliers, 15);
      assert.equal(firstRun.counts.products, 150);
      assert.equal(firstRun.counts.batches, 300);
      assert.ok(firstRun.counts.sales > 0, 'Expected simulated 90-day sales');
      assert.ok(firstRun.counts.sale_items > 0, 'Expected sale_items');
      assert.ok(firstRun.counts.purchases === 15, 'Expected 15 supplier purchases');
      assert.ok(firstRun.counts.purchase_items === 300, 'Expected 300 purchase_items');
      assert.ok(firstRun.counts.stock_movements > 300, 'Expected stock_movements for receipts + sales');

      const secondRun = await seedDemoData(demoClient);
      assert.equal(secondRun.skipped, true);
      assert.deepEqual(secondRun.counts, firstRun.counts);
    } finally {
      demoClient.close();
    }
  });

  it('11. maintains referential integrity and exact stock_movements reconciliation on demo data', async () => {
    const demoDbPath = path.join(tempDir, 'demo.db');
    const demoClient = createDbClient({ url: `file:${demoDbPath}`, authToken: '' });

    try {
      await enableForeignKeys(demoClient);

      const fkCheck = await demoClient.execute('PRAGMA foreign_key_check;');
      assert.equal(fkCheck.rows.length, 0, 'Expected zero foreign key violations');

      // Every batch remaining_qty must equal SUM(stock_movements.quantity_delta)
      const driftRes = await demoClient.execute(`
        SELECT b.id, b.remaining_qty, COALESCE(SUM(m.quantity_delta), 0) AS ledger_sum
        FROM batches b
        LEFT JOIN stock_movements m ON m.batch_id = b.id
        GROUP BY b.id
        HAVING ABS(b.remaining_qty - COALESCE(SUM(m.quantity_delta), 0)) > 0.0001;
      `);
      assert.equal(driftRes.rows.length, 0, 'Expected zero stock ledger drift across all 300 batches');

      // Every product must have 2 distinct expiry dates
      const expiryDiversity = await demoClient.execute(`
        SELECT product_id, COUNT(DISTINCT expiry_date) AS distinct_expiries
        FROM batches
        GROUP BY product_id
        HAVING COUNT(DISTINCT expiry_date) < 2;
      `);
      assert.equal(expiryDiversity.rows.length, 0, 'Expected every demo product to have 2 distinct expiry dates');
    } finally {
      demoClient.close();
    }
  });

  it('12. health endpoint reports accurate connected/disconnected DB status without leaking secrets', async () => {
    const app = createApp();
    app.locals.dbClient = client;

    const srv = app.listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    const { port } = srv.address();

    try {
      const okRes = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.equal(okBody.status, 'ok');
      assert.equal(okBody.databaseStatus, 'connected');
      assert.equal(okBody.databaseConfigured, true);
      assert.ok(!JSON.stringify(okBody).includes('test.db'), 'Must not leak DB path/URL');

      // Simulate failing DB client
      app.locals.dbClient = {
        execute: async () => {
          throw new Error('simulated connection failure');
        },
      };
      const failRes = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(failRes.status, 503);
      const failBody = await failRes.json();
      assert.equal(failBody.status, 'degraded');
      assert.equal(failBody.databaseStatus, 'disconnected');
      assert.ok(!JSON.stringify(failBody).includes('simulated connection failure'));
    } finally {
      srv.close();
    }
  });
});
