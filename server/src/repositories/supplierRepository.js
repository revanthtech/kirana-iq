const SUPPLIER_SORT_MAP = {
  name: 's.name',
  leadTimeDays: 's.lead_time_days',
  createdAt: 's.created_at',
  updatedAt: 's.updated_at',
};

function mapSupplierRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    phone: row.phone === null || row.phone === undefined ? null : String(row.phone),
    email: row.email === null || row.email === undefined ? null : String(row.email),
    leadTimeDays: Number(row.lead_time_days),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    isActive: Number(row.is_active) === 1,
    isDemo: Number(row.is_demo) === 1,
    linkedActiveProductsCount: Number(row.linked_active_products_count || 0),
    linkedProductsCount: Number(row.linked_products_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listSuppliers(
  db,
  storeId,
  { search = '', status = 'active', page = 1, limit = 20, sortBy = 'name', sortOrder = 'asc' } = {}
) {
  const conditions = ['s.store_id = ?'];
  const args = [storeId];

  if (status === 'active') {
    conditions.push('s.is_active = 1');
  } else if (status === 'archived') {
    conditions.push('s.is_active = 0');
  }

  if (search) {
    const likePattern = `%${search}%`;
    conditions.push('(LOWER(s.name) LIKE LOWER(?) OR LOWER(COALESCE(s.phone, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(s.email, \'\')) LIKE LOWER(?))');
    args.push(likePattern, likePattern, likePattern);
  }

  const whereClause = conditions.join(' AND ');
  const sortColumn = SUPPLIER_SORT_MAP[sortBy] || SUPPLIER_SORT_MAP.name;
  const orderDir = sortOrder === 'desc' ? 'DESC' : 'ASC';
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM suppliers s WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      s.id, s.name, s.phone, s.email, s.lead_time_days, s.notes,
      s.is_active, s.is_demo, s.created_at, s.updated_at,
      COUNT(CASE WHEN p.is_active = 1 THEN 1 END) AS linked_active_products_count,
      COUNT(p.id) AS linked_products_count
    FROM suppliers s
    LEFT JOIN products p ON p.default_supplier_id = s.id AND p.store_id = s.store_id
    WHERE ${whereClause}
    GROUP BY s.id
    ORDER BY ${sortColumn} ${orderDir}, s.id ASC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  return {
    items: itemsRes.rows.map(mapSupplierRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 1 : Math.ceil(total / limit),
    },
  };
}

export async function findSupplierById(db, storeId, supplierId) {
  const res = await db.execute({
    sql: `SELECT
      s.id, s.name, s.phone, s.email, s.lead_time_days, s.notes,
      s.is_active, s.is_demo, s.created_at, s.updated_at,
      COUNT(CASE WHEN p.is_active = 1 THEN 1 END) AS linked_active_products_count,
      COUNT(p.id) AS linked_products_count
    FROM suppliers s
    LEFT JOIN products p ON p.default_supplier_id = s.id AND p.store_id = s.store_id
    WHERE s.store_id = ? AND s.id = ?
    GROUP BY s.id
    LIMIT 1;`,
    args: [storeId, supplierId],
  });
  return mapSupplierRow(res.rows[0]);
}

export async function createSupplier(db, storeId, supplier) {
  await db.execute({
    sql: `INSERT INTO suppliers (
      id, store_id, name, phone, email, lead_time_days, notes, is_active, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?);`,
    args: [
      supplier.id,
      storeId,
      supplier.name,
      supplier.phone ?? null,
      supplier.email ?? null,
      supplier.leadTimeDays,
      supplier.notes ?? null,
      supplier.createdAt,
      supplier.updatedAt,
    ],
  });
  return findSupplierById(db, storeId, supplier.id);
}

export async function updateSupplier(db, storeId, supplierId, updates, updatedAt) {
  const sets = [];
  const args = [];

  if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
    sets.push('name = ?');
    args.push(updates.name);
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'phone')) {
    sets.push('phone = ?');
    args.push(updates.phone);
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'email')) {
    sets.push('email = ?');
    args.push(updates.email);
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'leadTimeDays')) {
    sets.push('lead_time_days = ?');
    args.push(updates.leadTimeDays);
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'notes')) {
    sets.push('notes = ?');
    args.push(updates.notes);
  }

  if (sets.length === 0) {
    return findSupplierById(db, storeId, supplierId);
  }

  sets.push('updated_at = ?');
  args.push(updatedAt, storeId, supplierId);

  await db.execute({
    sql: `UPDATE suppliers SET ${sets.join(', ')} WHERE store_id = ? AND id = ?;`,
    args,
  });

  return findSupplierById(db, storeId, supplierId);
}

export async function setSupplierActiveStatus(db, storeId, supplierId, isActive, updatedAt) {
  await db.execute({
    sql: 'UPDATE suppliers SET is_active = ?, updated_at = ? WHERE store_id = ? AND id = ?;',
    args: [isActive ? 1 : 0, updatedAt, storeId, supplierId],
  });
  return findSupplierById(db, storeId, supplierId);
}
