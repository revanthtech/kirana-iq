import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbClient, enableForeignKeys } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { createApp } from '../src/app.js';
import { getTodayIsoDate } from '../src/utils/date.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import {
  allocateBillDiscountsHamilton,
  toStoreLocalDate,
} from '../src/services/analyticsService.js';

function addDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe('KiranaIQ Phase 7 Business Analytics, Batch COGS & Barcode Lookup', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let storeACookie;
  let storeBCookie;
  let prodDairyId;
  let prodSnackId;
  let supplierId;
  const todayIso = getTodayIsoDate('Asia/Kolkata');

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-analytics-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'analytics.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);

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

    // Register Store A (with real transactions) and Store B (empty store for isolation & empty tests)
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Analytics Owner A',
        storeName: 'Store A Analytics',
        email: 'owner-a@analytics.local',
        password: 'AnalyticsPass123!',
      }),
    });
    assert.equal(regA.status, 201);
    storeACookie = regA.headers.get('set-cookie').split(';')[0];

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Analytics Owner B',
        storeName: 'Store B Empty',
        email: 'owner-b@analytics.local',
        password: 'AnalyticsPass123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];

    // Setup supplier & 2 products in Store A
    const supRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({ name: 'Prime Distributor', leadTimeDays: 2 }),
    });
    supplierId = (await supRes.json()).supplier.id;

    const p1Res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'AN-DAIRY-1',
        barcode: '8907777000011',
        name: 'Fresh Paneer 200g',
        category: 'Dairy',
        unit: 'pack',
        mrpPaise: 11000,
        sellingPricePaise: 10000, // ₹100
        reorderLevel: 3,
        isPerishable: true,
        defaultSupplierId: supplierId,
      }),
    });
    prodDairyId = (await p1Res.json()).product.id;

    const p2Res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        sku: 'AN-SNACK-1',
        barcode: '8907777000022',
        name: 'Roasted Peanuts',
        category: 'Snacks',
        unit: 'pack',
        mrpPaise: 5500,
        sellingPricePaise: 5000, // ₹50
        reorderLevel: 2,
        isPerishable: false,
        defaultSupplierId: supplierId,
      }),
    });
    prodSnackId = (await p2Res.json()).product.id;

    // Receive ONE purchase with 3 batch lines (2 batches for Dairy with DIFFERENT unit costs, 1 for Snack)
    // Dairy B1: 2 units @ ₹40 (4000), exp +3d
    // Dairy B2: 4 units @ ₹55 (5500), exp +10d
    // Snack B1: 4 units @ ₹30 (3000), no expiry
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        supplierId,
        purchasedAt: todayIso,
        invoiceNumber: 'INV-AN-1',
        items: [
          {
            productId: prodDairyId,
            batchCode: 'D-COST-40',
            expiryDate: addDaysIso(todayIso, 3),
            quantity: 2,
            unitCostPaise: 4000,
          },
          {
            productId: prodDairyId,
            batchCode: 'D-COST-55',
            expiryDate: addDaysIso(todayIso, 10),
            quantity: 4,
            unitCostPaise: 5500,
          },
          {
            productId: prodSnackId,
            batchCode: 'S-COST-30',
            quantity: 4,
            unitCostPaise: 3000,
          },
        ],
      }),
    });
    assert.equal(purRes.status, 201);

    // Also add 1 expired Dairy batch & 1 quarantined Snack batch via direct DB insert (testing exclusion)
    const now = new Date().toISOString();
    const { store } = await (
      await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: storeACookie } })
    ).json();

    await dbClient.execute({
      sql: `INSERT INTO batches (
        id, store_id, product_id, supplier_id, purchase_item_id, batch_code,
        received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 'D-EXPIRED', ?, ?, 4500, 2, 2, 'active', 0, ?, ?);`,
      args: ['b-an-exp', store.id, prodDairyId, supplierId, addDaysIso(todayIso, -10), addDaysIso(todayIso, -1), now, now],
    });
    await dbClient.execute({
      sql: `INSERT INTO batches (
        id, store_id, product_id, supplier_id, purchase_item_id, batch_code,
        received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty, status,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 'S-QUAR', ?, NULL, 3000, 3, 3, 'quarantined', 0, ?, ?);`,
      args: ['b-an-quar', store.id, prodSnackId, supplierId, todayIso, now, now],
    });

    // Write off 1 unit of the expired batch -> expiry_writeoff movement (cost = ₹45 = 4500 paise)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/inventory/batches/b-an-exp/adjust`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({
            movementType: 'expiry_writeoff',
            quantityDelta: -1,
            reason: 'Expired before sale',
          }),
        })
      ).status,
      200
    );

    // Complete 1 POS sale splitting across Dairy B1 (2 @ ₹40) + B2 (1 @ ₹55) AND Snack (2 @ ₹30)
    // Subtotal = (3 × ₹100) + (2 × ₹50) = ₹300 + ₹100 = ₹400 (40000 paise)
    // Bill discount = ₹40 (4000 paise) -> Net = ₹360 (36000 paise)
    // Exact proportional discount:
    //   Dairy gross 30000 (75%): disc 3000 -> net 27000
    //   Snack gross 10000 (25%): disc 1000 -> net 9000
    // Exact batch COGS:
    //   Dairy: 2×4000 + 1×5500 = 13500 -> gross profit 27000 - 13500 = 13500 (50.0% margin)
    //   Snack: 2×3000 = 6000 -> gross profit 9000 - 6000 = 3000 (33.3% margin)
    //   Total COGS = 19500 -> Total gross profit = 16500 (45.8% margin)
    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        paymentMethod: 'upi',
        discountPaise: 4000,
        items: [
          { productId: prodDairyId, quantity: 3 },
          { productId: prodSnackId, quantity: 2 },
        ],
      }),
    });
    assert.equal(saleRes.status, 201);

    // Log 1 confirmed customer_request (5 units) + 1 unquantified shelf_empty for Dairy
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({
            productId: prodDairyId,
            eventType: 'customer_request',
            requestedQty: 5,
            fulfilledQty: 0,
          }),
        })
      ).status,
      201
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/stockouts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
          body: JSON.stringify({
            productId: prodDairyId,
            eventType: 'shelf_empty',
          }),
        })
      ).status,
      201
    );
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

  it('allocates bill-level discounts using exact Hamilton largest-remainder method (zero rounding drift)', () => {
    // 3 equal ₹100 lines with 100 paise (₹1.00) bill discount -> 34, 33, 33 paise
    const equalLines = allocateBillDiscountsHamilton([
      { id: 'l1', quantity: 1, lineTotalPaise: 10000, lineDiscountPaise: 0, billSubtotalPaise: 30000, billDiscountPaise: 100, unitCostPaise: 6000 },
      { id: 'l2', quantity: 1, lineTotalPaise: 10000, lineDiscountPaise: 0, billSubtotalPaise: 30000, billDiscountPaise: 100, unitCostPaise: 6000 },
      { id: 'l3', quantity: 1, lineTotalPaise: 10000, lineDiscountPaise: 0, billSubtotalPaise: 30000, billDiscountPaise: 100, unitCostPaise: 6000 },
    ]);
    assert.deepEqual(equalLines.map((l) => l.allocatedDiscountPaise), [34, 33, 33]);
    assert.equal(equalLines.reduce((s, l) => s + l.allocatedDiscountPaise, 0), 100);
    assert.equal(equalLines.reduce((s, l) => s + l.netSalesPaise, 0), 29900);

    // Weighted ₹200 / ₹100 lines with ₹3.00 (300 paise) discount
    const weighted = allocateBillDiscountsHamilton([
      { id: 'a', quantity: 2, lineTotalPaise: 20000, lineDiscountPaise: 0, billSubtotalPaise: 30000, billDiscountPaise: 300, unitCostPaise: 7500 },
      { id: 'b', quantity: 1, lineTotalPaise: 10000, lineDiscountPaise: 0, billSubtotalPaise: 30000, billDiscountPaise: 300, unitCostPaise: 6000 },
    ]);
    assert.equal(weighted[0].allocatedDiscountPaise, 200);
    assert.equal(weighted[0].netSalesPaise, 19800);
    assert.equal(weighted[0].grossProfitPaise, 4800);
    assert.equal(weighted[1].allocatedDiscountPaise, 100);
    assert.equal(weighted[1].netSalesPaise, 9900);
    assert.equal(weighted[1].grossProfitPaise, 3900);
  });

  it('computes exact store-timezone local dates (late-night UTC rolls to next IST day)', () => {
    assert.equal(toStoreLocalDate('2026-12-25T19:00:00.000Z', 'Asia/Kolkata'), '2026-12-26');
    assert.equal(toStoreLocalDate('2026-12-25T18:29:59.000Z', 'Asia/Kolkata'), '2026-12-25');
  });

  it('matches hand-calculated KPIs, batch-level COGS, proportional discounts, and trend rollups', async () => {
    const ov = await (
      await fetch(`${baseUrl}/api/analytics/overview?range=7d`, {
        headers: { Cookie: storeACookie },
      })
    ).json();

    assert.equal(ov.kpis.grossSalesPaise, 40000);
    assert.equal(ov.kpis.discountsPaise, 4000);
    assert.equal(ov.kpis.netSalesPaise, 36000);
    assert.equal(ov.kpis.billCount, 1);
    assert.equal(ov.kpis.avgBillValuePaise, 36000);
    assert.equal(ov.kpis.unitsSold, 5);
    assert.equal(ov.kpis.cogsPaise, 19500);
    assert.equal(ov.kpis.grossProfitPaise, 16500);
    assert.equal(ov.kpis.grossMarginPct, 45.8);
    assert.equal(ov.kpis.costDataComplete, true);
    assert.equal(ov.kpis.profitBasis, 'gross_profit_before_tax_and_opex');
    // Previous period had zero sales -> deltas must be honest null, never Infinity
    assert.equal(ov.comparison.netSalesDeltaPct, null);

    // Daily, weekly, monthly buckets all reconcile cleanly to KPI totals
    for (const gran of ['daily', 'weekly', 'monthly']) {
      const series = ov.trends[gran];
      assert.equal(series.length, 1);
      assert.equal(series[0].netSalesPaise, 36000);
      assert.equal(series[0].grossProfitPaise, 16500);
      assert.equal(series[0].billCount, 1);
      assert.equal(series[0].avgBillValuePaise, 36000);
    }

    // Category-filtered overview must allocate proportional discount across WHOLE bill!
    const dairyOv = await (
      await fetch(`${baseUrl}/api/analytics/overview?range=7d&category=Dairy`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    assert.equal(dairyOv.kpis.grossSalesPaise, 30000);
    assert.equal(dairyOv.kpis.discountsPaise, 3000);
    assert.equal(dairyOv.kpis.netSalesPaise, 27000);
    assert.equal(dairyOv.kpis.cogsPaise, 13500);
    assert.equal(dairyOv.kpis.grossProfitPaise, 13500);
    assert.equal(dairyOv.kpis.grossMarginPct, 50);
  });

  it('computes accurate product/category rankings and drill-down analytics', async () => {
    const prodRes = await (
      await fetch(`${baseUrl}/api/analytics/products?range=30d`, {
        headers: { Cookie: storeACookie },
      })
    ).json();

    assert.equal(prodRes.topByRevenue[0].productId, prodDairyId);
    assert.equal(prodRes.topByRevenue[0].netSalesPaise, 27000);
    assert.equal(prodRes.topByProfit[0].grossProfitPaise, 13500);
    assert.equal(prodRes.topByQuantity[0].unitsSold, 3);
    assert.equal(prodRes.categories.length, 2);
    assert.equal(prodRes.categories[0].category, 'Dairy');
    assert.equal(prodRes.categories[0].revenueSharePct, 75);
    assert.equal(prodRes.categories[1].category, 'Snacks');
    assert.equal(prodRes.categories[1].revenueSharePct, 25);

    const dd = await (
      await fetch(`${baseUrl}/api/analytics/products/${prodDairyId}?range=30d`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    assert.equal(dd.summary.netSalesPaise, 27000);
    assert.equal(dd.summary.grossProfitPaise, 13500);
    assert.equal(dd.stockoutSummary.confirmedMissedQty, 5);
    assert.equal(dd.stockoutSummary.shelfEmptyObservationCount, 1);
    assert.ok(dd.batches.some((b) => b.isExpired));
  });

  it('excludes expired & quarantined stock from sellable valuation, avoids purchase join multiplication, and separates stockout estimates', async () => {
    const ops = await (
      await fetch(`${baseUrl}/api/analytics/operations?range=30d`, {
        headers: { Cookie: storeACookie },
      })
    ).json();

    // Remaining sellable stock:
    //   Dairy B2: 3 units @ ₹55 = 16500
    //   Snack B1: 2 units @ ₹30 = 6000
    //   Total sellable = 5 units, value = 22500 paise (₹225.00)
    // Excluded:
    //   Expired D-EXPIRED: 1 remaining @ ₹45 = 4500 paise
    //   Quarantined S-QUAR: 3 remaining @ ₹30 = 9000 paise
    assert.equal(ops.inventory.sellableQty, 5);
    assert.equal(ops.inventory.sellableValuePaise, 22500);
    assert.equal(ops.inventory.expiredQty, 1);
    assert.equal(ops.inventory.expiredValuePaise, 4500);
    assert.equal(ops.inventory.quarantinedQty, 3);
    assert.equal(ops.inventory.quarantinedValuePaise, 9000);
    assert.equal(ops.inventory.expiryWriteOffQty, 1);
    assert.equal(ops.inventory.expiryWriteOffValuePaise, 4500);

    // Purchasing: 1 received PO (no join multiplication across 3 items!)
    // Total spend = (2×4000) + (4×5500) + (4×3000) = 8000 + 22000 + 12000 = 42000 paise
    assert.equal(ops.purchasing.purchaseCount, 1);
    assert.equal(ops.purchasing.totalSpendPaise, 42000);
    assert.equal(ops.purchasing.totalQtyReceived, 10);
    assert.equal(ops.purchasing.bySupplier[0].spendSharePct, 100);

    // Stockouts strictly separate confirmed (5) vs shelf-empty obs (1) vs low-confidence estimate
    assert.equal(ops.stockouts.summary.totalEvents, 2);
    assert.equal(ops.stockouts.summary.confirmedMissedQty, 5);
    assert.equal(ops.stockouts.summary.shelfEmptyObservationCount, 1);
    assert.equal(ops.stockouts.summary.estimateConfidence, 'low');
    assert.ok(ops.stockouts.summary.estimatedMissedDemandQty > 0);
  });

  it('handles empty datasets, strict query validation, cross-store isolation, and unknown barcode lookups', async () => {
    // Unauth 401
    assert.equal((await fetch(`${baseUrl}/api/analytics/overview`)).status, 401);

    // Strict query validation (400)
    for (const qs of [
      'range=invalid',
      'range=custom',
      'range=custom&dateFrom=2026-12-20&dateTo=2026-12-10',
      'range=custom&dateFrom=2025-01-01&dateTo=2026-12-31',
      'granularity=hourly',
    ]) {
      assert.equal(
        (await fetch(`${baseUrl}/api/analytics/overview?${qs}`, { headers: { Cookie: storeACookie } })).status,
        400,
        `Expected 400 for ${qs}`
      );
    }

    // Empty store B returns safe zeros & nulls
    const bOv = await (
      await fetch(`${baseUrl}/api/analytics/overview?range=30d`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(bOv.kpis.netSalesPaise, 0);
    assert.equal(bOv.kpis.grossMarginPct, null);
    assert.equal(bOv.kpis.avgBillValuePaise, 0);
    assert.equal(bOv.trends.daily.length, 0);

    // Cross-store isolation on product drill-down
    assert.equal(
      (await fetch(`${baseUrl}/api/analytics/products/${prodDairyId}`, { headers: { Cookie: storeBCookie } })).status,
      404
    );

    // Barcode lookup: exact match returns Dairy first with expired batch excluded from sellableQty
    const hit = await (
      await fetch(`${baseUrl}/api/sales/catalog?search=8907777000011`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    assert.equal(hit.items.length, 1);
    assert.equal(hit.items[0].id, prodDairyId);
    assert.equal(hit.items[0].sellableQty, 3); // expired batch excluded!

    // Unknown barcode returns empty array (never fabricates a registered item)
    const miss = await (
      await fetch(`${baseUrl}/api/sales/catalog?search=9999999999999`, {
        headers: { Cookie: storeACookie },
      })
    ).json();
    assert.equal(miss.items.length, 0);
  });
});
