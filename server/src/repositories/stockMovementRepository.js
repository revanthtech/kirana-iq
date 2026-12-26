function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function mapStockMovementRow(row) {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    batchId: String(row.batch_id),
    batchCode: row.batch_code ? String(row.batch_code) : null,
    movementType: String(row.movement_type),
    quantityDelta: roundQty(row.quantity_delta),
    balanceAfter: roundQty(row.balance_after),
    referenceType:
      row.reference_type === null || row.reference_type === undefined
        ? null
        : String(row.reference_type),
    referenceId:
      row.reference_id === null || row.reference_id === undefined
        ? null
        : String(row.reference_id),
    reason: row.reason === null || row.reason === undefined ? null : String(row.reason),
    performedBy: row.performed_by ? String(row.performed_by) : null,
    performedByName: row.performed_by_name ? String(row.performed_by_name) : null,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

export async function insertStockMovement(db, storeId, movement) {
  await db.execute({
    sql: `INSERT INTO stock_movements (
      id, store_id, product_id, batch_id, movement_type, quantity_delta,
      balance_after, reference_type, reference_id, reason, performed_by,
      is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?);`,
    args: [
      movement.id,
      storeId,
      movement.productId,
      movement.batchId,
      movement.movementType,
      movement.quantityDelta,
      movement.balanceAfter,
      movement.referenceType ?? null,
      movement.referenceId ?? null,
      movement.reason ?? null,
      movement.performedBy ?? null,
      movement.createdAt,
    ],
  });
}

export async function listStockMovements(
  db,
  storeId,
  {
    productId = '',
    batchId = '',
    movementType = '',
    dateFrom = '',
    dateTo = '',
    page = 1,
    limit = 20,
  } = {}
) {
  const conditions = ['m.store_id = ?'];
  const args = [storeId];

  if (productId) {
    conditions.push('m.product_id = ?');
    args.push(productId);
  }
  if (batchId) {
    conditions.push('m.batch_id = ?');
    args.push(batchId);
  }
  if (movementType) {
    conditions.push('m.movement_type = ?');
    args.push(movementType);
  }
  if (dateFrom) {
    conditions.push('m.created_at >= ?');
    args.push(`${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo) {
    conditions.push('m.created_at <= ?');
    args.push(`${dateTo}T23:59:59.999Z`);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM stock_movements m WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      m.id, m.product_id, m.batch_id, m.movement_type, m.quantity_delta,
      m.balance_after, m.reference_type, m.reference_id, m.reason,
      m.performed_by, m.is_demo, m.created_at,
      p.name AS product_name,
      p.sku AS product_sku,
      p.unit AS product_unit,
      b.batch_code AS batch_code,
      u.name AS performed_by_name
    FROM stock_movements m
    INNER JOIN products p ON p.id = m.product_id AND p.store_id = m.store_id
    INNER JOIN batches b ON b.id = m.batch_id AND b.store_id = m.store_id
    LEFT JOIN users u ON u.id = m.performed_by
    WHERE ${whereClause}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapStockMovementRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}
