export function mapStoreRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    code: String(row.code),
    city: row.city === null || row.city === undefined ? null : String(row.city),
    state: row.state === null || row.state === undefined ? null : String(row.state),
    currency: String(row.currency),
    timezone: String(row.timezone),
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function createStore(db, store) {
  await db.execute({
    sql: `INSERT INTO stores (
      id, name, code, city, state, currency, timezone, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [
      store.id,
      store.name,
      store.code,
      store.city ?? null,
      store.state ?? null,
      store.currency ?? 'INR',
      store.timezone ?? 'Asia/Kolkata',
      store.isDemo ? 1 : 0,
      store.createdAt,
      store.updatedAt,
    ],
  });
  return store;
}

export async function findStoreById(db, id) {
  const res = await db.execute({
    sql: 'SELECT id, name, code, city, state, currency, timezone, is_demo, created_at, updated_at FROM stores WHERE id = ? LIMIT 1;',
    args: [id],
  });
  return mapStoreRow(res.rows[0]);
}
