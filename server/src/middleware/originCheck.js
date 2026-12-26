import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { getSessionCookieFromRequest } from '../utils/cookies.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOriginFromUrl(rawUrl) {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

/**
 * Exact Origin validation middleware for CSRF protection on cookie-authenticated
 * state-changing requests. CORS alone does not prevent cross-site form/request forgery.
 */
export function createOriginGuard({
  allowedOrigins = env.allowedOrigins,
  sameSite = env.cookieSameSite,
  cookieName = env.cookieName,
} = {}) {
  const allowedSet = new Set(
    allowedOrigins.map((origin) => extractOriginFromUrl(origin)).filter(Boolean)
  );

  return function originGuard(req, _res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const hasSessionCookie = Boolean(getSessionCookieFromRequest(req, cookieName));

    if (originHeader) {
      const normalizedOrigin = extractOriginFromUrl(originHeader);
      if (!normalizedOrigin || !allowedSet.has(normalizedOrigin)) {
        return next(
          new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not permitted')
        );
      }
      return next();
    }

    if (refererHeader) {
      const refererOrigin = extractOriginFromUrl(refererHeader);
      if (!refererOrigin || !allowedSet.has(refererOrigin)) {
        return next(
          new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request referer origin is not permitted')
        );
      }
      return next();
    }

    // Cross-site SameSite=None deployments must ALWAYS present a verified Origin/Referer
    // header on cookie-authenticated state-changing requests.
    if (sameSite === 'None' && hasSessionCookie) {
      return next(
        new AppError(403, 'ORIGIN_REQUIRED', 'Origin header is required for this request')
      );
    }

    return next();
  };
}
