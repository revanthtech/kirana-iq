function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function mapBatchRow(row, todayIso) {
  if (!row) return null;
  const expiryDate =
    row.expiry_date === null || row.expiry_date === undefined ? null : String(row.expiry_date);
  const status = String(row.status);
  const remainingQty = roundQty(row.remaining_qty);
  const isExpiredByDate = Boolean(expiryDate && expiryDate < todayIso);
  const isExpired = status === 'expired' || (isExpiredByDate && remainingQty > 0);
  const isSellable = status === 'active' && remainingQty > 0 && !isExpiredByDate;

  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    productIsActive:
      row.product_is_active === null || row.product_is_active === undefined
        ? null
        : Number(row.product_is_active) === 1,
    supplierId: row.supplier_id ? String(row.supplier_id) : null,
    supplierName: row.supplier_name ? String(row.supplier_name) : null,
    purchaseItemId: row.purchase_item_id ? String(row.purchase_item_id) : null,
    batchCode: String(row.batch_code),
    receivedDate: String(row.received_date),
    expiryDate,
    unitCostPaise: Number(row.unit_cost_paise),
    initialQty: roundQty(row.initial_qty),
    remainingQty,
    status,
    isExpired,
    isSellable,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function deriveStockStatus(sellableQty, reorderLevel, expiredQty) {
  if (sellableQty <= 0) {
    return expiredQty > 0 ? 'expired_only' : 'out_of_stock';
  }
  if (reorderLevel > 0 && sellableQty <= reorderLevel) {
    return 'low_stock';
  }
  return 'in_stock';
}

export async function listInventorySummary(
  db,
  storeId,
  todayIso,
  {
    search = '',
    category = '',
    stockStatus = 'all',
    includeArchived = false,
    page = 1,
    limit = 15,
  } = {}
) {
  const conditions = ['p.store_id = ?'];
  const args = [todayIso, todayIso, todayIso, todayIso, todayIso, storeId];

  if (!includeArchived) {
    conditions.push('p.is_active = 1');
  }
  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }
  if (search) {
    const likePattern = `%${search}%`;
    conditions.push(
      "(LOWER(p.name) LIKE LOWER(?) OR LOWER(p.sku) LIKE LOWER(?) OR LOWER(COALESCE(p.barcode, '')) LIKE LOWER(?) OR LOWER(COALESCE(p.brand, '')) LIKE LOWER(?))"
    );
    args.push(likePattern, likePattern, likePattern, likePattern);
  }

  const havingParts = [];
  if (stockStatus === 'in_stock') {
    havingParts.push('sellable_qty > 0 AND (p.reorder_level <= 0 OR sellable_qty > p.reorder_level)');
  } else if (stockStatus === 'low_stock') {
    havingParts.push('sellable_qty > 0 AND p.reorder_level > 0 AND sellable_qty <= p.reorder_level');
  } else if (stockStatus === 'out_of_stock') {
    havingParts.push('sellable_qty <= 0');
  } else if (stockStatus === 'has_expired') {
    havingParts.push('expired_qty > 0');
  }

  const whereClause = conditions.join(' AND ');
  const havingClause = havingParts.length > 0 ? `HAVING ${havingParts.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const baseSelect = `
    SELECT
      p.id, p.sku, p.barcode, p.name, p.brand, p.category, p.unit,
      p.reorder_level, p.is_perishable, p.is_active,
      COALESCE(SUM(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN b.remaining_qty ELSE 0 END), 0) AS sellable_qty,
      COALESCE(SUM(CASE
        WHEN b.remaining_qty > 0 AND (b.status = 'expired' OR (b.expiry_date IS NOT NULL AND b.expiry_date < ?))
        THEN b.remaining_qty ELSE 0 END), 0) AS expired_qty,
      COALESCE(SUM(CASE
        WHEN b.status = 'quarantined' AND b.remaining_qty > 0
        THEN b.remaining_qty ELSE 0 END), 0) AS quarantined_qty,
      COUNT(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN 1 END) AS active_sellable_batch_count,
      COUNT(CASE
        WHEN b.remaining_qty > 0 AND (b.status = 'expired' OR (b.expiry_date IS NOT NULL AND b.expiry_date < ?))
        THEN 1 END) AS expired_batch_count,
      COUNT(b.id) AS total_batch_count,
      MIN(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND b.expiry_date IS NOT NULL AND b.expiry_date >= ?
        THEN b.expiry_date ELSE NULL END) AS earliest_expiry_date
    FROM products p
    LEFT JOIN batches b ON b.product_id = p.id AND b.store_id = p.store_id
    WHERE ${whereClause}
    GROUP BY p.id
    ${havingClause}
  `;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM (${baseSelect}) AS inv;`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `${baseSelect} ORDER BY p.name ASC, p.id ASC LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  const categoriesRes = await db.execute({
    sql: 'SELECT DISTINCT category FROM products WHERE store_id = ? ORDER BY category ASC;',
    args: [storeId],
  });

  const items = itemsRes.rows.map((row) => {
    const sellableQty = roundQty(row.sellable_qty);
    const expiredQty = roundQty(row.expired_qty);
    const quarantinedQty = roundQty(row.quarantined_qty);
    const reorderLevel = roundQty(row.reorder_level);
    return {
      productId: String(row.id),
      sku: String(row.sku),
      barcode: row.barcode === null || row.barcode === undefined ? null : String(row.barcode),
      name: String(row.name),
      brand: row.brand === null || row.brand === undefined ? null : String(row.brand),
      category: String(row.category),
      unit: String(row.unit),
      reorderLevel,
      isPerishable: Number(row.is_perishable) === 1,
      isActive: Number(row.is_active) === 1,
      sellableQty,
      expiredQty,
      quarantinedQty,
      activeSellableBatchCount: Number(row.active_sellable_batch_count || 0),
      expiredBatchCount: Number(row.expired_batch_count || 0),
      totalBatchCount: Number(row.total_batch_count || 0),
      earliestExpiryDate: row.earliest_expiry_date ? String(row.earliest_expiry_date) : null,
      stockStatus: deriveStockStatus(sellableQty, reorderLevel, expiredQty),
    };
  });

  return {
    items,
    asOfDate: todayIso,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
    filters: {
      categories: categoriesRes.rows.map((r) => String(r.category)),
    },
  };
}

export async function listBatchesByProduct(db, storeId, productId, todayIso, { status = 'all' } = {}) {
  const conditions = ['b.store_id = ?', 'b.product_id = ?'];
  const args = [storeId, productId];

  if (status && status !== 'all') {
    conditions.push('b.status = ?');
    args.push(status);
  }

  const res = await db.execute({
    sql: `SELECT
      b.id, b.product_id, b.supplier_id, b.purchase_item_id, b.batch_code,
      b.received_date, b.expiry_date, b.unit_cost_paise, b.initial_qty,
      b.remaining_qty, b.status, b.is_demo, b.created_at, b.updated_at,
      p.name AS product_name,
      p.sku AS product_sku,
      p.unit AS product_unit,
      p.is_active AS product_is_active,
      s.name AS supplier_name
    FROM batches b
    INNER JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
    LEFT JOIN suppliers s ON s.id = b.supplier_id AND s.store_id = b.store_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY
      CASE WHEN b.expiry_date IS NULL THEN 1 ELSE 0 END ASC,
      b.expiry_date ASC,
      b.received_date ASC,
      b.id ASC;`,
    args,
  });

  return res.rows.map((row) => mapBatchRow(row, todayIso));
}

export async function findBatchById(db, storeId, batchId, todayIso) {
  const res = await db.execute({
    sql: `SELECT
      b.id, b.product_id, b.supplier_id, b.purchase_item_id, b.batch_code,
      b.received_date, b.expiry_date, b.unit_cost_paise, b.initial_qty,
      b.remaining_qty, b.status, b.is_demo, b.created_at, b.updated_at,
      p.name AS product_name,
      p.sku AS product_sku,
      p.unit AS product_unit,
      p.is_active AS product_is_active,
      s.name AS supplier_name
    FROM batches b
    INNER JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
    LEFT JOIN suppliers s ON s.id = b.supplier_id AND s.store_id = b.store_id
    WHERE b.store_id = ? AND b.id = ?
    LIMIT 1;`,
    args: [storeId, batchId],
  });
  return mapBatchRow(res.rows[0], todayIso);
}

export async function insertBatch(db, storeId, batch) {
  await db.execute({
    sql: `INSERT INTO batches (
      id, store_id, product_id, supplier_id, purchase_item_id, batch_code,
      received_date, expiry_date, unit_cost_paise, initial_qty, remaining_qty,
      status, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
    args: [
      batch.id,
      storeId,
      batch.productId,
      batch.supplierId ?? null,
      batch.purchaseItemId ?? null,
      batch.batchCode,
      batch.receivedDate,
      batch.expiryDate ?? null,
      batch.unitCostPaise,
      batch.initialQty,
      batch.remainingQty,
      batch.status,
      batch.createdAt,
      batch.updatedAt,
    ],
  });
}

/**
 * Optimistic compare-and-swap update to prevent lost updates during concurrent adjustments.
 */
export async function updateBatchRemainingQtyIfUnchanged(
  db,
  storeId,
  batchId,
  expectedRemainingQty,
  nextRemainingQty,
  nextStatus,
  updatedAt
) {
  const res = await db.execute({
    sql: `UPDATE batches
      SET remaining_qty = ?, status = ?, updated_at = ?
      WHERE store_id = ? AND id = ?
        AND ABS(remaining_qty - ?) < 0.00001;`,
    args: [nextRemainingQty, nextStatus, updatedAt, storeId, batchId, expectedRemainingQty],
  });
  return Number(res.rowsAffected || 0) === 1;
}
