import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '../..');

// Load server/.env when present (works whether invoked from repo root or server/)
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const explicitDbUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const localDefaultDbPath = path.join(SERVER_ROOT, 'data', 'kiranaiq-dev.db');

// Use local libSQL file automatically for local development/test when no remote URL is set.
// In production, TURSO_DATABASE_URL must be explicitly provided.
const databaseUrl =
  explicitDbUrl || (!isProduction ? `file:${localDefaultDbPath}` : '');

function detectDatabaseMode(url) {
  if (!url) return 'unconfigured';
  if (url === ':memory:' || url.startsWith('file:')) return 'local';
  if (url.startsWith('libsql://') || url.startsWith('https://') || url.startsWith('http://')) {
    return 'remote';
  }
  return 'custom';
}

function normalizeSameSite(rawValue) {
  const value = (rawValue || 'lax').trim().toLowerCase();
  if (value === 'none') return 'None';
  if (value === 'strict') return 'Strict';
  return 'Lax';
}

function normalizeOrigin(rawOrigin) {
  const trimmed = String(rawOrigin || '').trim();
  if (!trimmed) return null;
  if (trimmed === '*') return '*';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/$/, '');
  }
}

function parsePositiveInt(rawValue, fallback, { min = 1, max = 720 } = {}) {
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

const rawClientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').trim();
const allowedOrigins = rawClientOrigin
  .split(',')
  .map((o) => normalizeOrigin(o))
  .filter((o) => Boolean(o) && o !== '*');

const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAME_SITE);
// Browsers reject SameSite=None without Secure; enforce Secure whenever SameSite=None or in production.
const cookieSecure =
  cookieSameSite === 'None' || isProduction || process.env.COOKIE_SECURE === 'true';

const sessionCookieName = cookieSecure ? '__Host-kiranaiq_session' : 'kiranaiq_session';

/**
 * Returns non-secret configuration warnings for production/staging deployments.
 */
export function getProductionConfigWarnings(cfg = env) {
  if (!cfg.isProduction) return [];
  const warnings = [];

  if (!cfg.tursoDatabaseUrl) {
    warnings.push('TURSO_DATABASE_URL is missing in production; /api/health will report unconfigured.');
  } else if (cfg.databaseMode === 'local') {
    warnings.push('TURSO_DATABASE_URL points to a local file in production; Render disks are ephemeral unless mounted.');
  } else if (cfg.databaseMode === 'remote' && !cfg.tursoAuthToken) {
    warnings.push('TURSO_AUTH_TOKEN is missing for remote Turso URL.');
  }

  if (cfg.allowedOrigins.length === 0) {
    warnings.push('CLIENT_ORIGIN has no valid explicit origins; CORS and CSRF checks will reject browser requests.');
  } else if (cfg.allowedOrigins.some((o) => /localhost|127\.0\.0\.1/i.test(o))) {
    warnings.push('CLIENT_ORIGIN still contains a localhost origin in production.');
  }

  if (cfg.rawClientOriginHasWildcard) {
    warnings.push('Wildcard "*" was ignored in CLIENT_ORIGIN because credentials require exact origins.');
  }

  if (!cfg.geminiApiKey) {
    warnings.push('GEMINI_API_KEY is unset; /api/ai/ask will run in deterministic_fallback mode.');
  }

  return warnings;
}

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  clientOrigin: allowedOrigins[0] || 'http://localhost:5173',
  allowedOrigins,
  rawClientOriginHasWildcard: rawClientOrigin.split(',').some((o) => o.trim() === '*'),
  trustProxy: isProduction || process.env.TRUST_PROXY === 'true',
  cookieName: sessionCookieName,
  cookieSameSite,
  cookieSecure,
  sessionTtlHours: parsePositiveInt(process.env.SESSION_TTL_HOURS, 24, { min: 1, max: 720 }),
  rememberSessionTtlDays: parsePositiveInt(process.env.REMEMBER_SESSION_TTL_DAYS, 14, {
    min: 1,
    max: 90,
  }),
  tursoDatabaseUrl: databaseUrl,
  tursoAuthToken: (process.env.TURSO_AUTH_TOKEN || '').trim(),
  databaseMode: detectDatabaseMode(databaseUrl),
  databaseExplicitlyConfigured: Boolean(explicitDbUrl),
  demoAdminPassword: process.env.DEMO_ADMIN_PASSWORD || '',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim(),
  geminiTimeoutMs: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 30000, {
    min: 2000,
    max: 60000,
  }),
  serverRoot: SERVER_ROOT,
};
