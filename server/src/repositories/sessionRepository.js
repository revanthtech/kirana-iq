export async function createSession(db, session) {
  await db.execute({
    sql: `INSERT INTO sessions (
      id, user_id, store_id, token_hash, expires_at, revoked_at, user_agent, ip_address, created_at, last_seen_at
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?);`,
    args: [
      session.id,
      session.userId,
      session.storeId,
      session.tokenHash,
      session.expiresAt,
      session.userAgent ?? null,
      session.ipAddress ?? null,
      session.createdAt,
      session.lastSeenAt,
    ],
  });
}

export async function findActiveSessionByTokenHash(db, tokenHash, nowIso) {
  const res = await db.execute({
    sql: `SELECT
      ses.id AS session_id,
      ses.user_id,
      ses.store_id,
      ses.expires_at,
      ses.last_seen_at,
      u.name AS user_name,
      u.email AS user_email,
      u.role AS user_role,
      u.is_active AS user_is_active,
      u.is_demo AS user_is_demo,
      s.name AS store_name,
      s.code AS store_code,
      s.city AS store_city,
      s.state AS store_state,
      s.currency AS store_currency,
      s.timezone AS store_timezone,
      s.is_demo AS store_is_demo
    FROM sessions ses
    INNER JOIN users u ON u.id = ses.user_id
    INNER JOIN stores s ON s.id = ses.store_id
    WHERE ses.token_hash = ?
      AND ses.revoked_at IS NULL
      AND ses.expires_at > ?
      AND u.is_active = 1
    LIMIT 1;`,
    args: [tokenHash, nowIso],
  });

  const row = res.rows[0];
  if (!row) return null;

  return {
    sessionId: String(row.session_id),
    userId: String(row.user_id),
    storeId: String(row.store_id),
    expiresAt: String(row.expires_at),
    lastSeenAt: String(row.last_seen_at),
    user: {
      id: String(row.user_id),
      storeId: String(row.store_id),
      name: String(row.user_name),
      email: String(row.user_email),
      role: String(row.user_role),
      isActive: Number(row.user_is_active) === 1,
      isDemo: Number(row.user_is_demo) === 1,
    },
    store: {
      id: String(row.store_id),
      name: String(row.store_name),
      code: String(row.store_code),
      city: row.store_city === null || row.store_city === undefined ? null : String(row.store_city),
      state: row.store_state === null || row.store_state === undefined ? null : String(row.store_state),
      currency: String(row.store_currency),
      timezone: String(row.store_timezone),
      isDemo: Number(row.store_is_demo) === 1,
    },
  };
}

export async function revokeSessionByTokenHash(db, tokenHash, revokedAtIso) {
  await db.execute({
    sql: `UPDATE sessions
      SET revoked_at = ?
      WHERE token_hash = ? AND revoked_at IS NULL;`,
    args: [revokedAtIso, tokenHash],
  });
}

export async function touchSessionLastSeen(db, sessionId, nowIso) {
  await db.execute({
    sql: 'UPDATE sessions SET last_seen_at = ? WHERE id = ?;',
    args: [nowIso, sessionId],
  });
}

export async function deleteExpiredOrRevokedSessions(db, cutoffIso) {
  await db.execute({
    sql: 'DELETE FROM sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?);',
    args: [cutoffIso, cutoffIso],
  });
}
