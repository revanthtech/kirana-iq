import { roundQty } from '../utils/date.js';

function mapSaleRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    billNumber: String(row.bill_number),
    cashierId: row.cashier_id ? String(row.cashier_id) : null,
    cashierName: row.cashier_name ? String(row.cashier_name) : null,
    soldAt: String(row.sold_at),
    paymentMethod: String(row.payment_method),
    subtotalPaise: Number(row.subtotal_paise),
    discountPaise: Number(row.discount_paise),
    totalPaise: Number(row.total_paise),
    status: String(row.status),
    itemLineCount: Number(row.item_line_count || 0),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
  };
}

function mapSaleItemRow(row) {
  return {
    id: String(row.id),
    saleId: String(row.sale_id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    batchId: String(row.batch_id),
    batchCode: row.batch_code ? String(row.batch_code) : null,
    batchExpiryDate:
      row.batch_expiry_date === null || row.batch_expiry_date === undefined
        ? null
        : String(row.batch_expiry_date),
    quantity: roundQty(row.quantity),
    unitPricePaise: Number(row.unit_price_paise),
    discountPaise: Number(row.discount_paise),
    lineTotalPaise: Number(row.line_total_paise),
  };
}

/**
 * Fetches eligible active, non-expired batches for a product in FEFO order.
 * Earliest expiry date comes first; batches without an expiry date come last.
 */
export async function findEligibleFefoBatches(db, storeId, productId, todayIso) {
  const res = await db.execute({
    sql: `SELECT id, batch_code, received_date, expiry_date, remaining_qty, status
      FROM batches
      WHERE store_id = ?
        AND product_id = ?
        AND status = 'active'
        AND remaining_qty > 0
        AND (expiry_date IS NULL OR expiry_date >= ?)
      ORDER BY
        CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END ASC,
        expiry_date ASC,
        received_date ASC,
        id ASC;`,
    args: [storeId, productId, todayIso],
  });

  return res.rows.map((row) => ({
    id: String(row.id),
    batchCode: String(row.batch_code),
    receivedDate: String(row.received_date),
    expiryDate:
      row.expiry_date === null || row.expiry_date === undefined ? null : String(row.expiry_date),
    remainingQty: roundQty(row.remaining_qty),
    status: String(row.status),
  }));
}

/**
 * Lists active store products with live sellable stock (excluding expired batches)
 * for the POS checkout screen and keyboard-wedge barcode lookup.
 */
export async function listPosCatalog(db, storeId, todayIso, { search = '', limit = 24 } = {}) {
  const conditions = ['p.store_id = ?', 'p.is_active = 1'];
  const args = [todayIso, storeId];

  if (search) {
    const likePattern = `%${search}%`;
    conditions.push(
      "(LOWER(p.name) LIKE LOWER(?) OR LOWER(p.sku) LIKE LOWER(?) OR LOWER(COALESCE(p.barcode, '')) LIKE LOWER(?))"
    );
    args.push(likePattern, likePattern, likePattern);
  }

  const res = await db.execute({
    sql: `SELECT
      p.id, p.sku, p.barcode, p.name, p.brand, p.category, p.unit,
      p.mrp_paise, p.selling_price_paise, p.is_perishable,
      COALESCE(SUM(CASE
        WHEN b.status = 'active' AND b.remaining_qty > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
        THEN b.remaining_qty ELSE 0 END), 0) AS sellable_qty
    FROM products p
    LEFT JOIN batches b ON b.product_id = p.id AND b.store_id = p.store_id
    WHERE ${conditions.join(' AND ')}
    GROUP BY p.id
    ORDER BY
      CASE
        WHEN ? != '' AND (LOWER(COALESCE(p.barcode, '')) = LOWER(?) OR LOWER(p.sku) = LOWER(?)) THEN 0
        ELSE 1
      END ASC,
      p.name ASC,
      p.id ASC
    LIMIT ?;`,
    args: [...args, search, search, search, limit],
  });

  return res.rows.map((row) => ({
    id: String(row.id),
    sku: String(row.sku),
    barcode: row.barcode === null || row.barcode === undefined ? null : String(row.barcode),
    name: String(row.name),
    brand: row.brand === null || row.brand === undefined ? null : String(row.brand),
    category: String(row.category),
    unit: String(row.unit),
    mrpPaise: Number(row.mrp_paise),
    sellingPricePaise: Number(row.selling_price_paise),
    isPerishable: Number(row.is_perishable) === 1,
    sellableQty: roundQty(row.sellable_qty),
  }));
}

export async function insertSale(db, storeId, sale) {
  await db.execute({
    sql: `INSERT INTO sales (
      id, store_id, cashier_id, bill_number, sold_at, payment_method,
      subtotal_paise, discount_paise, total_paise, status, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?);`,
    args: [
      sale.id,
      storeId,
      sale.cashierId ?? null,
      sale.billNumber,
      sale.soldAt,
      sale.paymentMethod,
      sale.subtotalPaise,
      sale.discountPaise,
      sale.totalPaise,
      sale.status,
      sale.createdAt,
    ],
  });
}

export async function insertSaleItem(db, item) {
  await db.execute({
    sql: `INSERT INTO sale_items (
      id, sale_id, product_id, batch_id, quantity,
      unit_price_paise, discount_paise, line_total_paise
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [
      item.id,
      item.saleId,
      item.productId,
      item.batchId,
      item.quantity,
      item.unitPricePaise,
      item.discountPaise ?? 0,
      item.lineTotalPaise,
    ],
  });
}

export async function listSales(
  db,
  storeId,
  { search = '', paymentMethod = '', dateFrom = '', dateTo = '', page = 1, limit = 15 } = {}
) {
  const conditions = ['s.store_id = ?'];
  const args = [storeId];

  if (search) {
    conditions.push('LOWER(s.bill_number) LIKE LOWER(?)');
    args.push(`%${search}%`);
  }
  if (paymentMethod) {
    conditions.push('s.payment_method = ?');
    args.push(paymentMethod);
  }
  if (dateFrom) {
    conditions.push('s.sold_at >= ?');
    args.push(`${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo) {
    conditions.push('s.sold_at <= ?');
    args.push(`${dateTo}T23:59:59.999Z`);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM sales s WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      s.id, s.cashier_id, s.bill_number, s.sold_at, s.payment_method,
      s.subtotal_paise, s.discount_paise, s.total_paise, s.status,
      s.is_demo, s.created_at,
      u.name AS cashier_name,
      (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS item_line_count
    FROM sales s
    LEFT JOIN users u ON u.id = s.cashier_id
    WHERE ${whereClause}
    ORDER BY s.sold_at DESC, s.created_at DESC, s.id DESC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapSaleRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}

export async function findSaleById(db, storeId, saleId) {
  const res = await db.execute({
    sql: `SELECT
      s.id, s.cashier_id, s.bill_number, s.sold_at, s.payment_method,
      s.subtotal_paise, s.discount_paise, s.total_paise, s.status,
      s.is_demo, s.created_at,
      u.name AS cashier_name,
      (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS item_line_count
    FROM sales s
    LEFT JOIN users u ON u.id = s.cashier_id
    WHERE s.store_id = ? AND s.id = ?
    LIMIT 1;`,
    args: [storeId, saleId],
  });
  return mapSaleRow(res.rows[0]);
}

export async function findSaleItemsBySaleId(db, storeId, saleId) {
  const res = await db.execute({
    sql: `SELECT
      si.id, si.sale_id, si.product_id, si.batch_id, si.quantity,
      si.unit_price_paise, si.discount_paise, si.line_total_paise,
      p.name AS product_name,
      p.sku AS product_sku,
      p.unit AS product_unit,
      b.batch_code AS batch_code,
      b.expiry_date AS batch_expiry_date
    FROM sale_items si
    INNER JOIN sales s ON s.id = si.sale_id AND s.store_id = ?
    INNER JOIN products p ON p.id = si.product_id AND p.store_id = s.store_id
    INNER JOIN batches b ON b.id = si.batch_id AND b.store_id = s.store_id
    WHERE si.sale_id = ?
    ORDER BY p.name ASC, b.expiry_date ASC, si.id ASC;`,
    args: [storeId, saleId],
  });
  return res.rows.map(mapSaleItemRow);
}
