function parseSnapshot(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

function mapAlertRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: row.product_name ? String(row.product_name) : null,
    productSku: row.product_sku ? String(row.product_sku) : null,
    productUnit: row.product_unit ? String(row.product_unit) : null,
    batchId: row.batch_id ? String(row.batch_id) : null,
    batchCode: row.batch_code ? String(row.batch_code) : null,
    alertType: String(row.alert_type),
    severity: String(row.severity),
    title: String(row.title),
    recommendedAction: String(row.recommended_action),
    explanation: String(row.explanation),
    metricsSnapshot: parseSnapshot(row.metrics_snapshot_json),
    status: String(row.status),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
    actionCount: Number(row.action_count || 0),
  };
}

function mapAlertActionRow(row) {
  return {
    id: String(row.id),
    alertId: String(row.alert_id),
    actedBy: row.acted_by ? String(row.acted_by) : null,
    actedByName: row.acted_by_name ? String(row.acted_by_name) : null,
    actionType: String(row.action_type),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    createdAt: String(row.created_at),
  };
}

export async function listAlerts(
  db,
  storeId,
  { status = 'open_and_ack', severity = '', alertType = '', productId = '', page = 1, limit = 20 } = {}
) {
  const conditions = ['a.store_id = ?'];
  const args = [storeId];

  if (status === 'open_and_ack') {
    conditions.push("a.status IN ('open', 'acknowledged')");
  } else if (status && status !== 'all') {
    conditions.push('a.status = ?');
    args.push(status);
  }
  if (severity) {
    conditions.push('a.severity = ?');
    args.push(severity);
  }
  if (alertType) {
    conditions.push('a.alert_type = ?');
    args.push(alertType);
  }
  if (productId) {
    conditions.push('a.product_id = ?');
    args.push(productId);
  }

  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM alerts a WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      a.id, a.product_id, a.batch_id, a.alert_type, a.severity, a.title,
      a.recommended_action, a.explanation, a.metrics_snapshot_json,
      a.status, a.is_demo, a.created_at, a.resolved_at,
      p.name AS product_name, p.sku AS product_sku, p.unit AS product_unit,
      b.batch_code AS batch_code,
      (SELECT COUNT(*) FROM alert_actions aa WHERE aa.alert_id = a.id) AS action_count
    FROM alerts a
    INNER JOIN products p ON p.id = a.product_id AND p.store_id = a.store_id
    LEFT JOIN batches b ON b.id = a.batch_id AND b.store_id = a.store_id
    WHERE ${whereClause}
    ORDER BY
      CASE a.severity
        WHEN 'critical' THEN 0
        WHEN 'high' THEN 1
        WHEN 'medium' THEN 2
        ELSE 3
      END ASC,
      CASE WHEN json_valid(a.metrics_snapshot_json)
        THEN COALESCE(CAST(json_extract(a.metrics_snapshot_json, '$.capitalAtRiskPaise') AS INTEGER), 0)
        ELSE 0
      END DESC,
      a.created_at DESC,
      a.id DESC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapAlertRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}

export async function findAlertById(db, storeId, alertId) {
  const res = await db.execute({
    sql: `SELECT
      a.id, a.product_id, a.batch_id, a.alert_type, a.severity, a.title,
      a.recommended_action, a.explanation, a.metrics_snapshot_json,
      a.status, a.is_demo, a.created_at, a.resolved_at,
      p.name AS product_name, p.sku AS product_sku, p.unit AS product_unit,
      b.batch_code AS batch_code,
      (SELECT COUNT(*) FROM alert_actions aa WHERE aa.alert_id = a.id) AS action_count
    FROM alerts a
    INNER JOIN products p ON p.id = a.product_id AND p.store_id = a.store_id
    LEFT JOIN batches b ON b.id = a.batch_id AND b.store_id = a.store_id
    WHERE a.store_id = ? AND a.id = ?
    LIMIT 1;`,
    args: [storeId, alertId],
  });
  return mapAlertRow(res.rows[0]);
}

export async function findAlertActionsByAlertId(db, storeId, alertId) {
  const res = await db.execute({
    sql: `SELECT
      aa.id, aa.alert_id, aa.acted_by, aa.action_type, aa.notes, aa.created_at,
      u.name AS acted_by_name
    FROM alert_actions aa
    INNER JOIN alerts a ON a.id = aa.alert_id AND a.store_id = ?
    LEFT JOIN users u ON u.id = aa.acted_by
    WHERE aa.alert_id = ?
    ORDER BY aa.created_at DESC, aa.id DESC;`,
    args: [storeId, alertId],
  });
  return res.rows.map(mapAlertActionRow);
}

/**
 * Returns the most recent alert row for the logical key across ALL statuses
 * so refresh logic can suppress immediate re-creation after dismiss/resolve.
 */
export async function findLatestAlertByKey(db, storeId, productId, batchId, alertType) {
  const res = await db.execute({
    sql: `SELECT id, status, severity, resolved_at, metrics_snapshot_json, created_at
      FROM alerts
      WHERE store_id = ?
        AND product_id = ?
        AND ((? IS NULL AND batch_id IS NULL) OR batch_id = ?)
        AND alert_type = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT 1;`,
    args: [storeId, productId, batchId ?? null, batchId ?? null, alertType],
  });
  if (!res.rows[0]) return null;
  const r = res.rows[0];
  return {
    id: String(r.id),
    status: String(r.status),
    severity: String(r.severity),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
    metricsSnapshot: parseSnapshot(r.metrics_snapshot_json),
    createdAt: String(r.created_at),
  };
}

/**
 * Fetches all currently active (open or acknowledged) alerts in a store
 * for auto-resolution comparison during intelligence refresh.
 */
export async function listActiveAlertsForRefresh(db, storeId) {
  const res = await db.execute({
    sql: `SELECT id, product_id, batch_id, alert_type, status, metrics_snapshot_json
      FROM alerts
      WHERE store_id = ? AND status IN ('open', 'acknowledged');`,
    args: [storeId],
  });
  return res.rows.map((r) => ({
    id: String(r.id),
    productId: String(r.product_id),
    batchId: r.batch_id ? String(r.batch_id) : null,
    alertType: String(r.alert_type),
    status: String(r.status),
    metricsSnapshot: parseSnapshot(r.metrics_snapshot_json),
  }));
}

export async function insertAlert(db, storeId, alert) {
  await db.execute({
    sql: `INSERT INTO alerts (
      id, store_id, product_id, batch_id, alert_type, severity, title,
      recommended_action, explanation, metrics_snapshot_json, status,
      is_demo, created_at, resolved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?, NULL);`,
    args: [
      alert.id,
      storeId,
      alert.productId,
      alert.batchId ?? null,
      alert.alertType,
      alert.severity,
      alert.title,
      alert.recommendedAction,
      alert.explanation,
      JSON.stringify(alert.metricsSnapshot),
      alert.createdAt,
    ],
  });
}

export async function updateAlertDetails(db, storeId, alertId, alert) {
  await db.execute({
    sql: `UPDATE alerts
      SET severity = ?, title = ?, recommended_action = ?, explanation = ?, metrics_snapshot_json = ?
      WHERE store_id = ? AND id = ? AND status = 'open';`,
    args: [
      alert.severity,
      alert.title,
      alert.recommendedAction,
      alert.explanation,
      JSON.stringify(alert.metricsSnapshot),
      storeId,
      alertId,
    ],
  });
}

export async function updateAlertStatus(db, storeId, alertId, status, resolvedAt) {
  await db.execute({
    sql: 'UPDATE alerts SET status = ?, resolved_at = ? WHERE store_id = ? AND id = ?;',
    args: [status, resolvedAt ?? null, storeId, alertId],
  });
}

export async function updateAlertStatusAndSnapshot(
  db,
  storeId,
  alertId,
  status,
  resolvedAt,
  metricsSnapshot
) {
  await db.execute({
    sql: 'UPDATE alerts SET status = ?, resolved_at = ?, metrics_snapshot_json = ? WHERE store_id = ? AND id = ?;',
    args: [status, resolvedAt ?? null, JSON.stringify(metricsSnapshot ?? {}), storeId, alertId],
  });
}

export async function insertAlertAction(db, action) {
  await db.execute({
    sql: `INSERT INTO alert_actions (
      id, alert_id, acted_by, action_type, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?);`,
    args: [
      action.id,
      action.alertId,
      action.actedBy ?? null,
      action.actionType,
      action.notes ?? null,
      action.createdAt,
    ],
  });
}
