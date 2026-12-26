export function mapPublicUserRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role),
    isActive: Number(row.is_active) === 1,
    isDemo: Number(row.is_demo) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function findUserAuthByEmail(db, normalizedEmail) {
  const res = await db.execute({
    sql: `SELECT
      u.id, u.store_id, u.name, u.email, u.password_hash, u.role, u.is_active, u.is_demo,
      u.created_at, u.updated_at,
      s.name AS store_name, s.code AS store_code, s.city AS store_city, s.state AS store_state,
      s.currency AS store_currency, s.timezone AS store_timezone, s.is_demo AS store_is_demo,
      s.created_at AS store_created_at, s.updated_at AS store_updated_at
    FROM users u
    INNER JOIN stores s ON s.id = u.store_id
    WHERE LOWER(u.email) = LOWER(?)
    LIMIT 1;`,
    args: [normalizedEmail],
  });

  const row = res.rows[0];
  if (!row) return null;

  return {
    user: mapPublicUserRow(row),
    passwordHash: String(row.password_hash),
    store: {
      id: String(row.store_id),
      name: String(row.store_name),
      code: String(row.store_code),
      city: row.store_city === null || row.store_city === undefined ? null : String(row.store_city),
      state: row.store_state === null || row.store_state === undefined ? null : String(row.store_state),
      currency: String(row.store_currency),
      timezone: String(row.store_timezone),
      isDemo: Number(row.store_is_demo) === 1,
      createdAt: String(row.store_created_at),
      updatedAt: String(row.store_updated_at),
    },
  };
}

export async function createUser(db, user) {
  await db.execute({
    sql: `INSERT INTO users (
      id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    args: [
      user.id,
      user.storeId,
      user.name,
      user.email,
      user.passwordHash,
      user.role,
      user.isActive ? 1 : 0,
      user.isDemo ? 1 : 0,
      user.createdAt,
      user.updatedAt,
    ],
  });
}
