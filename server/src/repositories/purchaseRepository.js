function mapPurchaseRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    supplierId: String(row.supplier_id),
    supplierName: row.supplier_name ? String(row.supplier_name) : null,
    supplierIsActive:
      row.supplier_is_active === null || row.supplier_is_active === undefined
        ? null
        : Number(row.supplier_is_active) === 1,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    invoiceNumber:
      row.invoice_number === null || row.invoice_number === undefined
        ? null
        : String(row.invoice_number),
    purchasedAt: String(row.purchased_at),
    totalCostPaise: Number(row.total_cost_paise),
    status: String(row.status),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    itemCount: Number(row.item_count || 0),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

function mapPurchaseItemRow(row) {
  return {
    id: String(row.id),
    purchaseId: String(row.purchase_id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    batchCode: String(row.batch_code),
    expiryDate:
      row.expiry_date === null || row.expiry_date === undefined ? null : String(row.expiry_date),
    quantity: Number(row.quantity),
    unitCostPaise: Number(row.unit_cost_paise),
    lineTotalPaise: Number(row.line_total_paise),
    batchId: row.batch_id ? String(row.batch_id) : null,
    batchRemainingQty:
      row.batch_remaining_qty === null || row.batch_remaining_qty === undefined
        ? null
        : Number(row.batch_remaining_qty),
    batchStatus: row.batch_status ? String(row.batch_status) : null,
  };
}

export async function listPurchases(
  db,
  storeId,
  { search = '', supplierId = '', status = 'all', page = 1, limit = 15 } = {}
) {
  const conditions = ['p.store_id = ?'];
  const args = [storeId];

  if (supplierId) {
    conditions.push('p.supplier_id = ?');
    args.push(supplierId);
  }
  if (status && status !== 'all') {
    conditions.push('p.status = ?');
    args.push(status);
  }
  if (search) {
    const likePattern = `%${search}%`;
    conditions.push(
      "(LOWER(COALESCE(p.invoice_number, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?) OR LOWER(COALESCE(p.notes, '')) LIKE LOWER(?))"
    );
    args.push(likePattern, likePattern, likePattern);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total
      FROM purchases p
      INNER JOIN suppliers s ON s.id = p.supplier_id AND s.store_id = p.store_id
      WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      p.id, p.supplier_id, p.created_by, p.invoice_number, p.purchased_at,
      p.total_cost_paise, p.status, p.notes, p.is_demo, p.created_at,
      s.name AS supplier_name,
      s.is_active AS supplier_is_active,
      u.name AS created_by_name,
      (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
    FROM purchases p
    INNER JOIN suppliers s ON s.id = p.supplier_id AND s.store_id = p.store_id
    LEFT JOIN users u ON u.id = p.created_by
    WHERE ${whereClause}
    ORDER BY p.purchased_at DESC, p.created_at DESC, p.id DESC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapPurchaseRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}

export async function findPurchaseById(db, storeId, purchaseId) {
  const res = await db.execute({
    sql: `SELECT
      p.id, p.supplier_id, p.created_by, p.invoice_number, p.purchased_at,
      p.total_cost_paise, p.status, p.notes, p.is_demo, p.created_at,
      s.name AS supplier_name,
      s.is_active AS supplier_is_active,
      u.name AS created_by_name,
      (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
    FROM purchases p
    INNER JOIN suppliers s ON s.id = p.supplier_id AND s.store_id = p.store_id
    LEFT JOIN users u ON u.id = p.created_by
    WHERE p.store_id = ? AND p.id = ?
    LIMIT 1;`,
    args: [storeId, purchaseId],
  });
  return mapPurchaseRow(res.rows[0]);
}

export async function findPurchaseItemsByPurchaseId(db, storeId, purchaseId) {
  const res = await db.execute({
    sql: `SELECT
      pi.id, pi.purchase_id, pi.product_id, pi.batch_code, pi.expiry_date,
      pi.quantity, pi.unit_cost_paise, pi.line_total_paise,
      pr.name AS product_name,
      pr.sku AS product_sku,
      pr.unit AS product_unit,
      b.id AS batch_id,
      b.remaining_qty AS batch_remaining_qty,
      b.status AS batch_status
    FROM purchase_items pi
    INNER JOIN purchases pu ON pu.id = pi.purchase_id AND pu.store_id = ?
    INNER JOIN products pr ON pr.id = pi.product_id AND pr.store_id = pu.store_id
    LEFT JOIN batches b ON b.purchase_item_id = pi.id AND b.store_id = pu.store_id
    WHERE pi.purchase_id = ?
    ORDER BY pr.name ASC, pi.id ASC;`,
    args: [storeId, purchaseId],
  });
  return res.rows.map(mapPurchaseItemRow);
}

export async function insertPurchase(db, storeId, purchase) {
  await db.execute({
    sql: `INSERT INTO purchases (
      id, store_id, supplier_id, created_by, invoice_number, purchased_at,
      total_cost_paise, status, notes, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?);`,
    args: [
      purchase.id,
      storeId,
      purchase.supplierId,
      purchase.createdBy ?? null,
      purchase.invoiceNumber ?? null,
      purchase.purchasedAt,
      purchase.totalCostPaise,
      purchase.status,
      purchase.notes ?? null,
      purchase.createdAt,
    ],
  });
}

export async function insertPurchaseItem(db, item) {
  await db.execute({
    sql: `INSERT INTO purchase_items (
      id, purchase_id, product_id, batch_code, expiry_date,
      quantity, unit_cost_paise, line_total_paise
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [
      item.id,
      item.purchaseId,
      item.productId,
      item.batchCode,
      item.expiryDate ?? null,
      item.quantity,
      item.unitCostPaise,
      item.lineTotalPaise,
    ],
  });
}
