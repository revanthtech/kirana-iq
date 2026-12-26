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
const explicitDbUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const localDefaultDbPath = path.join(SERVER_ROOT, 'data', 'kiranaiq-dev.db');

// Use local libSQL file automatically for local development/test when no remote URL is set.
// In production, TURSO_DATABASE_URL must be explicitly provided.
const databaseUrl =
  explicitDbUrl || (nodeEnv !== 'production' ? `file:${localDefaultDbPath}` : '');

function detectDatabaseMode(url) {
  if (!url) return 'unconfigured';
  if (url === ':memory:' || url.startsWith('file:')) return 'local';
  if (url.startsWith('libsql://') || url.startsWith('https://') || url.startsWith('http://')) {
    return 'remote';
  }
  return 'custom';
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  tursoDatabaseUrl: databaseUrl,
  tursoAuthToken: (process.env.TURSO_AUTH_TOKEN || '').trim(),
  databaseMode: detectDatabaseMode(databaseUrl),
  databaseExplicitlyConfigured: Boolean(explicitDbUrl),
  demoAdminPassword: process.env.DEMO_ADMIN_PASSWORD || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  serverRoot: SERVER_ROOT,
};
