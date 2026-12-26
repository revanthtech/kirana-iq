import { roundQty } from '../utils/date.js';

export async function fetchStoreCategories(db, storeId) {
  const res = await db.execute({
    sql: 'SELECT DISTINCT category FROM products WHERE store_id = ? ORDER BY category ASC;',
    args: [storeId],
  });
  return res.rows.map((r) => String(r.category));
}

export async function fetchSalesHeadersInRange(db, storeId, startIso, endIso) {
  const res = await db.execute({
    sql: `SELECT
      s.id, s.sold_at, s.subtotal_paise, s.discount_paise, s.total_paise, s.payment_method
    FROM sales s
    WHERE s.store_id = ?
      AND s.status = 'completed'
      AND s.sold_at >= ?
      AND s.sold_at <= ?
    ORDER BY s.sold_at ASC, s.id ASC;`,
    args: [storeId, startIso, endIso],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    soldAt: String(r.sold_at),
    subtotalPaise: Number(r.subtotal_paise),
    discountPaise: Number(r.discount_paise),
    totalPaise: Number(r.total_paise),
    paymentMethod: String(r.payment_method),
  }));
}

/**
 * Fetches ALL line items for completed sales in the window (regardless of category filter)
 * so bill-level discounts are allocated proportionally across the ENTIRE bill
 * before filtering analytics by category — guaranteeing penny-accurate net sales.
 */
export async function fetchSaleLinesInRange(db, storeId, startIso, endIso) {
  const res = await db.execute({
    sql: `SELECT
      si.id, si.sale_id, si.product_id, si.batch_id, si.quantity,
      si.unit_price_paise, si.discount_paise AS line_discount_paise, si.line_total_paise,
      s.sold_at, s.subtotal_paise AS bill_subtotal_paise,
      s.discount_paise AS bill_discount_paise, s.total_paise AS bill_total_paise,
      p.name AS product_name, p.sku AS product_sku, p.category, p.unit AS product_unit,
      p.is_active AS product_is_active,
      b.unit_cost_paise
    FROM sale_items si
    INNER JOIN sales s ON s.id = si.sale_id AND s.store_id = ?
    INNER JOIN products p ON p.id = si.product_id AND p.store_id = s.store_id
    LEFT JOIN batches b ON b.id = si.batch_id AND b.store_id = s.store_id
    WHERE s.status = 'completed'
      AND s.sold_at >= ?
      AND s.sold_at <= ?
    ORDER BY si.sale_id ASC, si.id ASC;`,
    args: [storeId, startIso, endIso],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    saleId: String(r.sale_id),
    productId: String(r.product_id),
    batchId: String(r.batch_id),
    quantity: roundQty(r.quantity),
    unitPricePaise: Number(r.unit_price_paise),
    lineDiscountPaise: Number(r.line_discount_paise || 0),
    lineTotalPaise: Number(r.line_total_paise),
    soldAt: String(r.sold_at),
    billSubtotalPaise: Number(r.bill_subtotal_paise),
    billDiscountPaise: Number(r.bill_discount_paise),
    billTotalPaise: Number(r.bill_total_paise),
    productName: String(r.product_name),
    productSku: String(r.product_sku),
    category: String(r.category),
    productUnit: String(r.product_unit),
    productIsActive: Number(r.product_is_active) === 1,
    unitCostPaise:
      r.unit_cost_paise === null || r.unit_cost_paise === undefined
        ? null
        : Number(r.unit_cost_paise),
  }));
}

export async function fetchInventoryValuationSummary(db, storeId, todayIso, category = '') {
  const conditions = ['b.store_id = ?'];
  const args = [
    todayIso, todayIso,
    todayIso, todayIso,
    todayIso, todayIso,
    storeId,
  ];

  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }

  const res = await db.execute({
    sql: `SELECT
      COALESCE(SUM(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN b.remaining_qty ELSE 0 END), 0) AS sellable_qty,
      COALESCE(SUM(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN ROUND(b.remaining_qty * b.unit_cost_paise) ELSE 0 END), 0) AS sellable_value_paise,
      COALESCE(SUM(CASE
        WHEN b.remaining_qty > 0 AND (b.status = 'expired' OR (b.expiry_date IS NOT NULL AND b.expiry_date < ?))
        THEN b.remaining_qty ELSE 0 END), 0) AS expired_qty,
      COALESCE(SUM(CASE
        WHEN b.remaining_qty > 0 AND (b.status = 'expired' OR (b.expiry_date IS NOT NULL AND b.expiry_date < ?))
        THEN ROUND(b.remaining_qty * b.unit_cost_paise) ELSE 0 END), 0) AS expired_value_paise,
      COALESCE(SUM(CASE
        WHEN b.status = 'quarantined' AND b.remaining_qty > 0
        THEN b.remaining_qty ELSE 0 END), 0) AS quarantined_qty,
      COALESCE(SUM(CASE
        WHEN b.status = 'quarantined' AND b.remaining_qty > 0
        THEN ROUND(b.remaining_qty * b.unit_cost_paise) ELSE 0 END), 0) AS quarantined_value_paise,
      COUNT(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN 1 END) AS sellable_batch_count,
      COUNT(CASE
        WHEN b.remaining_qty > 0 AND (b.status = 'expired' OR (b.expiry_date IS NOT NULL AND b.expiry_date < ?))
        THEN 1 END) AS expired_batch_count
    FROM batches b
    INNER JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
    WHERE ${conditions.join(' AND ')};`,
    args,
  });

  const row = res.rows[0] || {};
  return {
    sellableQty: roundQty(row.sellable_qty || 0),
    sellableValuePaise: Number(row.sellable_value_paise || 0),
    expiredQty: roundQty(row.expired_qty || 0),
    expiredValuePaise: Number(row.expired_value_paise || 0),
    quarantinedQty: roundQty(row.quarantined_qty || 0),
    quarantinedValuePaise: Number(row.quarantined_value_paise || 0),
    sellableBatchCount: Number(row.sellable_batch_count || 0),
    expiredBatchCount: Number(row.expired_batch_count || 0),
  };
}

export async function fetchStockMovementsInRange(db, storeId, startIso, endIso, category = '') {
  const conditions = [
    'sm.store_id = ?',
    'sm.created_at >= ?',
    'sm.created_at <= ?',
  ];
  const args = [storeId, startIso, endIso];

  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }

  const res = await db.execute({
    sql: `SELECT
      sm.movement_type,
      sm.quantity_delta,
      sm.created_at,
      b.unit_cost_paise
    FROM stock_movements sm
    INNER JOIN products p ON p.id = sm.product_id AND p.store_id = sm.store_id
    LEFT JOIN batches b ON b.id = sm.batch_id AND b.store_id = sm.store_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY sm.created_at ASC;`,
    args,
  });

  return res.rows.map((r) => ({
    movementType: String(r.movement_type),
    quantityDelta: roundQty(r.quantity_delta),
    createdAt: String(r.created_at),
    unitCostPaise:
      r.unit_cost_paise === null || r.unit_cost_paise === undefined
        ? null
        : Number(r.unit_cost_paise),
  }));
}

export async function fetchPurchaseHeadersInRange(db, storeId, startDateIso, endDateIso) {
  const res = await db.execute({
    sql: `SELECT
      po.id, po.supplier_id, po.purchased_at, po.total_cost_paise,
      s.name AS supplier_name, s.lead_time_days
    FROM purchases po
    INNER JOIN suppliers s ON s.id = po.supplier_id AND s.store_id = po.store_id
    WHERE po.store_id = ?
      AND po.status = 'received'
      AND SUBSTR(po.purchased_at, 1, 10) >= ?
      AND SUBSTR(po.purchased_at, 1, 10) <= ?
    ORDER BY po.purchased_at ASC, po.id ASC;`,
    args: [storeId, startDateIso, endDateIso],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    supplierId: String(r.supplier_id),
    supplierName: String(r.supplier_name),
    leadTimeDays: Number(r.lead_time_days ?? 2),
    purchasedAt: String(r.purchased_at).slice(0, 10),
    totalCostPaise: Number(r.total_cost_paise),
  }));
}

export async function fetchPurchaseItemsInRange(
  db,
  storeId,
  startDateIso,
  endDateIso,
  category = ''
) {
  const conditions = [
    'po.store_id = ?',
    "po.status = 'received'",
    'SUBSTR(po.purchased_at, 1, 10) >= ?',
    'SUBSTR(po.purchased_at, 1, 10) <= ?',
  ];
  const args = [storeId, startDateIso, endDateIso];

  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }

  const res = await db.execute({
    sql: `SELECT
      pi.purchase_id, pi.product_id, pi.quantity, pi.unit_cost_paise, pi.line_total_paise,
      SUBSTR(po.purchased_at, 1, 10) AS purchased_date,
      po.supplier_id,
      s.name AS supplier_name,
      s.lead_time_days,
      p.name AS product_name, p.sku AS product_sku, p.category, p.unit AS product_unit
    FROM purchase_items pi
    INNER JOIN purchases po ON po.id = pi.purchase_id AND po.store_id = ?
    INNER JOIN suppliers s ON s.id = po.supplier_id AND s.store_id = po.store_id
    INNER JOIN products p ON p.id = pi.product_id AND p.store_id = po.store_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY purchased_date ASC;`,
    args: [storeId, ...args],
  });

  return res.rows.map((r) => ({
    purchaseId: String(r.purchase_id),
    productId: String(r.product_id),
    productName: String(r.product_name),
    productSku: String(r.product_sku),
    category: String(r.category),
    productUnit: String(r.product_unit),
    supplierId: String(r.supplier_id),
    supplierName: String(r.supplier_name),
    leadTimeDays: Number(r.lead_time_days ?? 2),
    purchasedDate: String(r.purchased_date),
    quantity: roundQty(r.quantity),
    unitCostPaise: Number(r.unit_cost_paise),
    lineTotalPaise: Number(r.line_total_paise),
  }));
}

export async function fetchStockoutEventsInRange(db, storeId, startIso, endIso, category = '') {
  const conditions = ['se.store_id = ?', 'se.observed_at >= ?', 'se.observed_at <= ?'];
  const args = [storeId, startIso, endIso];

  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }

  const res = await db.execute({
    sql: `SELECT
      se.product_id, se.event_type, se.requested_qty, se.fulfilled_qty, se.observed_at,
      p.name AS product_name, p.sku AS product_sku, p.category, p.unit AS product_unit
    FROM stockout_events se
    INNER JOIN products p ON p.id = se.product_id AND p.store_id = se.store_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY se.observed_at ASC;`,
    args,
  });

  return res.rows.map((r) => ({
    productId: String(r.product_id),
    productName: String(r.product_name),
    productSku: String(r.product_sku),
    category: String(r.category),
    productUnit: String(r.product_unit),
    eventType: String(r.event_type),
    requestedQty:
      r.requested_qty === null || r.requested_qty === undefined
        ? null
        : roundQty(r.requested_qty),
    fulfilledQty: roundQty(r.fulfilled_qty),
    observedAt: String(r.observed_at),
  }));
}

export async function fetchProductBatchesForDrilldown(db, storeId, productId) {
  const res = await db.execute({
    sql: `SELECT
      id, batch_code, received_date, expiry_date, unit_cost_paise,
      initial_qty, remaining_qty, status
    FROM batches
    WHERE store_id = ? AND product_id = ? AND remaining_qty > 0
    ORDER BY
      CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END ASC,
      expiry_date ASC,
      received_date ASC;`,
    args: [storeId, productId],
  });

  return res.rows.map((r) => ({
    id: String(r.id),
    batchCode: String(r.batch_code),
    receivedDate: String(r.received_date),
    expiryDate: r.expiry_date ? String(r.expiry_date) : null,
    unitCostPaise: Number(r.unit_cost_paise),
    initialQty: roundQty(r.initial_qty),
    remainingQty: roundQty(r.remaining_qty),
    status: String(r.status),
  }));
}
