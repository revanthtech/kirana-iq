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
import { completePosSale } from '../src/services/saleService.js';

async function loginCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 5 Billing / POS & FEFO Stock Deduction', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let ownerCookie;
  let cashierCookie;
  let storeBCookie;
  let fefoProductId;
  let secondProductId;
  let archivedProductId;
  let concurrentProductId;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-pos-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'pos.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-pos-1', 'demo-store-001', 'POS Cashier', 'cashier-pos@kiranaiq.local', cashierHash, now, now],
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

    ownerCookie = await loginCookie(baseUrl, 'demo-admin@kiranaiq.local', 'DemoTestPassword123!');
    cashierCookie = await loginCookie(baseUrl, 'cashier-pos@kiranaiq.local', 'CashierPass123!');

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner-pos@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];

    // Create FEFO test product with 3 batches: 1 expired, 1 expiring soon (3), 1 expiring later (10)
    const p1 = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          sku: 'POS-FEFO-1',
          barcode: '8907777000001',
          name: 'FEFO Milk Pack',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 4000,
          sellingPricePaise: 3500,
          reorderLevel: 4,
          isPerishable: true,
        }),
      })
    ).json();
    fefoProductId = p1.product.id;

    // Expired batch (must be excluded from FEFO & sellableQty!)
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: fefoProductId,
        batchCode: 'FEFO-EXPIRED',
        expiryDate: '2020-01-01',
        quantity: 5,
        unitCostPaise: 2500,
      }),
    });
    // Batch expiring earlier (3 units)
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: fefoProductId,
        batchCode: 'FEFO-LATER',
        expiryDate: '2027-06-01',
        quantity: 10,
        unitCostPaise: 2500,
      }),
    });
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: fefoProductId,
        batchCode: 'FEFO-SOON',
        expiryDate: '2027-01-10',
        quantity: 3,
        unitCostPaise: 2500,
      }),
    });

    // Second product for multi-item sale & decimal qty
    const p2 = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          sku: 'POS-RICE-1',
          barcode: '8907777000002',
          name: 'Loose Basmati Rice',
          category: 'Groceries',
          unit: 'kg',
          mrpPaise: 12000,
          sellingPricePaise: 10000,
          reorderLevel: 5,
          isPerishable: false,
        }),
      })
    ).json();
    secondProductId = p2.product.id;

    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: secondProductId,
        batchCode: 'RICE-B1',
        quantity: 10,
        unitCostPaise: 8000,
      }),
    });

    // Archived product (cannot be sold)
    const p3 = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          sku: 'POS-ARCH-1',
          name: 'Archived Biscuit',
          category: 'Snacks',
          unit: 'pack',
          mrpPaise: 2000,
          sellingPricePaise: 2000,
        }),
      })
    ).json();
    archivedProductId = p3.product.id;
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: archivedProductId,
        batchCode: 'ARCH-B1',
        quantity: 5,
        unitCostPaise: 1200,
      }),
    });
    await fetch(`${baseUrl}/api/products/${archivedProductId}/archive`, {
      method: 'PATCH',
      headers: { Cookie: ownerCookie },
    });

    // Product with 5 units for concurrent checkout oversell protection test
    const p4 = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          sku: 'POS-CONC-1',
          name: 'Limited Edition Oil',
          category: 'Groceries',
          unit: 'pcs',
          mrpPaise: 20000,
          sellingPricePaise: 18000,
        }),
      })
    ).json();
    concurrentProductId = p4.product.id;
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        productId: concurrentProductId,
        batchCode: 'CONC-B1',
        quantity: 5,
        unitCostPaise: 15000,
      }),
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

  it('requires authentication and lets cashier search POS catalog by barcode with expired stock excluded', async () => {
    assert.equal((await fetch(`${baseUrl}/api/sales`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/sales/catalog`)).status, 401);

    const catRes = await fetch(`${baseUrl}/api/sales/catalog?search=8907777000001`, {
      headers: { Cookie: cashierCookie },
    });
    assert.equal(catRes.status, 200);
    const { items } = await catRes.json();
    assert.equal(items.length, 1);
    assert.equal(items[0].sku, 'POS-FEFO-1');
    assert.equal(items[0].sellableQty, 13, 'Must exclude 5 expired units (3 soon + 10 later = 13)');
  });

  it('completes a single-product FEFO sale splitting across multiple batches while ignoring expired stock and spoofed prices', async () => {
    // Request 5 units -> must take 3 from FEFO-SOON (depleting it) and 2 from FEFO-LATER (leaving 8)
    const res = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        paymentMethod: 'upi',
        unitPricePaise: 1, // spoofed price must be ignored
        totalPaise: 1, // spoofed total must be ignored
        items: [{ productId: fefoProductId, quantity: 5, unitPricePaise: 1 }],
      }),
    });

    assert.equal(res.status, 201);
    const { sale, items } = await res.json();
    assert.match(sale.billNumber, /^BILL-\d{8}-[A-F0-9]{6}$/);
    assert.equal(sale.paymentMethod, 'upi');
    assert.equal(sale.subtotalPaise, 5 * 3500);
    assert.equal(sale.totalPaise, 5 * 3500);
    assert.equal(items.length, 2, 'Expected split across 2 batches in FEFO order');

    const soonAlloc = items.find((i) => i.batchCode === 'FEFO-SOON');
    const laterAlloc = items.find((i) => i.batchCode === 'FEFO-LATER');
    const expiredAlloc = items.find((i) => i.batchCode === 'FEFO-EXPIRED');
    assert.equal(soonAlloc.quantity, 3);
    assert.equal(laterAlloc.quantity, 2);
    assert.equal(expiredAlloc, undefined, 'Expired batch must never be allocated');

    // Verify FEFO-SOON is depleted, FEFO-LATER has 8 left, FEFO-EXPIRED untouched at 5
    const batchesRes = await dbClient.execute({
      sql: 'SELECT batch_code, remaining_qty, status FROM batches WHERE product_id = ?;',
      args: [fefoProductId],
    });
    const byCode = Object.fromEntries(batchesRes.rows.map((r) => [String(r.batch_code), r]));
    assert.equal(Number(byCode['FEFO-SOON'].remaining_qty), 0);
    assert.equal(String(byCode['FEFO-SOON'].status), 'depleted');
    assert.equal(Number(byCode['FEFO-LATER'].remaining_qty), 8);
    assert.equal(Number(byCode['FEFO-EXPIRED'].remaining_qty), 5);
  });

  it('completes a multi-product sale (with decimal qty and unique bill numbers)', async () => {
    const res1 = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        paymentMethod: 'cash',
        items: [
          { productId: fefoProductId, quantity: 2 }, // 2 * 3500 = 7000
          { productId: secondProductId, quantity: 1.5 }, // 1.5 * 10000 = 15000
        ],
      }),
    });
    assert.equal(res1.status, 201);
    const body1 = await res1.json();
    assert.equal(body1.sale.totalPaise, 22000);

    const res2 = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        paymentMethod: 'card',
        discountPaise: 500,
        items: [{ productId: secondProductId, quantity: 0.5 }], // 5000 - 500 = 4500
      }),
    });
    assert.equal(res2.status, 201);
    const body2 = await res2.json();
    assert.equal(body2.sale.subtotalPaise, 5000);
    assert.equal(body2.sale.discountPaise, 500);
    assert.equal(body2.sale.totalPaise, 4500);
    assert.notEqual(body1.sale.billNumber, body2.sale.billNumber);
  });

  it('rejects insufficient stock, archived products, invalid payments, and rolls back entire sale atomically', async () => {
    // Invalid payment method
    assert.equal(
      (
        await fetch(`${baseUrl}/api/sales`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
          body: JSON.stringify({
            paymentMethod: 'crypto',
            items: [{ productId: secondProductId, quantity: 1 }],
          }),
        })
      ).status,
      400
    );

    // Archived product rejected
    assert.equal(
      (
        await fetch(`${baseUrl}/api/sales`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
          body: JSON.stringify({
            paymentMethod: 'cash',
            items: [{ productId: archivedProductId, quantity: 1 }],
          }),
        })
      ).status,
      400
    );

    // Atomic rollback: item 1 is valid (secondProductId has 8 left), item 2 requests 999 -> zero mutations!
    const beforeSales = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c);
    const beforeRice = Number(
      (await dbClient.execute({ sql: "SELECT remaining_qty FROM batches WHERE batch_code = 'RICE-B1';" })).rows[0].remaining_qty
    );

    const insRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        paymentMethod: 'cash',
        items: [
          { productId: secondProductId, quantity: 2 },
          { productId: fefoProductId, quantity: 999 },
        ],
      }),
    });
    assert.equal(insRes.status, 400);
    assert.equal((await insRes.json()).error.code, 'INSUFFICIENT_STOCK');

    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c), beforeSales);
    assert.equal(
      Number(
        (await dbClient.execute({ sql: "SELECT remaining_qty FROM batches WHERE batch_code = 'RICE-B1';" })).rows[0].remaining_qty
      ),
      beforeRice
    );
  });

  it('prevents concurrent checkouts from overselling stock and keeps ledger reconciled', async () => {
    const auth = {
      storeId: 'demo-store-001',
      userId: 'cashier-pos-1',
      store: { timezone: 'Asia/Kolkata' },
    };

    // Stock is 5; fire 4 simultaneous checkouts each requesting 3 -> at most 1 can succeed!
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        completePosSale(dbClient, auth, {
          paymentMethod: 'cash',
          discountPaise: 0,
          items: [{ productId: concurrentProductId, quantity: 3 }],
        })
      )
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    assert.equal(succeeded, 1, 'Exactly one 3-unit checkout must succeed from a 5-unit batch');

    const remRes = await dbClient.execute({
      sql: "SELECT remaining_qty FROM batches WHERE batch_code = 'CONC-B1';",
    });
    assert.equal(Number(remRes.rows[0].remaining_qty), 2);

    // Full ledger reconciliation across ALL batches in DB
    const driftRes = await dbClient.execute(`
      SELECT b.id, b.remaining_qty, COALESCE(SUM(m.quantity_delta), 0) AS ledger_sum
      FROM batches b
      LEFT JOIN stock_movements m ON m.batch_id = b.id
      GROUP BY b.id
      HAVING ABS(b.remaining_qty - COALESCE(SUM(m.quantity_delta), 0)) > 0.0001;
    `);
    assert.equal(driftRes.rows.length, 0, 'Expected zero stock ledger drift across ALL batches');
  });

  it('supports sales history search/detail and enforces cross-store isolation', async () => {
    const listRes = await fetch(`${baseUrl}/api/sales?paymentMethod=upi&page=1&limit=10`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.items.length >= 1);

    const firstId = listBody.items[0].id;
    const billNo = listBody.items[0].billNumber;

    const searchRes = await fetch(`${baseUrl}/api/sales?search=${encodeURIComponent(billNo)}`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal((await searchRes.json()).items.length, 1);

    // Store B cannot view Store A's sales or sell Store A's products
    assert.equal(
      (await fetch(`${baseUrl}/api/sales/${firstId}`, { headers: { Cookie: storeBCookie } })).status,
      404
    );
    const bList = await (
      await fetch(`${baseUrl}/api/sales`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bList.pagination.total, 0);

    const crossSaleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeBCookie },
      body: JSON.stringify({
        paymentMethod: 'cash',
        items: [{ productId: secondProductId, quantity: 1 }],
      }),
    });
    assert.equal(crossSaleRes.status, 400);
    assert.equal((await crossSaleRes.json()).error.code, 'INVALID_PRODUCT');
  });
});
