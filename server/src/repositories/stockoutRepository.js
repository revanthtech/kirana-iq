import { roundQty } from '../utils/date.js';

function mapStockoutRow(row) {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    loggedBy: row.logged_by ? String(row.logged_by) : null,
    loggedByName: row.logged_by_name ? String(row.logged_by_name) : null,
    eventType: String(row.event_type),
    requestedQty:
      row.requested_qty === null || row.requested_qty === undefined
        ? null
        : roundQty(row.requested_qty),
    fulfilledQty: roundQty(row.fulfilled_qty),
    observedAt: String(row.observed_at),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    isDemo: Number(row.is_demo) === 1,
  };
}

export async function insertStockoutEvent(db, storeId, event) {
  await db.execute({
    sql: `INSERT INTO stockout_events (
      id, store_id, product_id, logged_by, event_type,
      requested_qty, fulfilled_qty, observed_at, notes, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0);`,
    args: [
      event.id,
      storeId,
      event.productId,
      event.loggedBy ?? null,
      event.eventType,
      event.requestedQty ?? null,
      event.fulfilledQty ?? 0,
      event.observedAt,
      event.notes ?? null,
    ],
  });
}

export async function findStockoutEventById(db, storeId, id) {
  const res = await db.execute({
    sql: `SELECT
      se.id, se.product_id, se.logged_by, se.event_type,
      se.requested_qty, se.fulfilled_qty, se.observed_at, se.notes, se.is_demo,
      p.name AS product_name, p.sku AS product_sku, p.unit AS product_unit,
      u.name AS logged_by_name
    FROM stockout_events se
    INNER JOIN products p ON p.id = se.product_id AND p.store_id = se.store_id
    LEFT JOIN users u ON u.id = se.logged_by
    WHERE se.store_id = ? AND se.id = ?
    LIMIT 1;`,
    args: [storeId, id],
  });
  return res.rows[0] ? mapStockoutRow(res.rows[0]) : null;
}

export async function listStockoutEvents(
  db,
  storeId,
  {
    productId = '',
    eventType = '',
    dateFrom = '',
    dateTo = '',
    observedAtFrom = '',
    observedAtTo = '',
    page = 1,
    limit = 15,
  } = {}
) {
  const conditions = ['se.store_id = ?'];
  const args = [storeId];

  if (productId) {
    conditions.push('se.product_id = ?');
    args.push(productId);
  }
  if (eventType) {
    conditions.push('se.event_type = ?');
    args.push(eventType);
  }

  const startIso = observedAtFrom || (dateFrom ? `${dateFrom}T00:00:00.000Z` : '');
  const endIso = observedAtTo || (dateTo ? `${dateTo}T23:59:59.999Z` : '');

  if (startIso) {
    conditions.push('se.observed_at >= ?');
    args.push(startIso);
  }
  if (endIso) {
    conditions.push('se.observed_at <= ?');
    args.push(endIso);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM stockout_events se WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      se.id, se.product_id, se.logged_by, se.event_type,
      se.requested_qty, se.fulfilled_qty, se.observed_at, se.notes, se.is_demo,
      p.name AS product_name, p.sku AS product_sku, p.unit AS product_unit,
      u.name AS logged_by_name
    FROM stockout_events se
    INNER JOIN products p ON p.id = se.product_id AND p.store_id = se.store_id
    LEFT JOIN users u ON u.id = se.logged_by
    WHERE ${whereClause}
    ORDER BY se.observed_at DESC, se.id DESC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapStockoutRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}
