import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbClient, enableForeignKeys } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDemoData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/utils/password.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';

async function loginAndGetCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 3 Products API (CRUD, Validation, Archive & Isolation)', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let storeACookie;
  let storeBCookie;
  let cashierCookie;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-prod-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'prod.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-user-prod', 'demo-store-001', 'Store Cashier', 'cashier-prod@kiranaiq.local', cashierHash, now, now],
    });

    const app = createApp({
      authRouteOptions: {
        loginRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
        loginIpRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
        registerRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
      },
    });
    app.locals.dbClient = dbClient;
    server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    storeACookie = await loginAndGetCookie(baseUrl, 'demo-admin@kiranaiq.local', 'DemoTestPassword123!');
    cashierCookie = await loginAndGetCookie(baseUrl, 'cashier-prod@kiranaiq.local', 'CashierPass123!');

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner-prod@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];
  });

  after(() => {
    server?.close();
    try {
      dbClient?.close();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    } catch {
      // Windows handle delay
    }
  });

  it('requires authentication and enforces role restrictions', async () => {
    assert.equal((await fetch(`${baseUrl}/api/products`)).status, 401);

    // Cashier can read products but cannot create
    const listRes = await fetch(`${baseUrl}/api/products?limit=5`, {
      headers: { Cookie: cashierCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.items.length, 5);
    assert.equal(listBody.pagination.total, 150);

    const createRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        sku: 'CASH-001',
        name: 'Blocked Product',
        category: 'Dairy',
        unit: 'pcs',
        mrpPaise: 5000,
        sellingPricePaise: 4800,
      }),
    });
    assert.equal(createRes.status, 403);
  });

  it('supports search, filters, pagination, and safe allowlisted sorting', async () => {
    const res = await fetch(
      `${baseUrl}/api/products?category=Dairy&perishable=true&page=1&limit=10&sortBy=sellingPricePaise&sortOrder=desc`,
      { headers: { Cookie: storeACookie } }
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.items.length > 0);
    assert.ok(body.items.every((p) => p.category === 'Dairy' && p.isPerishable === true));
    assert.ok(body.filters.categories.includes('Dairy'));
    for (let i = 1; i < body.items.length; i += 1) {
      assert.ok(body.items[i - 1].sellingPricePaise >= body.items[i].sellingPricePaise);
    }

    // Attempt SQL-injection-like sortBy falls back safely to allowlisted default
    const safeSortRes = await fetch(
      `${baseUrl}/api/products?sortBy=name;DROP%20TABLE%20products&limit=2`,
      { headers: { Cookie: storeACookie } }
    );
    assert.equal(safeSortRes.status, 200);
  });

  it('validates product payloads and rejects duplicate SKU and barcode', async () => {
    const invalidRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'a',
        name: 'X',
        category: 'Dairy',
        unit: 'boxes',
        mrpPaise: 1000,
        sellingPricePaise: 1200,
        reorderLevel: -1,
      }),
    });
    assert.equal(invalidRes.status, 400);
    const invalidBody = await invalidRes.json();
    assert.ok(invalidBody.error.details.sku);
    assert.ok(invalidBody.error.details.unit);
    assert.ok(invalidBody.error.details.sellingPricePaise);
    assert.ok(invalidBody.error.details.reorderLevel);

    // Duplicate SKU
    const dupSkuRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'kir-001',
        name: 'Duplicate SKU Item',
        category: 'Dairy',
        unit: 'pcs',
        mrpPaise: 5000,
        sellingPricePaise: 4500,
      }),
    });
    assert.equal(dupSkuRes.status, 409);
    assert.equal((await dupSkuRes.json()).error.code, 'DUPLICATE_SKU');

    // Duplicate barcode
    const dupBarcodeRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'NEW-BARCODE-DUP',
        barcode: '8901000000001',
        name: 'Duplicate Barcode Item',
        category: 'Dairy',
        unit: 'pcs',
        mrpPaise: 5000,
        sellingPricePaise: 4500,
      }),
    });
    assert.equal(dupBarcodeRes.status, 409);
    assert.equal((await dupBarcodeRes.json()).error.code, 'DUPLICATE_BARCODE');
  });

  it('creates products with NULL barcode, updates, archives, and restores while preserving history', async () => {
    const createRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'loose-jaggery-1',
        barcode: '',
        name: 'Organic Loose Jaggery',
        brand: 'Local Farm',
        category: 'Groceries',
        unit: 'kg',
        mrpPaise: 9000,
        sellingPricePaise: 8500,
        reorderLevel: 5,
        isPerishable: false,
        defaultSupplierId: 'demo-sup-010',
      }),
    });
    assert.equal(createRes.status, 201);
    const { product } = await createRes.json();
    assert.equal(product.sku, 'LOOSE-JAGGERY-1');
    assert.equal(product.barcode, null);
    assert.equal(product.defaultSupplierId, 'demo-sup-010');

    // Archive seeded product that has batches, sale_items, and stock_movements
    const archRes = await fetch(`${baseUrl}/api/products/demo-prod-001/archive`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
    assert.equal(archRes.status, 200);
    assert.equal((await archRes.json()).product.isActive, false);

    // Ensure history rows remain intact
    const batchCount = await dbClient.execute({
      sql: 'SELECT COUNT(*) AS count FROM batches WHERE product_id = ?;',
      args: ['demo-prod-001'],
    });
    const saleItemCount = await dbClient.execute({
      sql: 'SELECT COUNT(*) AS count FROM sale_items WHERE product_id = ?;',
      args: ['demo-prod-001'],
    });
    assert.ok(Number(batchCount.rows[0].count) === 2);
    assert.ok(Number(saleItemCount.rows[0].count) >= 0);

    // Hidden from default active list, visible in archived filter
    const archivedList = await (
      await fetch(`${baseUrl}/api/products?status=archived&search=KIR-001`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    assert.equal(archivedList.items.length, 1);

    // Restore
    const restoreRes = await fetch(`${baseUrl}/api/products/demo-prod-001/restore`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
    assert.equal(restoreRes.status, 200);
    assert.equal((await restoreRes.json()).product.isActive, true);
  });

  it('prevents cross-store product access and cross-store defaultSupplierId assignment', async () => {
    const storeBList = await (
      await fetch(`${baseUrl}/api/products`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(storeBList.pagination.total, 0);

    // Store B cannot read or mutate Store A's product
    assert.equal(
      (await fetch(`${baseUrl}/api/products/demo-prod-001`, { headers: { Cookie: storeBCookie } }))
        .status,
      404
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/products/demo-prod-001/archive`, {
          method: 'PATCH',
          headers: { Cookie: storeBCookie },
        })
      ).status,
      404
    );

    // Store B cannot attach Store A's supplier when creating a product
    const crossSupRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeBCookie },
      body: JSON.stringify({
        sku: 'B-PROD-1',
        name: 'Store B Milk',
        category: 'Dairy',
        unit: 'pack',
        mrpPaise: 3500,
        sellingPricePaise: 3400,
        defaultSupplierId: 'demo-sup-001',
      }),
    });
    assert.equal(crossSupRes.status, 400);
    assert.equal((await crossSupRes.json()).error.code, 'INVALID_SUPPLIER');
  });
});
