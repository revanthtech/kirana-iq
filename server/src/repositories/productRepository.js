const PRODUCT_SORT_MAP = {
  name: 'p.name',
  sku: 'p.sku',
  category: 'p.category',
  sellingPricePaise: 'p.selling_price_paise',
  mrpPaise: 'p.mrp_paise',
  createdAt: 'p.created_at',
  updatedAt: 'p.updated_at',
};

function mapProductRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    sku: String(row.sku),
    barcode: row.barcode === null || row.barcode === undefined ? null : String(row.barcode),
    name: String(row.name),
    brand: row.brand === null || row.brand === undefined ? null : String(row.brand),
    category: String(row.category),
    unit: String(row.unit),
    mrpPaise: Number(row.mrp_paise),
    sellingPricePaise: Number(row.selling_price_paise),
    reorderLevel: Number(row.reorder_level),
    isPerishable: Number(row.is_perishable) === 1,
    isActive: Number(row.is_active) === 1,
    isDemo: Number(row.is_demo) === 1,
    defaultSupplierId:
      row.default_supplier_id === null || row.default_supplier_id === undefined
        ? null
        : String(row.default_supplier_id),
    defaultSupplierName:
      row.default_supplier_name === null || row.default_supplier_name === undefined
        ? null
        : String(row.default_supplier_name),
    defaultSupplierIsActive:
      row.default_supplier_is_active === null || row.default_supplier_is_active === undefined
        ? null
        : Number(row.default_supplier_is_active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listProducts(
  db,
  storeId,
  {
    search = '',
    category = '',
    status = 'active',
    perishable = null,
    supplierId = '',
    page = 1,
    limit = 20,
    sortBy = 'name',
    sortOrder = 'asc',
  } = {}
) {
  const conditions = ['p.store_id = ?'];
  const args = [storeId];

  if (status === 'active') {
    conditions.push('p.is_active = 1');
  } else if (status === 'archived') {
    conditions.push('p.is_active = 0');
  }

  if (category) {
    conditions.push('LOWER(p.category) = LOWER(?)');
    args.push(category);
  }

  if (perishable === true) {
    conditions.push('p.is_perishable = 1');
  } else if (perishable === false) {
    conditions.push('p.is_perishable = 0');
  }

  if (supplierId) {
    conditions.push('p.default_supplier_id = ?');
    args.push(supplierId);
  }

  if (search) {
    const likePattern = `%${search}%`;
    conditions.push(
      "(LOWER(p.name) LIKE LOWER(?) OR LOWER(p.sku) LIKE LOWER(?) OR LOWER(COALESCE(p.barcode, '')) LIKE LOWER(?) OR LOWER(COALESCE(p.brand, '')) LIKE LOWER(?))"
    );
    args.push(likePattern, likePattern, likePattern, likePattern);
  }

  const whereClause = conditions.join(' AND ');
  const sortColumn = PRODUCT_SORT_MAP[sortBy] || PRODUCT_SORT_MAP.name;
  const orderDir = sortOrder === 'desc' ? 'DESC' : 'ASC';
  const offset = (page - 1) * limit;

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM products p WHERE ${whereClause};`,
    args,
  });
  const total = Number(countRes.rows[0].total);

  const itemsRes = await db.execute({
    sql: `SELECT
      p.id, p.default_supplier_id, p.sku, p.barcode, p.name, p.brand,
      p.category, p.unit, p.mrp_paise, p.selling_price_paise, p.reorder_level,
      p.is_perishable, p.is_active, p.is_demo, p.created_at, p.updated_at,
      s.name AS default_supplier_name,
      s.is_active AS default_supplier_is_active
    FROM products p
    LEFT JOIN suppliers s ON s.id = p.default_supplier_id AND s.store_id = p.store_id
    WHERE ${whereClause}
    ORDER BY ${sortColumn} ${orderDir}, p.id ASC
    LIMIT ? OFFSET ?;`,
    args: [...args, limit, offset],
  });

  const categoriesRes = await db.execute({
    sql: 'SELECT DISTINCT category FROM products WHERE store_id = ? ORDER BY category ASC;',
    args: [storeId],
  });

  return {
    items: itemsRes.rows.map(mapProductRow),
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

export async function findProductById(db, storeId, productId) {
  const res = await db.execute({
    sql: `SELECT
      p.id, p.default_supplier_id, p.sku, p.barcode, p.name, p.brand,
      p.category, p.unit, p.mrp_paise, p.selling_price_paise, p.reorder_level,
      p.is_perishable, p.is_active, p.is_demo, p.created_at, p.updated_at,
      s.name AS default_supplier_name,
      s.is_active AS default_supplier_is_active
    FROM products p
    LEFT JOIN suppliers s ON s.id = p.default_supplier_id AND s.store_id = p.store_id
    WHERE p.store_id = ? AND p.id = ?
    LIMIT 1;`,
    args: [storeId, productId],
  });
  return mapProductRow(res.rows[0]);
}

export async function findProductBySku(db, storeId, sku) {
  const res = await db.execute({
    sql: 'SELECT id FROM products WHERE store_id = ? AND UPPER(sku) = UPPER(?) LIMIT 1;',
    args: [storeId, sku],
  });
  return res.rows[0] ? String(res.rows[0].id) : null;
}

export async function findProductByBarcode(db, storeId, barcode) {
  const res = await db.execute({
    sql: 'SELECT id FROM products WHERE store_id = ? AND barcode = ? LIMIT 1;',
    args: [storeId, barcode],
  });
  return res.rows[0] ? String(res.rows[0].id) : null;
}

export async function createProduct(db, storeId, product) {
  await db.execute({
    sql: `INSERT INTO products (
      id, store_id, default_supplier_id, sku, barcode, name, brand, category, unit,
      mrp_paise, selling_price_paise, reorder_level, is_perishable, is_active, is_demo,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?);`,
    args: [
      product.id,
      storeId,
      product.defaultSupplierId ?? null,
      product.sku,
      product.barcode ?? null,
      product.name,
      product.brand ?? null,
      product.category,
      product.unit,
      product.mrpPaise,
      product.sellingPricePaise,
      product.reorderLevel,
      product.isPerishable ? 1 : 0,
      product.createdAt,
      product.updatedAt,
    ],
  });
  return findProductById(db, storeId, product.id);
}

export async function updateProduct(db, storeId, productId, updates, updatedAt) {
  const fieldColumnMap = {
    defaultSupplierId: 'default_supplier_id',
    sku: 'sku',
    barcode: 'barcode',
    name: 'name',
    brand: 'brand',
    category: 'category',
    unit: 'unit',
    mrpPaise: 'mrp_paise',
    sellingPricePaise: 'selling_price_paise',
    reorderLevel: 'reorder_level',
    isPerishable: 'is_perishable',
  };

  const sets = [];
  const args = [];

  for (const [key, column] of Object.entries(fieldColumnMap)) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      sets.push(`${column} = ?`);
      if (key === 'isPerishable') {
        args.push(updates[key] ? 1 : 0);
      } else {
        args.push(updates[key]);
      }
    }
  }

  if (sets.length === 0) {
    return findProductById(db, storeId, productId);
  }

  sets.push('updated_at = ?');
  args.push(updatedAt, storeId, productId);

  await db.execute({
    sql: `UPDATE products SET ${sets.join(', ')} WHERE store_id = ? AND id = ?;`,
    args,
  });

  return findProductById(db, storeId, productId);
}

export async function setProductActiveStatus(db, storeId, productId, isActive, updatedAt) {
  await db.execute({
    sql: 'UPDATE products SET is_active = ?, updated_at = ? WHERE store_id = ? AND id = ?;',
    args: [isActive ? 1 : 0, updatedAt, storeId, productId],
  });
  return findProductById(db, storeId, productId);
}
