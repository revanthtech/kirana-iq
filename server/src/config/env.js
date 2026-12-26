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

function parsePositiveInt(rawValue, fallback, { min = 1, max = 720 } = {}) {
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

const rawClientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').trim();
const allowedOrigins = rawClientOrigin
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAME_SITE);
// Browsers reject SameSite=None without Secure; enforce Secure whenever SameSite=None or in production.
const cookieSecure =
  cookieSameSite === 'None' || isProduction || process.env.COOKIE_SECURE === 'true';

const sessionCookieName = cookieSecure ? '__Host-kiranaiq_session' : 'kiranaiq_session';

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  clientOrigin: allowedOrigins[0] || 'http://localhost:5173',
  allowedOrigins,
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
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  geminiTimeoutMs: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 15000, {
    min: 2000,
    max: 60000,
  }),
  serverRoot: SERVER_ROOT,
};
