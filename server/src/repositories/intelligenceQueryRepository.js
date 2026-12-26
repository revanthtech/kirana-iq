import { roundQty } from '../utils/date.js';

/**
 * Fetches store-scoped raw facts required by the deterministic intelligence engine:
 * - Active products AND archived products that still carry remaining batch stock
 * - Remaining batches sorted in strict FEFO order (expiry_date ASC NULLS LAST, received_date ASC)
 * - Latest deterministic batch purchase cost per product (including depleted batches)
 * - Earliest observation date per product (from batch receipt or sale history)
 * - Completed sales volume strictly inside [windowStartIso, windowEndIso]
 * - Stockout observations strictly separating unquantified shelf-empty sightings from confirmed missed qty
 */
export async function fetchStoreIntelligenceFacts(
  db,
  storeId,
  windowStartIso,
  windowEndIso
) {
  const [productsRes, batchesRes, latestCostsRes, earliestObsRes, salesRes, stockoutsRes] =
    await Promise.all([
      db.execute({
        sql: `SELECT
          p.id, p.sku, p.name, p.category, p.unit,
          p.mrp_paise, p.selling_price_paise, p.reorder_level, p.is_perishable,
          p.is_active, p.created_at,
          s.id AS supplier_id, s.name AS supplier_name, COALESCE(s.lead_time_days, 2) AS lead_time_days
        FROM products p
        LEFT JOIN suppliers s ON s.id = p.default_supplier_id AND s.store_id = p.store_id
        WHERE p.store_id = ?
          AND (
            p.is_active = 1
            OR EXISTS (
              SELECT 1 FROM batches b
              WHERE b.store_id = p.store_id
                AND b.product_id = p.id
                AND b.remaining_qty > 0
            )
          );`,
        args: [storeId],
      }),
      db.execute({
        sql: `SELECT
          b.id, b.product_id, b.batch_code, b.received_date, b.expiry_date,
          b.unit_cost_paise, b.initial_qty, b.remaining_qty, b.status, b.created_at
        FROM batches b
        INNER JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
        WHERE b.store_id = ? AND b.remaining_qty > 0
        ORDER BY
          b.product_id ASC,
          CASE WHEN b.expiry_date IS NULL THEN 1 ELSE 0 END ASC,
          b.expiry_date ASC,
          b.received_date ASC,
          b.created_at ASC,
          b.id ASC;`,
        args: [storeId],
      }),
      db.execute({
        sql: `SELECT
          b.product_id, b.batch_code, b.unit_cost_paise, b.received_date, b.created_at, b.id
        FROM batches b
        WHERE b.store_id = ?
        ORDER BY b.received_date DESC, b.created_at DESC, b.id DESC;`,
        args: [storeId],
      }),
      db.execute({
        sql: `SELECT
          product_id,
          MIN(first_date) AS first_observed_date
        FROM (
          SELECT b.product_id, MIN(b.received_date) AS first_date
          FROM batches b
          WHERE b.store_id = ?
          GROUP BY b.product_id
          UNION ALL
          SELECT si.product_id, MIN(SUBSTR(s.sold_at, 1, 10)) AS first_date
          FROM sale_items si
          INNER JOIN sales s ON s.id = si.sale_id AND s.store_id = ?
          WHERE s.status = 'completed'
          GROUP BY si.product_id
        )
        GROUP BY product_id;`,
        args: [storeId, storeId],
      }),
      db.execute({
        sql: `SELECT
          si.product_id,
          COALESCE(SUM(si.quantity), 0) AS sold_qty
        FROM sale_items si
        INNER JOIN sales s ON s.id = si.sale_id AND s.store_id = ?
        WHERE s.status = 'completed'
          AND s.sold_at >= ?
          AND s.sold_at <= ?
        GROUP BY si.product_id;`,
        args: [storeId, windowStartIso, windowEndIso],
      }),
      db.execute({
        sql: `SELECT
          se.product_id,
          COUNT(*) AS event_count,
          SUM(CASE WHEN se.event_type = 'shelf_empty' AND se.requested_qty IS NULL THEN 1 ELSE 0 END) AS shelf_empty_observation_count,
          SUM(CASE WHEN se.requested_qty IS NULL THEN 1 ELSE 0 END) AS unquantified_event_count,
          SUM(CASE WHEN se.requested_qty IS NOT NULL THEN 1 ELSE 0 END) AS quantified_request_count,
          COALESCE(SUM(
            CASE
              WHEN se.requested_qty IS NOT NULL THEN MAX(0, se.requested_qty - se.fulfilled_qty)
              ELSE 0
            END
          ), 0) AS confirmed_missed_qty
        FROM stockout_events se
        WHERE se.store_id = ?
          AND se.observed_at >= ?
          AND se.observed_at <= ?
        GROUP BY se.product_id;`,
        args: [storeId, windowStartIso, windowEndIso],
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
    isActive: Number(r.is_active) === 1,
    createdAt: String(r.created_at),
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
    createdAt: String(r.created_at),
  }));

  const latestBatchCostByProduct = new Map();
  for (const r of latestCostsRes.rows) {
    const pid = String(r.product_id);
    if (!latestBatchCostByProduct.has(pid)) {
      latestBatchCostByProduct.set(pid, {
        unitCostPaise: Number(r.unit_cost_paise),
        batchCode: String(r.batch_code),
        receivedDate: String(r.received_date),
      });
    }
  }

  const observationStartByProduct = new Map();
  for (const r of earliestObsRes.rows) {
    if (r.first_observed_date) {
      observationStartByProduct.set(String(r.product_id), String(r.first_observed_date));
    }
  }

  const salesByProduct = new Map(
    salesRes.rows.map((r) => [String(r.product_id), roundQty(r.sold_qty)])
  );

  const stockoutsByProduct = new Map(
    stockoutsRes.rows.map((r) => [
      String(r.product_id),
      {
        eventCount: Number(r.event_count),
        shelfEmptyObservationCount: Number(r.shelf_empty_observation_count || 0),
        unquantifiedEventCount: Number(r.unquantified_event_count || 0),
        quantifiedRequestCount: Number(r.quantified_request_count || 0),
        confirmedMissedQty: roundQty(r.confirmed_missed_qty || 0),
      },
    ])
  );

  return {
    products,
    batches,
    latestBatchCostByProduct,
    observationStartByProduct,
    salesByProduct,
    stockoutsByProduct,
  };
}
