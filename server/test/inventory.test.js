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
import { adjustBatchStock } from '../src/services/inventoryService.js';

async function loginCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 4 Batch Inventory & Stock Movement Ledger', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let storeACookie;
  let storeBCookie;
  let cashierCookie;
  let decimalProductId;
  let perishableProductId;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-inv-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'inv.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-inv-1', 'demo-store-001', 'Inv Cashier', 'cashier-inv@kiranaiq.local', cashierHash, now, now],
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
    cashierCookie = await loginCookie(baseUrl, 'cashier-inv@kiranaiq.local', 'CashierPass123!');

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner-inv@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];

    // Create a kg product for decimal qty & expired-vs-sellable tests
    const createDec = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'DEC-DAL-1',
        name: 'Loose Toor Dal',
        category: 'Groceries',
        unit: 'kg',
        mrpPaise: 18000,
        sellingPricePaise: 17000,
        reorderLevel: 3,
        isPerishable: false,
      }),
    });
    decimalProductId = (await createDec.json()).product.id;

    const createPer = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'PER-CURD-1',
        name: 'Fresh Curd Cup',
        category: 'Dairy',
        unit: 'pcs',
        mrpPaise: 4000,
        sellingPricePaise: 3800,
        reorderLevel: 5,
        isPerishable: true,
      }),
    });
    perishableProductId = (await createPer.json()).product.id;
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

  it('requires authentication and enforces cashier read-only permissions on inventory & ledger', async () => {
    assert.equal((await fetch(`${baseUrl}/api/inventory`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/inventory/movements`)).status, 401);

    assert.equal(
      (await fetch(`${baseUrl}/api/inventory`, { headers: { Cookie: cashierCookie } })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/inventory/movements`, { headers: { Cookie: cashierCookie } }))
        .status,
      200
    );

    const openRes = await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        productId: decimalProductId,
        batchCode: 'CASH-OP',
        quantity: 5,
        unitCostPaise: 1000,
      }),
    });
    assert.equal(openRes.status, 403);
  });

  it('records opening stock with decimal quantities and writes matching movement ledger row', async () => {
    const res = await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        productId: decimalProductId,
        batchCode: 'DAL-OPEN-1',
        receivedDate: '2026-12-26',
        expiryDate: '2027-06-30',
        quantity: 5.75,
        unitCostPaise: 14000,
        reason: 'Initial physical shelf count',
      }),
    });
    assert.equal(res.status, 201);
    const { batch, movement } = await res.json();
    assert.equal(batch.remainingQty, 5.75);
    assert.equal(batch.initialQty, 5.75);
    assert.equal(movement.movementType, 'opening_stock');
    assert.equal(movement.quantityDelta, 5.75);
    assert.equal(movement.balanceAfter, 5.75);

    // Perishable opening stock without expiry must fail
    const badPerish = await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        productId: perishableProductId,
        batchCode: 'CURD-NOEXP',
        quantity: 10,
        unitCostPaise: 3000,
      }),
    });
    assert.equal(badPerish.status, 400);
    assert.equal((await badPerish.json()).error.code, 'EXPIRY_DATE_REQUIRED');
  });

  it('excludes expired batches from sellable stock totals while showing them separately', async () => {
    // Add 1 active non-expired batch (10 pcs) and 1 already-expired batch (6 pcs)
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        productId: perishableProductId,
        batchCode: 'CURD-FRESH',
        expiryDate: '2027-02-01',
        quantity: 10,
        unitCostPaise: 3000,
      }),
    });
    await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        productId: perishableProductId,
        batchCode: 'CURD-PAST',
        expiryDate: '2020-01-01',
        quantity: 6,
        unitCostPaise: 3000,
      }),
    });

    const summaryRes = await fetch(`${baseUrl}/api/inventory?search=PER-CURD-1`, {
      headers: { Cookie: storeACookie },
    });
    const summaryBody = await summaryRes.json();
    assert.equal(summaryBody.items.length, 1);
    assert.equal(summaryBody.items[0].sellableQty, 10, 'Expired batch must NOT count as sellable');
    assert.equal(summaryBody.items[0].expiredQty, 6, 'Expired qty must be reported separately');
    assert.equal(summaryBody.items[0].totalBatchCount, 2);
  });

  it('handles damage_writeoff, expiry_writeoff, manual_adjustment, rejects invalid deltas, and allows archived-product adjustments', async () => {
    const batchesRes = await (
      await fetch(`${baseUrl}/api/inventory/products/${decimalProductId}/batches`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    const dalBatchId = batchesRes.batches[0].id;

    // Missing reason rejected
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({ movementType: 'damage_writeoff', quantityDelta: -0.5, reason: '' }),
        })
      ).status,
      400
    );

    // Positive write-off rejected
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({ movementType: 'damage_writeoff', quantityDelta: 1, reason: 'Bad sign' }),
        })
      ).status,
      400
    );

    // Negative balance rejected
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({ movementType: 'damage_writeoff', quantityDelta: -99, reason: 'Too large' }),
        })
      ).status,
      400
    );

    // Exceeding initial_qty rejected
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({ movementType: 'manual_adjustment', quantityDelta: 1, reason: 'Over initial' }),
        })
      ).status,
      400
    );

    // Valid decimal damage_writeoff: 5.75 - 1.25 = 4.5
    const dmgRes = await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        movementType: 'damage_writeoff',
        quantityDelta: -1.25,
        reason: 'Torn sack on shelf',
      }),
    });
    assert.equal(dmgRes.status, 200);
    assert.equal((await dmgRes.json()).batch.remainingQty, 4.5);

    // Valid positive manual_adjustment back within initial_qty: 4.5 + 0.5 = 5.0
    const adjRes = await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        movementType: 'manual_adjustment',
        quantityDelta: 0.5,
        reason: 'Recount found extra 500g',
      }),
    });
    assert.equal(adjRes.status, 200);
    assert.equal((await adjRes.json()).batch.remainingQty, 5);

    // Archive product -> archived product cannot receive opening stock, BUT existing batch can still be written off
    await fetch(`${baseUrl}/api/products/${decimalProductId}/archive`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
    const archivedOpenRes = await fetch(`${baseUrl}/api/inventory/opening-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        productId: decimalProductId,
        batchCode: 'ARCH-BLOCK',
        quantity: 2,
        unitCostPaise: 1000,
      }),
    });
    assert.equal(archivedOpenRes.status, 400);

    const writeoffArchivedRes = await fetch(`${baseUrl}/api/inventory/batches/${dalBatchId}/adjust`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        movementType: 'expiry_writeoff',
        quantityDelta: -5,
        reason: 'Clearing archived product remainder',
      }),
    });
    assert.equal(writeoffArchivedRes.status, 200);
    const woBody = await writeoffArchivedRes.json();
    assert.equal(woBody.batch.remainingQty, 0);
    assert.equal(woBody.batch.status, 'expired');
  });

  it('handles concurrent batch adjustments safely without lost updates and reconciles ledger', async () => {
    const curdBatches = await (
      await fetch(`${baseUrl}/api/inventory/products/${perishableProductId}/batches`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    const freshBatch = curdBatches.batches.find((b) => b.batchCode === 'CURD-FRESH');
    assert.ok(freshBatch);

    const auth = {
      storeId: 'demo-store-001',
      userId: 'demo-user-owner-001',
      store: { timezone: 'Asia/Kolkata' },
    };

    // Fire 5 concurrent -2 adjustments against a 10-unit batch
    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, (_, idx) =>
        adjustBatchStock(dbClient, auth, freshBatch.id, {
          movementType: 'damage_writeoff',
          quantityDelta: -2,
          reason: `Concurrent test #${idx + 1}`,
        })
      )
    );

    const succeeded = outcomes.filter((o) => o.status === 'fulfilled').length;
    const failed = outcomes.filter((o) => o.status === 'rejected').length;
    assert.ok(succeeded >= 1, 'At least one adjustment should succeed');
    assert.equal(succeeded + failed, 5);

    // Whatever succeeded MUST match remaining_qty AND sum(stock_movements) exactly (zero lost updates!)
    const driftRes = await dbClient.execute(`
      SELECT b.id, b.remaining_qty, COALESCE(SUM(m.quantity_delta), 0) AS ledger_sum
      FROM batches b
      LEFT JOIN stock_movements m ON m.batch_id = b.id
      GROUP BY b.id
      HAVING ABS(b.remaining_qty - COALESCE(SUM(m.quantity_delta), 0)) > 0.0001;
    `);
    assert.equal(driftRes.rows.length, 0, 'Expected zero stock ledger drift across ALL batches');
  });

  it('filters movement ledger and prevents cross-store access', async () => {
    const movRes = await fetch(
      `${baseUrl}/api/inventory/movements?movementType=expiry_writeoff&page=1&limit=10`,
      { headers: { Cookie: storeACookie } }
    );
    assert.equal(movRes.status, 200);
    const movBody = await movRes.json();
    assert.ok(movBody.items.length >= 1);
    assert.ok(movBody.items.every((m) => m.movementType === 'expiry_writeoff'));

    // Store B sees zero inventory & zero movements, and cannot access Store A batches
    const bInv = await (
      await fetch(`${baseUrl}/api/inventory`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bInv.pagination.total, 0);

    const bMov = await (
      await fetch(`${baseUrl}/api/inventory/movements`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bMov.pagination.total, 0);

    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/products/${perishableProductId}/batches`, {
          headers: { Cookie: storeBCookie },
        })
      ).status,
      404
    );
  });
});
