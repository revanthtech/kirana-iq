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
import { computeStoreIntelligence } from '../src/services/intelligenceService.js';

async function loginCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 6 Intelligence, Capital-at-Risk, Stockouts & Alerts', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let ownerCookie;
  let cashierCookie;
  let storeBCookie;
  let sampleProductId;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-intel-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'intel.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-int-1', 'demo-store-001', 'Intel Cashier', 'cashier-int@kiranaiq.local', cashierHash, now, now],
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
    cashierCookie = await loginCookie(baseUrl, 'cashier-int@kiranaiq.local', 'CashierPass123!');

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner-int@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];
    sampleProductId = 'demo-prod-001';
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

  it('computes deterministic Capital-at-Risk, cost-floor discount guidance, and missed-demand reorder math', () => {
    const facts = {
      products: [
        {
          id: 'p-exp',
          sku: 'P-EXP',
          name: 'Paneer 200g',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 10000,
          sellingPricePaise: 10000,
          reorderLevel: 5,
          isPerishable: true,
          supplierId: 's1',
          supplierName: 'Dairy Co',
          leadTimeDays: 1,
        },
        {
          id: 'p-low',
          sku: 'P-LOW',
          name: 'Atta 5kg',
          category: 'Groceries',
          unit: 'pack',
          mrpPaise: 26000,
          sellingPricePaise: 25000,
          reorderLevel: 10,
          isPerishable: false,
          supplierId: 's2',
          supplierName: 'Grain Co',
          leadTimeDays: 3,
        },
        {
          id: 'p-over',
          sku: 'P-OVER',
          name: 'Slow Tea 250g',
          category: 'Beverages',
          unit: 'pack',
          mrpPaise: 16000,
          sellingPricePaise: 15000,
          reorderLevel: 4,
          isPerishable: false,
          supplierId: null,
          supplierName: null,
          leadTimeDays: 2,
        },
      ],
      batches: [
        {
          id: 'b-exp',
          productId: 'p-exp',
          batchCode: 'PAN-1',
          receivedDate: '2026-12-20',
          expiryDate: '2026-12-30', // 4 days from 2026-12-26
          unitCostPaise: 7500, // selling 10000 -> 25% max discount without loss
          initialQty: 20,
          remainingQty: 14,
          status: 'active',
        },
        {
          id: 'b-past',
          productId: 'p-exp',
          batchCode: 'PAN-OLD',
          receivedDate: '2026-12-10',
          expiryDate: '2026-12-24', // expired 2 days ago
          unitCostPaise: 7500,
          initialQty: 4,
          remainingQty: 2,
          status: 'active',
        },
        {
          id: 'b-low',
          productId: 'p-low',
          batchCode: 'ATTA-1',
          receivedDate: '2026-12-01',
          expiryDate: '2027-06-01',
          unitCostPaise: 20000,
          initialQty: 20,
          remainingQty: 4,
          status: 'active',
        },
        {
          id: 'b-over',
          productId: 'p-over',
          batchCode: 'TEA-1',
          receivedDate: '2026-10-01',
          expiryDate: '2027-10-01',
          unitCostPaise: 10000,
          initialQty: 30,
          remainingQty: 30,
          status: 'active',
        },
      ],
      salesByProduct: new Map([
        ['p-exp', 30], // 1/day over 30d -> 4 expected in 4 days -> 10 projected unsold -> 75000 paise risk!
        ['p-low', 60], // 2/day
      ]),
      stockoutsByProduct: new Map([
        ['p-low', { eventCount: 2, missedQty: 5 }],
      ]),
    };

    const result = computeStoreIntelligence(facts, {
      todayIso: '2026-12-26',
      lookbackDays: 30,
      expiryHorizonDays: 14,
    });

    const expRisk = result.expiryItems.find((i) => i.batchId === 'b-exp');
    assert.equal(expRisk.projectedUnsoldQty, 10);
    assert.equal(expRisk.capitalAtRiskPaise, 75000);
    assert.equal(expRisk.maxDiscountPctWithoutLoss, 25);

    const expired = result.expiryItems.find((i) => i.batchId === 'b-past');
    assert.equal(expired.riskCategory, 'expired');
    assert.equal(expired.capitalAtRiskPaise, 15000);

    const reorder = result.reorderSuggestions.find((r) => r.productId === 'p-low');
    assert.ok(reorder);
    assert.equal(reorder.missedDemandQty, 5);
    assert.equal(reorder.daysOfStock, 2);

    assert.equal(result.summary.totalCapitalAtRiskPaise, 75000);
    assert.equal(result.summary.totalExpiredValuePaise, 15000);
    assert.equal(result.summary.totalOverstockValuePaise, 300000);
    assert.equal(result.summary.missedDemandEventsCount, 2);
  });

  it('logs stockout_events strictly separate from sales and rejects invalid quantities', async () => {
    const beforeSales = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c);
    const beforeSaleItems = Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sale_items;')).rows[0].c);

    // Invalid partial_fulfillment with fulfilledQty = 0
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
          body: JSON.stringify({
            productId: sampleProductId,
            eventType: 'partial_fulfillment',
            requestedQty: 3,
            fulfilledQty: 0,
          }),
        })
      ).status,
      400
    );

    // Valid stockout logged by cashier
    const okRes = await fetch(`${baseUrl}/api/stockouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({
        productId: sampleProductId,
        eventType: 'customer_request',
        requestedQty: 4,
        fulfilledQty: 0,
        notes: 'Customer asked for evening stock',
      }),
    });
    assert.equal(okRes.status, 201);
    const { event } = await okRes.json();
    assert.equal(event.eventType, 'customer_request');
    assert.equal(event.requestedQty, 4);

    // Confirm sales and sale_items tables were NOT touched
    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c), beforeSales);
    assert.equal(Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sale_items;')).rows[0].c), beforeSaleItems);
  });

  it('refreshes alerts idempotently, blocks cashier refresh, and ranks expiry risks by rupee capital', async () => {
    assert.equal((await fetch(`${baseUrl}/api/alerts`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/alerts/refresh`, { method: 'POST', headers: { Cookie: cashierCookie } })).status,
      403
    );

    // First refresh creates alerts
    const firstRes = await fetch(`${baseUrl}/api/alerts/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
    });
    assert.equal(firstRes.status, 200);
    const firstBody = await firstRes.json();
    assert.ok(firstBody.createdCount > 0 || firstBody.updatedCount > 0);

    // Second refresh must NOT duplicate alerts (createdCount === 0)
    const secondRes = await fetch(`${baseUrl}/api/alerts/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
    });
    assert.equal(secondRes.status, 200);
    assert.equal((await secondRes.json()).createdCount, 0);

    // Expiry intelligence returns items sorted by capitalAtRiskPaise descending
    const expRes = await fetch(`${baseUrl}/api/intelligence/expiry?lookbackDays=30&expiryHorizonDays=14`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(expRes.status, 200);
    const expBody = await expRes.json();
    for (let i = 1; i < expBody.items.length; i += 1) {
      assert.ok(expBody.items[i - 1].capitalAtRiskPaise >= expBody.items[i].capitalAtRiskPaise);
    }
  });

  it('records alert actions, updates status, and enforces cross-store isolation', async () => {
    const listRes = await fetch(`${baseUrl}/api/alerts?status=open&limit=5`, {
      headers: { Cookie: ownerCookie },
    });
    const listBody = await listRes.json();
    assert.ok(listBody.items.length > 0);
    const alertId = listBody.items[0].id;

    // Acknowledge action
    const ackRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ actionType: 'acknowledged', notes: 'Will review during closing' }),
    });
    assert.equal(ackRes.status, 200);
    const ackBody = await ackRes.json();
    assert.equal(ackBody.alert.status, 'acknowledged');
    assert.equal(ackBody.actions.length, 1);

    // Mark discount resolves the alert
    const resRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ actionType: 'marked_discount', notes: 'Applied 15% shelf sticker' }),
    });
    assert.equal(resRes.status, 200);
    const resBody = await resRes.json();
    assert.equal(resBody.alert.status, 'resolved');
    assert.ok(resBody.alert.resolvedAt);
    assert.equal(resBody.actions.length, 2);

    // Cross-store isolation checks
    const bAlerts = await (
      await fetch(`${baseUrl}/api/alerts?status=all`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bAlerts.pagination.total, 0);

    const bStockouts = await (
      await fetch(`${baseUrl}/api/stockouts`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bStockouts.pagination.total, 0);

    assert.equal(
      (await fetch(`${baseUrl}/api/alerts/${alertId}`, { headers: { Cookie: storeBCookie } })).status,
      404
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeBCookie },
          body: JSON.stringify({ actionType: 'dismissed' }),
        })
      ).status,
      404
    );
  });
});
