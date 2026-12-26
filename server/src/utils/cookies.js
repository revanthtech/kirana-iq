import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Generates an opaque 256-bit cryptographically random session token
 * and its SHA-256 hex digest for storage.
 */
export function generateSessionToken() {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

/**
 * Parses the HTTP Cookie header without external dependencies.
 */
export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function getSessionCookieFromRequest(req, cookieName = env.cookieName) {
  const cookies = parseCookies(req.headers.cookie);
  const value = cookies[cookieName];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function buildSessionCookieHeader(
  rawToken,
  maxAgeSeconds,
  {
    cookieName = env.cookieName,
    sameSite = env.cookieSameSite,
    secure = env.cookieSecure,
  } = {}
) {
  const parts = [
    `${cookieName}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader({
  cookieName = env.cookieName,
  sameSite = env.cookieSameSite,
  secure = env.cookieSecure,
} = {}) {
  const parts = [
    `${cookieName}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
