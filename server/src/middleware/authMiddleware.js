import { AppError } from '../utils/AppError.js';
import { getSessionCookieFromRequest, hashSessionToken } from '../utils/cookies.js';
import { resolveDbClient } from '../utils/dbResolver.js';
import {
  findActiveSessionByTokenHash,
  touchSessionLastSeen,
} from '../repositories/sessionRepository.js';

const LAST_SEEN_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Authenticates requests using the HttpOnly revocable session cookie.
 * Attaches `req.auth = { sessionId, userId, storeId, role, user, store }`.
 */
export async function requireAuth(req, _res, next) {
  try {
    const rawToken = getSessionCookieFromRequest(req);
    if (!rawToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const db = await resolveDbClient(req);
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const nowIso = now.toISOString();

    const session = await findActiveSessionByTokenHash(db, tokenHash, nowIso);
    if (!session) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    req.auth = {
      sessionId: session.sessionId,
      userId: session.userId,
      storeId: session.storeId,
      role: session.user.role,
      user: session.user,
      store: session.store,
    };

    const lastSeenMs = Date.parse(session.lastSeenAt);
    if (!Number.isFinite(lastSeenMs) || now.getTime() - lastSeenMs >= LAST_SEEN_TOUCH_INTERVAL_MS) {
      touchSessionLastSeen(db, session.sessionId, nowIso).catch(() => {
        // Non-fatal telemetry update
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Restricts an authenticated route to specific store roles.
 */
export function requireRole(...allowedRoles) {
  const roleSet = new Set(allowedRoles);

  return function roleGuard(req, _res, next) {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
    }
    if (!roleSet.has(req.auth.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.')
      );
    }
    return next();
  };
}
