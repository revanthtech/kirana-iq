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
import {
  getTodayIsoDate,
  getLocalDayStartUtcIso,
  getLocalDayEndUtcIso,
} from '../src/utils/date.js';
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

function addDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe('KiranaIQ Phase 6 & 6.1 Intelligence, Capital-at-Risk, Stockouts & Alerts', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let ownerCookie;
  let cashierCookie;
  let storeBCookie;
  let storeCCookie;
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
      args: [
        'cashier-int-1',
        'demo-store-001',
        'Intel Cashier',
        'cashier-int@kiranaiq.local',
        cashierHash,
        now,
        now,
      ],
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

    const regC = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store C Owner',
        storeName: 'Store C Mart',
        email: 'owner-int@storec.local',
        password: 'StoreCPassword123!',
      }),
    });
    assert.equal(regC.status, 201);
    storeCCookie = regC.headers.get('set-cookie').split(';')[0];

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
          isActive: true,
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
          isActive: true,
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
          isActive: true,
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
          expiryDate: '2026-12-30',
          unitCostPaise: 7500,
          initialQty: 20,
          remainingQty: 14,
          status: 'active',
        },
        {
          id: 'b-past',
          productId: 'p-exp',
          batchCode: 'PAN-OLD',
          receivedDate: '2026-12-10',
          expiryDate: '2026-12-24',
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
        ['p-exp', 30], // 1/day over 30d -> 4 expected in 4d -> 10 unsold -> 75000 paise risk
        ['p-low', 60], // 2/day
      ]),
      stockoutsByProduct: new Map([
        [
          'p-low',
          {
            eventCount: 2,
            quantifiedRequestCount: 2,
            shelfEmptyObservationCount: 0,
            confirmedMissedQty: 5,
          },
        ],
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
    assert.equal(expRisk.costFloorBasis, 'purchase_cost_only');

    const expired = result.expiryItems.find((i) => i.batchId === 'b-past');
    assert.equal(expired.riskCategory, 'expired');
    assert.equal(expired.capitalAtRiskPaise, 15000);

    const reorder = result.reorderSuggestions.find((r) => r.productId === 'p-low');
    assert.ok(reorder);
    assert.equal(reorder.confirmedMissedDemandQty, 5);
    assert.equal(reorder.daysOfStock, 2);

    assert.equal(result.summary.totalCapitalAtRiskPaise, 75000);
    assert.equal(result.summary.totalExpiredValuePaise, 15000);
    assert.equal(result.summary.totalOverstockValuePaise, 300000);
    assert.equal(result.summary.missedDemandEventsCount, 2);
  });

  it('forecasts multi-batch expiry cumulatively in FEFO order (audit example: 0 and 2 unsold, ₹100 risk)', () => {
    const facts = {
      products: [
        {
          id: 'p-fefo',
          sku: 'P-FEFO',
          name: 'Curd 400g',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 7000,
          sellingPricePaise: 7000,
          reorderLevel: 2,
          isPerishable: true,
          isActive: true,
          supplierId: 's1',
          supplierName: 'Dairy Co',
          leadTimeDays: 1,
        },
      ],
      // Intentionally pass later-expiry batch FIRST to verify sorting by expiry_date ASC
      batches: [
        {
          id: 'b-later',
          productId: 'p-fefo',
          batchCode: 'B-LATER',
          receivedDate: '2026-12-22',
          expiryDate: '2026-12-31', // +5 days from 2026-12-26
          unitCostPaise: 5000, // ₹50
          initialQty: 6,
          remainingQty: 6,
          status: 'active',
        },
        {
          id: 'b-earlier',
          productId: 'p-fefo',
          batchCode: 'B-EARLY',
          receivedDate: '2026-12-21',
          expiryDate: '2026-12-29', // +3 days from 2026-12-26
          unitCostPaise: 5000, // ₹50
          initialQty: 6,
          remainingQty: 6,
          status: 'active',
        },
        {
          id: 'b-quarantined',
          productId: 'p-fefo',
          batchCode: 'B-QUAR',
          receivedDate: '2026-12-20',
          expiryDate: '2026-12-28',
          unitCostPaise: 5000,
          initialQty: 10,
          remainingQty: 10,
          status: 'quarantined',
        },
      ],
      salesByProduct: new Map([['p-fefo', 60]]), // 2 units/day over 30 days
      stockoutsByProduct: new Map(),
    };

    const result = computeStoreIntelligence(facts, {
      todayIso: '2026-12-26',
      lookbackDays: 30,
      expiryHorizonDays: 14,
    });

    // Batch A sells 6 in days 1-3 -> 0 unsold (not flagged).
    assert.equal(result.expiryItems.find((i) => i.batchId === 'b-earlier'), undefined);
    // Quarantined batch excluded from expiry risk and sellable stock.
    assert.equal(result.expiryItems.find((i) => i.batchId === 'b-quarantined'), undefined);
    // Batch B only gets days 4-5 (4 units sold) -> 2 unsold at ₹50 = ₹100 (10000 paise).
    const later = result.expiryItems.find((i) => i.batchId === 'b-later');
    assert.ok(later);
    assert.equal(later.projectedUnsoldQty, 2);
    assert.equal(later.capitalAtRiskPaise, 10000);
    assert.equal(result.summary.totalCapitalAtRiskPaise, 10000);
  });

  it('handles reordering with soon-to-expire stock, zero sales, expiry-risk pause, and latest batch cost', () => {
    const facts = {
      products: [
        {
          id: 'p-soon',
          sku: 'P-SOON',
          name: 'Milk 1L',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 6500,
          sellingPricePaise: 6000,
          reorderLevel: 4,
          isPerishable: true,
          isActive: true,
          supplierId: 's1',
          supplierName: 'Fresh Dairy',
          leadTimeDays: 3,
        },
        {
          id: 'p-zero',
          sku: 'P-ZERO',
          name: 'Rare Spice 50g',
          category: 'Groceries',
          unit: 'pack',
          mrpPaise: 12000,
          sellingPricePaise: 11000,
          reorderLevel: 5,
          isPerishable: false,
          isActive: true,
          supplierId: null,
          supplierName: null,
          leadTimeDays: 2,
        },
        {
          id: 'p-pause',
          sku: 'P-PAUSE',
          name: 'Yogurt 500g',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 9000,
          sellingPricePaise: 9000,
          reorderLevel: 10,
          isPerishable: true,
          isActive: true,
          supplierId: 's1',
          supplierName: 'Fresh Dairy',
          leadTimeDays: 2,
        },
      ],
      batches: [
        {
          id: 'b-soon-1',
          productId: 'p-soon',
          batchCode: 'MILK-1',
          receivedDate: '2026-12-20',
          expiryDate: '2026-12-27', // expires in 1 day -> 1 sold, 9 unsold!
          unitCostPaise: 4500,
          initialQty: 10,
          remainingQty: 10,
          status: 'active',
        },
        {
          id: 'b-zero',
          productId: 'p-zero',
          batchCode: 'SP-1',
          receivedDate: '2026-11-01',
          expiryDate: '2027-11-01',
          unitCostPaise: 8000,
          initialQty: 10,
          remainingQty: 5, // at reorderLevel, but 0 sales!
          status: 'active',
        },
        {
          id: 'b-pause-1',
          productId: 'p-pause',
          batchCode: 'YG-1',
          receivedDate: '2026-12-10',
          expiryDate: '2027-01-05', // +10d -> sells 10, 5 unsold (expiry risk)
          unitCostPaise: 6000,
          initialQty: 15,
          remainingQty: 15,
          status: 'active',
        },
      ],
      latestBatchCostByProduct: new Map([
        ['p-soon', { unitCostPaise: 4800, batchCode: 'MILK-LATEST', receivedDate: '2026-12-25' }],
      ]),
      salesByProduct: new Map([
        ['p-soon', 30], // 1/day -> usable = 1, leadTime = 3 -> MUST reorder!
        ['p-pause', 30], // 1/day -> usable = 10 >= leadTimeDemand (2) -> pause reorder due to expiry risk!
      ]),
      stockoutsByProduct: new Map(),
    };

    const result = computeStoreIntelligence(facts, {
      todayIso: '2026-12-26',
      lookbackDays: 30,
      expiryHorizonDays: 14,
    });

    // Soon-to-expire stock triggers reorder using usableSellableQty = 1 and latest cost ₹48 (4800 paise)
    const milkReorder = result.reorderSuggestions.find((r) => r.productId === 'p-soon');
    assert.ok(milkReorder);
    assert.equal(milkReorder.sellableQty, 10);
    assert.equal(milkReorder.usableSellableQty, 1);
    assert.equal(milkReorder.expiringSoonUnsoldQty, 9);
    assert.equal(milkReorder.hasActiveExpiryRisk, true);
    assert.equal(milkReorder.costEstimateSource, 'latest_batch_cost');
    assert.equal(milkReorder.costReferenceBatchCode, 'MILK-LATEST');
    // demandTarget = max(8, 1 * 14) = 14, recommended = 14 - 1 = 13 -> 13 * 4800 = 62400
    assert.equal(milkReorder.recommendedOrderQty, 13);
    assert.equal(milkReorder.estimatedOrderCostPaise, 62400);

    // Zero-sales item must NOT auto-recommend purchase
    assert.equal(result.reorderSuggestions.find((r) => r.productId === 'p-zero'), undefined);
    assert.ok(result.skippedReorderReviews.find((s) => s.productId === 'p-zero'));

    // Expiry-risk item with usable cover >= lead time pauses reorder
    assert.equal(result.reorderSuggestions.find((r) => r.productId === 'p-pause'), undefined);
    const paused = result.skippedReorderReviews.find((s) => s.productId === 'p-pause');
    assert.ok(paused);
    assert.match(paused.reason, /Paused/i);
  });

  it('uses observed history for new products, avoids false dead-stock, checks cost-floor vs MRP, and includes archived remaining stock', () => {
    const facts = {
      products: [
        {
          id: 'p-new',
          sku: 'P-NEW',
          name: 'New Oat Bar',
          category: 'Snacks',
          unit: 'bar',
          mrpPaise: 5000,
          sellingPricePaise: 6000, // anomalously above MRP!
          reorderLevel: 2,
          isPerishable: true,
          isActive: true,
          supplierId: null,
          supplierName: null,
          leadTimeDays: 2,
        },
        {
          id: 'p-new-zero',
          sku: 'P-NEW-0',
          name: 'New Matcha Tin',
          category: 'Beverages',
          unit: 'tin',
          mrpPaise: 50000,
          sellingPricePaise: 45000,
          reorderLevel: 2,
          isPerishable: false,
          isActive: true,
          supplierId: null,
          supplierName: null,
          leadTimeDays: 2,
        },
        {
          id: 'p-arch',
          sku: 'P-ARCH',
          name: 'Discontinued Juice',
          category: 'Beverages',
          unit: 'L',
          mrpPaise: 10000,
          sellingPricePaise: 8000,
          reorderLevel: 5,
          isPerishable: true,
          isActive: false, // archived!
          supplierId: null,
          supplierName: null,
          leadTimeDays: 2,
        },
      ],
      batches: [
        {
          id: 'b-new',
          productId: 'p-new',
          batchCode: 'NEW-1',
          receivedDate: '2026-12-24',
          expiryDate: '2026-12-26', // expires today (0 days left)
          unitCostPaise: 4000, // selling 6000 > MRP 5000 -> capped at MRP 5000 -> 20% max discount!
          initialQty: 20,
          remainingQty: 5,
          status: 'active',
        },
        {
          id: 'b-new-zero',
          productId: 'p-new-zero',
          batchCode: 'NEW-0',
          receivedDate: '2026-12-24',
          expiryDate: '2027-12-24',
          unitCostPaise: 30000,
          initialQty: 12,
          remainingQty: 12,
          status: 'active',
        },
        {
          id: 'b-arch',
          productId: 'p-arch',
          batchCode: 'ARCH-1',
          receivedDate: '2026-11-01',
          expiryDate: '2026-12-20', // expired 6d ago
          unitCostPaise: 6000,
          initialQty: 10,
          remainingQty: 4,
          status: 'active',
        },
      ],
      observationStartByProduct: new Map([
        ['p-new', '2026-12-24'], // 3 days observed inclusive (24, 25, 26)
        ['p-new-zero', '2026-12-24'], // 3 days observed -> insufficient history!
        ['p-arch', '2026-11-01'],
      ]),
      salesByProduct: new Map([['p-new', 15]]), // 15 / 3 = 5/day (NOT 15/30 = 0.5/day!)
      stockoutsByProduct: new Map(),
    };

    const result = computeStoreIntelligence(facts, {
      todayIso: '2026-12-26',
      lookbackDays: 30,
      expiryHorizonDays: 14,
    });

    // New product velocity uses 3 observed days, not 30; same-day expiry flags full 5 qty; discount capped at MRP
    const newItem = result.expiryItems.find((i) => i.batchId === 'b-new');
    assert.ok(newItem);
    assert.equal(newItem.observedDays, 3);
    assert.equal(newItem.dailyVelocity, 5);
    assert.equal(newItem.hasInsufficientHistory, true);
    assert.equal(newItem.projectedUnsoldQty, 5);
    assert.equal(newItem.sellingPriceExceedsMrp, true);
    assert.equal(newItem.maxDiscountPctWithoutLoss, 20); // floor((5000 - 4000) / 5000 * 100)

    // New zero-sales product is NOT misclassified as dead stock / overstock
    assert.equal(result.overstockItems.find((o) => o.productId === 'p-new-zero'), undefined);

    // Archived product with expired remaining stock IS visible in expiryItems, NOT in reorders
    const archItem = result.expiryItems.find((i) => i.batchId === 'b-arch');
    assert.ok(archItem);
    assert.equal(archItem.productIsActive, false);
    assert.equal(archItem.capitalAtRiskPaise, 24000);
    assert.equal(result.reorderSuggestions.find((r) => r.productId === 'p-arch'), undefined);
  });

  it('computes accurate store-timezone UTC boundaries (Asia/Kolkata +05:30)', () => {
    assert.equal(
      getLocalDayStartUtcIso('2026-12-26', 'Asia/Kolkata'),
      '2026-12-25T18:30:00.000Z'
    );
    assert.equal(
      getLocalDayEndUtcIso('2026-12-26', 'Asia/Kolkata'),
      '2026-12-26T18:29:59.999Z'
    );
  });

  it('keeps NULL shelf_empty observations separate from confirmed missed units and enforces strict validation', async () => {
    const beforeSales = Number(
      (await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c
    );
    const beforeSaleItems = Number(
      (await dbClient.execute('SELECT COUNT(*) AS c FROM sale_items;')).rows[0].c
    );

    // Reject invalid stockout combinations
    for (const invalidPayload of [
      { productId: sampleProductId, eventType: 'partial_fulfillment', requestedQty: 3, fulfilledQty: 0 },
      { productId: sampleProductId, eventType: 'partial_fulfillment', requestedQty: 3, fulfilledQty: 3 },
      { productId: sampleProductId, eventType: 'shelf_empty', requestedQty: 2, fulfilledQty: 0 },
      { productId: sampleProductId, eventType: 'shelf_empty', fulfilledQty: 1 },
      { productId: sampleProductId, eventType: 'customer_request', requestedQty: 3, fulfilledQty: 1 },
    ]) {
      assert.equal(
        (
          await fetch(`${baseUrl}/api/stockouts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
            body: JSON.stringify(invalidPayload),
          })
        ).status,
        400
      );
    }

    // Strict query parameter validation
    assert.equal(
      (
        await fetch(`${baseUrl}/api/intelligence/expiry?lookbackDays=abc`, {
          headers: { Cookie: ownerCookie },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/intelligence/expiry?expiryHorizonDays=999`, {
          headers: { Cookie: ownerCookie },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts?dateFrom=2026-12-28&dateTo=2026-12-20`, {
          headers: { Cookie: ownerCookie },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts?status=nonsense`, {
          headers: { Cookie: ownerCookie },
        })
      ).status,
      400
    );

    // Create product in Store C, archive it, and confirm stockout logging is rejected (400)
    const archProdRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeCCookie },
      body: JSON.stringify({
        sku: 'ARCH-SO-1',
        name: 'Archived Stockout Test',
        category: 'Groceries',
        unit: 'pcs',
        mrpPaise: 5000,
        sellingPricePaise: 4500,
        reorderLevel: 5,
      }),
    });
    assert.equal(archProdRes.status, 201);
    const { product: archProd } = await archProdRes.json();
    assert.equal(
      (
        await fetch(`${baseUrl}/api/products/${archProd.id}/archive`, {
          method: 'PATCH',
          headers: { Cookie: storeCCookie },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeCCookie },
          body: JSON.stringify({
            productId: archProd.id,
            eventType: 'shelf_empty',
          }),
        })
      ).status,
      400
    );

    // Valid shelf_empty (requestedQty = null) in Store C must NOT add 1 unit of missed demand
    const liveProdRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeCCookie },
      body: JSON.stringify({
        sku: 'SHELF-NULL-1',
        name: 'Shelf Empty SKU',
        category: 'Groceries',
        unit: 'pcs',
        mrpPaise: 5000,
        sellingPricePaise: 4500,
        reorderLevel: 5,
      }),
    });
    const { product: liveProd } = await liveProdRes.json();
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeCCookie },
          body: JSON.stringify({ productId: liveProd.id, eventType: 'shelf_empty' }),
        })
      ).status,
      201
    );
    const cOverview = await (
      await fetch(`${baseUrl}/api/intelligence/overview`, { headers: { Cookie: storeCCookie } })
    ).json();
    assert.equal(cOverview.summary.shelfEmptyObservationCount, 1);
    assert.equal(cOverview.summary.confirmedMissedDemandQty, 0);

    // Valid customer_request logged by cashier in demo store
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
    assert.equal(
      Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sales;')).rows[0].c),
      beforeSales
    );
    assert.equal(
      Number((await dbClient.execute('SELECT COUNT(*) AS c FROM sale_items;')).rows[0].c),
      beforeSaleItems
    );
  });

  it('refreshes alerts idempotently, blocks cashier refresh, ranks expiry risks by capital, and sorts alerts by severity + capital', async () => {
    assert.equal((await fetch(`${baseUrl}/api/alerts`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/refresh`, {
          method: 'POST',
          headers: { Cookie: cashierCookie },
        })
      ).status,
      403
    );

    const firstRes = await fetch(`${baseUrl}/api/alerts/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
    });
    assert.equal(firstRes.status, 200);
    const firstBody = await firstRes.json();
    assert.ok(firstBody.createdCount > 0 || firstBody.updatedCount > 0);

    // Second refresh must NOT duplicate alerts
    const secondRes = await fetch(`${baseUrl}/api/alerts/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
    });
    assert.equal(secondRes.status, 200);
    assert.equal((await secondRes.json()).createdCount, 0);

    // Alert listing sorts by severity ASC, then capitalAtRiskPaise DESC
    const alertList = await (
      await fetch(`${baseUrl}/api/alerts?status=open_and_ack&limit=50`, {
        headers: { Cookie: ownerCookie },
      })
    ).json();
    const sevOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    for (let i = 1; i < alertList.items.length; i += 1) {
      const prev = alertList.items[i - 1];
      const curr = alertList.items[i];
      if (prev.severity === curr.severity) {
        const prevCap = Number(prev.metricsSnapshot?.capitalAtRiskPaise || 0);
        const currCap = Number(curr.metricsSnapshot?.capitalAtRiskPaise || 0);
        assert.ok(prevCap >= currCap);
      } else {
        assert.ok(sevOrder[prev.severity] < sevOrder[curr.severity]);
      }
    }

    // Expiry intelligence returns items sorted by capitalAtRiskPaise DESC
    const expRes = await fetch(
      `${baseUrl}/api/intelligence/expiry?lookbackDays=30&expiryHorizonDays=14`,
      { headers: { Cookie: ownerCookie } }
    );
    assert.equal(expRes.status, 200);
    const expBody = await expRes.json();
    for (let i = 1; i < expBody.items.length; i += 1) {
      assert.ok(expBody.items[i - 1].capitalAtRiskPaise >= expBody.items[i].capitalAtRiskPaise);
    }
  });

  it('enforces cashier vs owner alert action permissions, terminal state guards, and cross-store isolation', async () => {
    const listRes = await fetch(`${baseUrl}/api/alerts?status=open&limit=5`, {
      headers: { Cookie: ownerCookie },
    });
    const listBody = await listRes.json();
    assert.ok(listBody.items.length > 0);
    const alertId = listBody.items[0].id;

    // Cashier is FORBIDDEN on all managerial action types
    for (const deniedAction of [
      'snoozed',
      'marked_discount',
      'created_purchase_order',
      'wrote_off_expired',
      'dismissed',
    ]) {
      const res = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
        body: JSON.stringify({ actionType: deniedAction }),
      });
      assert.equal(res.status, 403, `Expected cashier 403 for ${deniedAction}`);
    }

    // Cashier IS allowed informational actions: note_added and acknowledged
    const noteRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({ actionType: 'note_added', notes: 'Checked front shelf' }),
    });
    assert.equal(noteRes.status, 200);

    const ackRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({ actionType: 'acknowledged', notes: 'Flagged for owner' }),
    });
    assert.equal(ackRes.status, 200);
    const ackBody = await ackRes.json();
    assert.equal(ackBody.alert.status, 'acknowledged');
    assert.equal(ackBody.actions.length, 2);

    // Duplicate acknowledge blocked (409)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
          body: JSON.stringify({ actionType: 'acknowledged' }),
        })
      ).status,
      409
    );

    // Owner resolves alert with marked_discount
    const resRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ actionType: 'marked_discount', notes: 'Applied 15% shelf sticker' }),
    });
    assert.equal(resRes.status, 200);
    const resBody = await resRes.json();
    assert.equal(resBody.alert.status, 'resolved');
    assert.ok(resBody.alert.resolvedAt);
    assert.equal(resBody.actions.length, 3);

    // Terminal state guard: cannot dismiss an already-resolved alert (409)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
          body: JSON.stringify({ actionType: 'dismissed' }),
        })
      ).status,
      409
    );

    // Audit note IS still allowed on resolved alerts
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
          body: JSON.stringify({ actionType: 'note_added', notes: 'Post-resolution note' }),
        })
      ).status,
      200
    );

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
  });

  it('auto-resolves cleared alerts, suppresses immediate dismissed re-creation, and updates live after sale/purchase', async () => {
    const todayIso = getTodayIsoDate('Asia/Kolkata');

    // Register isolated Store D
    const regD = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store D Owner',
        storeName: 'Store D Lifecycle',
        email: 'owner-int@stored.local',
        password: 'StoreDPassword123!',
      }),
    });
    assert.equal(regD.status, 201);
    const storeDCookie = regD.headers.get('set-cookie').split(';')[0];

    // Create supplier & perishable product
    const supRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
      body: JSON.stringify({ name: 'Dairy Sup', leadTimeDays: 1 }),
    });
    const { supplier } = await supRes.json();

    const prodRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
      body: JSON.stringify({
        sku: 'LIFE-PAN-1',
        name: 'Lifecycle Paneer',
        category: 'Dairy',
        unit: 'pack',
        mrpPaise: 10000,
        sellingPricePaise: 10000,
        reorderLevel: 2,
        isPerishable: true,
        defaultSupplierId: supplier.id,
      }),
    });
    const { product } = await prodRes.json();

    // Receive batch expiring in 2 days via Purchases API
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
      body: JSON.stringify({
        supplierId: supplier.id,
        purchasedAt: todayIso,
        items: [
          {
            productId: product.id,
            batchCode: 'LC-B1',
            expiryDate: addDaysIso(todayIso, 2),
            quantity: 5,
            unitCostPaise: 6000,
          },
        ],
      }),
    });
    assert.equal(purRes.status, 201);

    // Refresh creates expiry_risk alert for LC-B1
    const r1 = await (
      await fetch(`${baseUrl}/api/alerts/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
        body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
      })
    ).json();
    assert.equal(r1.createdCount, 1);

    // Sell all 5 units via POS -> batch LC-B1 is depleted!
    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
      body: JSON.stringify({
        paymentMethod: 'cash',
        items: [{ productId: product.id, quantity: 5 }],
      }),
    });
    assert.equal(saleRes.status, 201);

    // Refresh auto-resolves the expiry_risk alert with an audit note!
    const r2 = await (
      await fetch(`${baseUrl}/api/alerts/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
        body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
      })
    ).json();
    assert.equal(r2.autoResolvedCount, 1);

    const resolvedList = await (
      await fetch(`${baseUrl}/api/alerts?status=resolved&alertType=expiry_risk`, {
        headers: { Cookie: storeDCookie },
      })
    ).json();
    assert.equal(resolvedList.items.length, 1);
    const resolvedDetail = await (
      await fetch(`${baseUrl}/api/alerts/${resolvedList.items[0].id}`, {
        headers: { Cookie: storeDCookie },
      })
    ).json();
    assert.ok(resolvedDetail.actions.some((a) => /Auto-resolved/i.test(a.notes || '')));

    // Receive a second near-expiry batch LC-B2 -> new expiry_risk alert created
    assert.equal(
      (
        await fetch(`${baseUrl}/api/purchases`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
          body: JSON.stringify({
            supplierId: supplier.id,
            purchasedAt: todayIso,
            items: [
              {
                productId: product.id,
                batchCode: 'LC-B2',
                expiryDate: addDaysIso(todayIso, 2),
                quantity: 14, // dailyVelocity is now 5/d (5 sold / 1 observed day) -> 10 expected in 2d -> 4 projected unsold!
                unitCostPaise: 6000,
              },
            ],
          }),
        })
      ).status,
      201
    );
    const r3 = await (
      await fetch(`${baseUrl}/api/alerts/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
        body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
      })
    ).json();
    assert.equal(r3.createdCount, 1);

    // Dismiss LC-B2 alert, then refresh again -> suppressedCount = 1, createdCount = 0!
    const openB2 = await (
      await fetch(`${baseUrl}/api/alerts?status=open&alertType=expiry_risk`, {
        headers: { Cookie: storeDCookie },
      })
    ).json();
    assert.equal(openB2.items.length, 1);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${openB2.items[0].id}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
          body: JSON.stringify({ actionType: 'dismissed', notes: 'Handling offline' }),
        })
      ).status,
      200
    );

    const r4 = await (
      await fetch(`${baseUrl}/api/alerts/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: storeDCookie },
        body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
      })
    ).json();
    assert.equal(r4.createdCount, 0);
    assert.equal(r4.suppressedCount, 1);
  });

  it('reproduces Amul Taaza Milk 500ml QA case: excludes 35 expiring unsold packs from 45 sellable', () => {
    const facts = {
      products: [
        {
          id: 'p-taaza',
          sku: 'MILK001',
          name: 'Amul Taaza Milk 500ml',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 3000,
          sellingPricePaise: 3000,
          reorderLevel: 10,
          isPerishable: true,
          isActive: true,
          supplierId: 'sup-dairy',
          supplierName: 'Fresh Dairy Distributors',
          leadTimeDays: 1,
        },
      ],
      batches: [
        {
          id: 'b-taaza-1',
          productId: 'p-taaza',
          batchCode: 'MILK-B001',
          receivedDate: '2026-12-26',
          expiryDate: '2026-12-28', // 2 days left -> sells 10, 35 projected unsold
          unitCostPaise: 2500,
          initialQty: 50,
          remainingQty: 45,
          status: 'active',
        },
      ],
      observationStartByProduct: new Map([['p-taaza', '2026-12-26']]), // 1 day observed
      salesByProduct: new Map([['p-taaza', 5]]), // 5 packs/day velocity
      stockoutsByProduct: new Map([
        [
          'p-taaza',
          {
            eventCount: 1,
            quantifiedRequestCount: 1,
            shelfEmptyObservationCount: 0,
            confirmedMissedQty: 2,
          },
        ],
      ]),
    };

    const result = computeStoreIntelligence(facts, {
      todayIso: '2026-12-26',
      lookbackDays: 30,
      expiryHorizonDays: 14,
    });

    const rec = result.reorderSuggestions.find((r) => r.productId === 'p-taaza');
    assert.ok(rec);
    assert.equal(rec.sellableQty, 45);
    assert.equal(rec.expiringSoonUnsoldQty, 35);
    assert.equal(rec.usableSellableQty, 10);
    assert.equal(rec.confirmedMissedDemandQty, 2);
    assert.equal(rec.hasActiveExpiryRisk, true);
    assert.equal(rec.daysOfStock, 2);
    // coverTargetDays = max(1 + 7, 14) = 14 -> demandTarget = max(20, 5*14) + 2 = 72 -> order 72 - 10 = 62
    assert.equal(rec.recommendedOrderQty, 62);
    assert.equal(rec.estimatedOrderCostPaise, 155000);
  });

  it('changes velocity and reorder qty when lookbackDays changes (with sufficient historical data)', async () => {
    const todayIso = getTodayIsoDate('Asia/Kolkata');
    const regE = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store E Selector',
        storeName: 'Store E Velocity Audit',
        email: 'owner-e@selector.local',
        password: 'StoreEPassword123!',
      }),
    });
    assert.equal(regE.status, 201);
    const cookieE = regE.headers.get('set-cookie').split(';')[0];
    const storeEId = (await regE.json()).store.id;

    const sup = await (
      await fetch(`${baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieE },
        body: JSON.stringify({ name: 'Velocity Sup', leadTimeDays: 2 }),
      })
    ).json();
    const prod = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieE },
        body: JSON.stringify({
          sku: 'VEL-AUDIT-1',
          name: 'Selector Oil 1L',
          category: 'Groceries',
          unit: 'L',
          mrpPaise: 18000,
          sellingPricePaise: 16000,
          reorderLevel: 5,
          isPerishable: false,
          defaultSupplierId: sup.supplier.id,
        }),
      })
    ).json();

    // Seed batch received 45 days ago with 4 remaining (always <= reorderLevel 5), plus 14 units sold 5 days ago
    const received45d = addDaysIso(todayIso, -45);
    const sold5dIso = `${addDaysIso(todayIso, -5)}T12:00:00.000Z`;
    const nowIso = new Date().toISOString();

    await dbClient.execute({
      sql: `INSERT INTO batches (
        id, store_id, product_id, supplier_id, purchase_item_id, batch_code,
        received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 'VEL-B1', ?, NULL, 12000, 18, 4, 'active', 0, ?, ?);`,
      args: ['b-vel-e1', storeEId, prod.product.id, sup.supplier.id, received45d, nowIso, nowIso],
    });
    await dbClient.execute({
      sql: `INSERT INTO sales (
        id, store_id, cashier_id, bill_number, sold_at, payment_method,
        subtotal_paise, discount_paise, total_paise, status, is_demo, created_at
      ) VALUES (?, ?, NULL, 'VEL-BILL-1', ?, 'cash', 224000, 0, 224000, 'completed', 0, ?);`,
      args: ['s-vel-e1', storeEId, sold5dIso, nowIso],
    });
    await dbClient.execute({
      sql: `INSERT INTO sale_items (
        id, sale_id, product_id, batch_id, quantity, unit_price_paise, discount_paise, line_total_paise
      ) VALUES ('si-vel-e1', 's-vel-e1', ?, 'b-vel-e1', 14, 16000, 0, 224000);`,
      args: [prod.product.id],
    });

    const ov14 = await (
      await fetch(`${baseUrl}/api/intelligence/overview?lookbackDays=14&expiryHorizonDays=14`, {
        headers: { Cookie: cookieE },
      })
    ).json();
    const ov30 = await (
      await fetch(`${baseUrl}/api/intelligence/overview?lookbackDays=30&expiryHorizonDays=14`, {
        headers: { Cookie: cookieE },
      })
    ).json();

    assert.equal(ov14.lookbackDays, 14);
    assert.equal(ov30.lookbackDays, 30);

    const r14 = ov14.topReorderSuggestions.find((r) => r.productId === prod.product.id);
    const r30 = ov30.topReorderSuggestions.find((r) => r.productId === prod.product.id);
    assert.ok(r14);
    assert.ok(r30);
    // 14 sold / 14d = 1.0/day vs 14 sold / 30d = 0.467/day
    assert.equal(r14.dailyVelocity, 1);
    assert.equal(r30.dailyVelocity, 0.467);
    assert.ok(r14.recommendedOrderQty > r30.recommendedOrderQty);
    assert.equal(r14.recommendedOrderQty, 10); // max(10, 1*14) - 4 = 10
    assert.equal(r30.recommendedOrderQty, 6); // max(10, 0.467*14) - 4 = 6
  });

  it('changes expiry-risk flagging and reorder pause when expiryHorizonDays crosses batch expiry', async () => {
    const todayIso = getTodayIsoDate('Asia/Kolkata');
    const regF = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store F Horizon',
        storeName: 'Store F Expiry Horizon',
        email: 'owner-f@selector.local',
        password: 'StoreFPassword123!',
      }),
    });
    assert.equal(regF.status, 201);
    const cookieF = regF.headers.get('set-cookie').split(';')[0];
    const storeFId = (await regF.json()).store.id;

    const sup = await (
      await fetch(`${baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieF },
        body: JSON.stringify({ name: 'Horizon Sup', leadTimeDays: 2 }),
      })
    ).json();
    const prod = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieF },
        body: JSON.stringify({
          sku: 'HOR-AUDIT-1',
          name: 'Horizon Curd 400g',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 7000,
          sellingPricePaise: 7000,
          reorderLevel: 10,
          isPerishable: true,
          defaultSupplierId: sup.supplier.id,
        }),
      })
    ).json();

    // Batch expires in 10 days (outside 7d horizon, inside 14d horizon), received 30 days ago.
    // Sales = 30 in 30d (1/day) -> sells 10 in 10d -> 5 unsold out of 15 -> usable = 10 (>= leadTimeDemand 2).
    const nowIso = new Date().toISOString();
    await dbClient.execute({
      sql: `INSERT INTO batches (
        id, store_id, product_id, supplier_id, purchase_item_id, batch_code,
        received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 'HOR-B1', ?, ?, 5000, 45, 15, 'active', 0, ?, ?);`,
      args: [
        'b-hor-f1',
        storeFId,
        prod.product.id,
        sup.supplier.id,
        addDaysIso(todayIso, -30),
        addDaysIso(todayIso, 10),
        nowIso,
        nowIso,
      ],
    });
    await dbClient.execute({
      sql: `INSERT INTO sales (
        id, store_id, cashier_id, bill_number, sold_at, payment_method,
        subtotal_paise, discount_paise, total_paise, status, is_demo, created_at
      ) VALUES ('s-hor-f1', ?, NULL, 'HOR-BILL-1', ?, 'upi', 210000, 0, 210000, 'completed', 0, ?);`,
      args: [storeFId, `${addDaysIso(todayIso, -3)}T12:00:00.000Z`, nowIso],
    });
    await dbClient.execute({
      sql: `INSERT INTO sale_items (
        id, sale_id, product_id, batch_id, quantity, unit_price_paise, discount_paise, line_total_paise
      ) VALUES ('si-hor-f1', 's-hor-f1', ?, 'b-hor-f1', 30, 7000, 0, 210000);`,
      args: [prod.product.id],
    });

    const ov7 = await (
      await fetch(`${baseUrl}/api/intelligence/overview?lookbackDays=30&expiryHorizonDays=7`, {
        headers: { Cookie: cookieF },
      })
    ).json();
    const ov14 = await (
      await fetch(`${baseUrl}/api/intelligence/overview?lookbackDays=30&expiryHorizonDays=14`, {
        headers: { Cookie: cookieF },
      })
    ).json();

    assert.equal(ov7.expiryHorizonDays, 7);
    assert.equal(ov14.expiryHorizonDays, 14);

    // At 7d horizon: 10d batch is NOT flagged as expiry risk -> reorder IS recommended
    assert.equal(ov7.topExpiryRisks.length, 0);
    assert.ok(ov7.topReorderSuggestions.find((r) => r.productId === prod.product.id));
    assert.equal(ov7.skippedReorderReviews.length, 0);

    // At 14d horizon: 10d batch IS flagged as expiry risk -> reorder IS paused for manual review
    assert.equal(ov14.topExpiryRisks.length, 1);
    assert.equal(ov14.topExpiryRisks[0].projectedUnsoldQty, 5);
    assert.equal(ov14.topReorderSuggestions.find((r) => r.productId === prod.product.id), undefined);
    assert.ok(ov14.skippedReorderReviews.find((s) => s.productId === prod.product.id));
  });

  it('distinguishes applying a live clearance discount vs offline-only record and propagates across Products, POS, Expiry & Analytics', async () => {
    const todayIso = getTodayIsoDate('Asia/Kolkata');

    // Register isolated Store G
    const regG = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store G Discount',
        storeName: 'Store G Discount Audit',
        email: 'owner-g@discount.local',
        password: 'StoreGPassword123!',
      }),
    });
    assert.equal(regG.status, 201);
    const cookieG = regG.headers.get('set-cookie').split(';')[0];

    const sup = await (
      await fetch(`${baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieG },
        body: JSON.stringify({ name: 'Milk Co', leadTimeDays: 1 }),
      })
    ).json();
    const prod = await (
      await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieG },
        body: JSON.stringify({
          sku: 'DISC-MLK-1',
          name: 'Clearance Milk 500ml',
          category: 'Dairy',
          unit: 'pack',
          mrpPaise: 3000,
          sellingPricePaise: 3000, // ₹30
          reorderLevel: 5,
          isPerishable: true,
          defaultSupplierId: sup.supplier.id,
        }),
      })
    ).json();

    await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        supplierId: sup.supplier.id,
        purchasedAt: todayIso,
        items: [
          {
            productId: prod.product.id,
            batchCode: 'DISC-B1',
            expiryDate: addDaysIso(todayIso, 2),
            quantity: 10,
            unitCostPaise: 2500, // cost floor ₹25 -> 16% max loss-free off ₹30
          },
        ],
      }),
    });

    // Generate expiry_risk alert
    await fetch(`${baseUrl}/api/alerts/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({ lookbackDays: 30, expiryHorizonDays: 14 }),
    });
    const alertList = await (
      await fetch(`${baseUrl}/api/alerts?status=open&alertType=expiry_risk`, {
        headers: { Cookie: cookieG },
      })
    ).json();
    assert.equal(alertList.items.length, 1);
    const alertId = alertList.items[0].id;

    // 1. Guard: price >= current selling price (400)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookieG },
          body: JSON.stringify({
            actionType: 'marked_discount',
            applyDiscount: true,
            discountedPricePaise: 3000,
          }),
        })
      ).status,
      400
    );

    // 2. Guard: below batch cost floor (₹20 < ₹25) rejected unless allowBelowCost=true
    const belowRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        actionType: 'marked_discount',
        applyDiscount: true,
        discountedPricePaise: 2000,
      }),
    });
    assert.equal(belowRes.status, 400);
    assert.equal((await belowRes.json()).error.code, 'BELOW_COST_FLOOR');

    // 3. Apply REAL clearance discount ₹30 -> ₹26 (keep alert acknowledged!)
    const applyRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        actionType: 'marked_discount',
        applyDiscount: true,
        discountedPricePaise: 2600,
        resolveAlert: false,
        notes: 'Front-shelf clearance',
      }),
    });
    assert.equal(applyRes.status, 200);
    const applyBody = await applyRes.json();
    assert.equal(applyBody.alert.status, 'acknowledged');
    assert.equal(applyBody.alert.metricsSnapshot.discountApplied.applied, true);
    assert.equal(applyBody.alert.metricsSnapshot.discountApplied.previousPricePaise, 3000);
    assert.equal(applyBody.alert.metricsSnapshot.discountApplied.newPricePaise, 2600);
    assert.equal(applyBody.product.sellingPricePaise, 2600);
    assert.match(applyBody.actions[0].notes, /₹30\.00 → ₹26\.00/);

    // Verify Products reflects ₹26.00
    const prodAfter = await (
      await fetch(`${baseUrl}/api/products/${prod.product.id}`, { headers: { Cookie: cookieG } })
    ).json();
    assert.equal(prodAfter.product.sellingPricePaise, 2600);

    // Verify POS catalog reflects ₹26.00
    const posCatalog = await (
      await fetch(`${baseUrl}/api/sales/catalog?search=DISC-MLK-1`, { headers: { Cookie: cookieG } })
    ).json();
    assert.equal(posCatalog.items[0].sellingPricePaise, 2600);

    // Verify Expiry Intelligence updates maxDiscountPctWithoutLoss from 16% -> 3% (floor((2600-2500)/2600*100))
    const expAfter = await (
      await fetch(`${baseUrl}/api/intelligence/expiry`, { headers: { Cookie: cookieG } })
    ).json();
    assert.equal(expAfter.items[0].sellingPricePaise, 2600);
    assert.equal(expAfter.items[0].maxDiscountPctWithoutLoss, 3);

    // Verify POS sale charges ₹26.00 and Sales Analytics records ₹26 net, ₹25 COGS, ₹1 gross profit
    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        paymentMethod: 'cash',
        items: [{ productId: prod.product.id, quantity: 1 }],
      }),
    });
    assert.equal(saleRes.status, 201);
    const saleBody = await saleRes.json();
    assert.equal(saleBody.sale.totalPaise, 2600);

    const anOv = await (
      await fetch(`${baseUrl}/api/analytics/overview?range=7d`, { headers: { Cookie: cookieG } })
    ).json();
    assert.equal(anOv.kpis.netSalesPaise, 2600);
    assert.equal(anOv.kpis.cogsPaise, 2500);
    assert.equal(anOv.kpis.grossProfitPaise, 100);

    // 4. Offline-only record does NOT alter live catalog selling price
    const offlineRes = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        actionType: 'marked_discount',
        applyDiscount: false,
        notes: 'Handled manual sticker offline',
      }),
    });
    assert.equal(offlineRes.status, 200);
    const offlineBody = await offlineRes.json();
    assert.equal(offlineBody.alert.status, 'resolved');
    assert.equal(offlineBody.alert.metricsSnapshot.discountApplied.applied, false);
    assert.match(offlineBody.actions[0].notes, /Recorded offline — catalog selling price unchanged/);

    const prodUnchanged = await (
      await fetch(`${baseUrl}/api/products/${prod.product.id}`, { headers: { Cookie: cookieG } })
    ).json();
    assert.equal(prodUnchanged.product.sellingPricePaise, 2600);

    // 5. Reject applyDiscount on non-expiry alert (create a low_stock or test expired)
    const expAlertAction = await fetch(`${baseUrl}/api/alerts/${alertId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieG },
      body: JSON.stringify({
        actionType: 'marked_discount',
        applyDiscount: true,
        discountedPricePaise: 2500,
      }),
    });
    assert.equal(expAlertAction.status, 409); // already resolved!
  });
});
