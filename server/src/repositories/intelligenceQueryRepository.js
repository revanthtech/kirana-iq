import { roundQty } from '../utils/date.js';

/**
 * Fetches store-scoped raw facts required by the deterministic intelligence engine:
 * active products + supplier lead times, batches with remaining_qty > 0,
 * completed sales volume inside lookback window, and stockout_events missed demand.
 */
export async function fetchStoreIntelligenceFacts(db, storeId, windowStartIso) {
  const [productsRes, batchesRes, salesRes, stockoutsRes] = await Promise.all([
    db.execute({
      sql: `SELECT
        p.id, p.sku, p.name, p.category, p.unit,
        p.mrp_paise, p.selling_price_paise, p.reorder_level, p.is_perishable,
        s.id AS supplier_id, s.name AS supplier_name, COALESCE(s.lead_time_days, 2) AS lead_time_days
      FROM products p
      LEFT JOIN suppliers s ON s.id = p.default_supplier_id AND s.store_id = p.store_id
      WHERE p.store_id = ? AND p.is_active = 1;`,
      args: [storeId],
    }),
    db.execute({
      sql: `SELECT
        b.id, b.product_id, b.batch_code, b.received_date, b.expiry_date,
        b.unit_cost_paise, b.initial_qty, b.remaining_qty, b.status
      FROM batches b
      INNER JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
      WHERE b.store_id = ? AND b.remaining_qty > 0;`,
      args: [storeId],
    }),
    db.execute({
      sql: `SELECT
        si.product_id,
        COALESCE(SUM(si.quantity), 0) AS sold_qty
      FROM sale_items si
      INNER JOIN sales s ON s.id = si.sale_id AND s.store_id = ?
      WHERE s.status = 'completed'
        AND s.sold_at >= ?
      GROUP BY si.product_id;`,
      args: [storeId, windowStartIso],
    }),
    db.execute({
      sql: `SELECT
        se.product_id,
        COUNT(*) AS event_count,
        COALESCE(SUM(MAX(0, COALESCE(se.requested_qty, 1) - se.fulfilled_qty)), 0) AS missed_qty
      FROM stockout_events se
      WHERE se.store_id = ?
        AND se.observed_at >= ?
      GROUP BY se.product_id;`,
      args: [storeId, windowStartIso],
    }),
  ]);

  const products = productsRes.rows.map((r) => ({
    id: String(r.id),
    sku: String(r.sku),
    name: String(r.name),
    category: String(r.category),
    unit: String(r.unit),
    mrpPaise: Number(r.mrp_paise),
    sellingPricePaise: Number(r.selling_price_paise),
    reorderLevel: roundQty(r.reorder_level),
    isPerishable: Number(r.is_perishable) === 1,
    supplierId: r.supplier_id ? String(r.supplier_id) : null,
    supplierName: r.supplier_name ? String(r.supplier_name) : null,
    leadTimeDays: Number(r.lead_time_days ?? 2),
  }));

  const batches = batchesRes.rows.map((r) => ({
    id: String(r.id),
    productId: String(r.product_id),
    batchCode: String(r.batch_code),
    receivedDate: String(r.received_date),
    expiryDate: r.expiry_date ? String(r.expiry_date) : null,
    unitCostPaise: Number(r.unit_cost_paise),
    initialQty: roundQty(r.initial_qty),
    remainingQty: roundQty(r.remaining_qty),
    status: String(r.status),
  }));

  const salesByProduct = new Map(
    salesRes.rows.map((r) => [String(r.product_id), roundQty(r.sold_qty)])
  );

  const stockoutsByProduct = new Map(
    stockoutsRes.rows.map((r) => [
      String(r.product_id),
      { eventCount: Number(r.event_count), missedQty: roundQty(r.missed_qty) },
    ])
  );

  return { products, batches, salesByProduct, stockoutsByProduct };
}
