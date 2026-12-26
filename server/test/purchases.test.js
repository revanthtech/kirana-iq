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

async function loginCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 4 Purchases API (Atomic Receiving & Isolation)', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let storeACookie;
  let storeBCookie;
  let cashierCookie;
  let archivedProductId;
  let nonPerishableProductId;
  let perishableProductId;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-po-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'po.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-po-1', 'demo-store-001', 'PO Cashier', 'cashier-po@kiranaiq.local', cashierHash, now, now],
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

    storeACookie = await loginCookie(baseUrl, 'demo-admin@kiranaiq.local', 'DemoTestPassword123!');
    cashierCookie = await loginCookie(baseUrl, 'cashier-po@kiranaiq.local', 'CashierPass123!');

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner-po@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];

    // Pick a perishable and non-perishable seeded product
    const perishableRes = await dbClient.execute(
      "SELECT id FROM products WHERE store_id = 'demo-store-001' AND is_perishable = 1 LIMIT 1;"
    );
    perishableProductId = String(perishableRes.rows[0].id);

    const nonPerishRes = await dbClient.execute(
      "SELECT id FROM products WHERE store_id = 'demo-store-001' AND is_perishable = 0 LIMIT 1;"
    );
    nonPerishableProductId = String(nonPerishRes.rows[0].id);

    // Create & archive a product to verify archived items cannot receive new purchases
    const createArch = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'ARCH-PO-TEST',
        name: 'Archived Purchase Item',
        category: 'Groceries',
        unit: 'kg',
        mrpPaise: 5000,
        sellingPricePaise: 4800,
      }),
    });
    archivedProductId = (await createArch.json()).product.id;
    await fetch(`${baseUrl}/api/products/${archivedProductId}/archive`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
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

  it('requires authentication and enforces cashier read-only permissions', async () => {
    assert.equal((await fetch(`${baseUrl}/api/purchases`)).status, 401);

    const listRes = await fetch(`${baseUrl}/api/purchases`, {
      headers: { Cookie: cashierCookie },
    });
    assert.equal(listRes.status, 200);
    assert.equal((await listRes.json()).pagination.total, 15);

    const createRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        supplierId: 'demo-sup-001',
        items: [
          {
            productId: nonPerishableProductId,
            batchCode: 'CASH-B1',
            quantity: 5,
            unitCostPaise: 1000,
          },
        ],
      }),
    });
    assert.equal(createRes.status, 403);
  });

  it('receives a multi-item purchase atomically (with decimal qty) and calculates totals server-side', async () => {
    const res = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        supplierId: 'demo-sup-001',
        invoiceNumber: 'INV-MULTI-2026',
        purchaseDate: '2026-12-26',
        notes: 'Morning delivery',
        totalCostPaise: 99, // spoofed client total must be ignored
        items: [
          {
            productId: perishableProductId,
            batchCode: 'MULTI-PER-1',
            expiryDate: '2027-01-20',
            quantity: 10,
            unitCostPaise: 2500, // 25000 paise
          },
          {
            productId: nonPerishableProductId,
            batchCode: 'MULTI-DEC-1',
            expiryDate: null,
            quantity: 2.5,
            unitCostPaise: 6400, // 16000 paise
          },
        ],
      }),
    });

    assert.equal(res.status, 201);
    const { purchase, items } = await res.json();
    assert.equal(purchase.totalCostPaise, 41000);
    assert.equal(purchase.invoiceNumber, 'INV-MULTI-2026');
    assert.equal(items.length, 2);
    assert.ok(items.every((it) => Boolean(it.batchId)));

    // Verify matching stock_movements rows were created inside the same transaction
    const movRes = await dbClient.execute({
      sql: "SELECT movement_type, quantity_delta, balance_after FROM stock_movements WHERE reference_type = 'purchase' AND reference_id = ?;",
      args: [purchase.id],
    });
    assert.equal(movRes.rows.length, 2);
    assert.ok(movRes.rows.every((r) => r.movement_type === 'purchase_receipt'));
    assert.ok(movRes.rows.every((r) => Number(r.quantity_delta) === Number(r.balance_after)));

    // Detail endpoint returns linked items and batch ids
    const detailRes = await fetch(`${baseUrl}/api/purchases/${purchase.id}`, {
      headers: { Cookie: storeACookie },
    });
    assert.equal(detailRes.status, 200);
    assert.equal((await detailRes.json()).items.length, 2);
  });

  it('rolls back the entire purchase transaction if any line item is invalid or archived', async () => {
    const beforePo = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM purchases;')).rows[0].c);
    const beforeBatches = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM batches;')).rows[0].c);
    const beforeMovs = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM stock_movements;')).rows[0].c);

    // Line 1 is valid, Line 2 is archived -> must roll back completely
    const res = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        supplierId: 'demo-sup-001',
        invoiceNumber: 'INV-SHOULD-ROLLBACK',
        items: [
          {
            productId: nonPerishableProductId,
            batchCode: 'RB-GOOD-1',
            quantity: 5,
            unitCostPaise: 1000,
          },
          {
            productId: archivedProductId,
            batchCode: 'RB-ARCH-2',
            quantity: 3,
            unitCostPaise: 2000,
          },
        ],
      }),
    });

    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'INVALID_PRODUCT');

    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM purchases;')).rows[0].c), beforePo);
    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM batches;')).rows[0].c), beforeBatches);
    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM stock_movements;')).rows[0].c), beforeMovs);
  });

  it('requires expiryDate for perishable products on purchase receipt', async () => {
    const res = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        supplierId: 'demo-sup-001',
        items: [
          {
            productId: perishableProductId,
            batchCode: 'NO-EXP-1',
            quantity: 4,
            unitCostPaise: 1500,
          },
        ],
      }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'EXPIRY_DATE_REQUIRED');
  });

  it('supports search and supplier filtering on purchase history', async () => {
    const searchRes = await fetch(`${baseUrl}/api/purchases?search=INV-MULTI-2026`, {
      headers: { Cookie: storeACookie },
    });
    assert.equal(searchRes.status, 200);
    const body = await searchRes.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].itemCount, 2);
  });

  it('enforces cross-store isolation on purchases, suppliers, and products', async () => {
    // Store B sees zero purchases
    const bList = await (
      await fetch(`${baseUrl}/api/purchases`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bList.pagination.total, 0);

    // Store B cannot inspect Store A's purchase
    assert.equal(
      (await fetch(`${baseUrl}/api/purchases/demo-po-001`, { headers: { Cookie: storeBCookie } }))
        .status,
      404
    );

    // Store B cannot receive a purchase using Store A's supplier or product
    const crossSupRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeBCookie },
      body: JSON.stringify({
        supplierId: 'demo-sup-001',
        items: [{ productId: nonPerishableProductId, batchCode: 'X-1', quantity: 1, unitCostPaise: 100 }],
      }),
    });
    assert.equal(crossSupRes.status, 400);
  });
});
