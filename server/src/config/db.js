import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { env } from './env.js';

let dbClient = null;
let dbInitialized = false;

function ensureLocalDirectoryExists(url) {
  if (!url || !url.startsWith('file:')) return;
  const rawPath = url.slice('file:'.length);
  if (!rawPath || rawPath === ':memory:') return;
  const dir = path.dirname(path.resolve(rawPath));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Creates a new @libsql/client instance. Useful for isolated tests and scripts.
 */
export function createDbClient({ url = env.tursoDatabaseUrl, authToken = env.tursoAuthToken } = {}) {
  if (!url) {
    throw new Error(
      'Database is not configured. Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN for remote Turso) in server/.env.'
    );
  }

  ensureLocalDirectoryExists(url);

  return createClient({
    url,
    authToken: authToken || undefined,
  });
}

/**
 * Ensures SQLite/libSQL enforces foreign keys on the given client.
 */
export async function enableForeignKeys(client) {
  await client.execute('PRAGMA foreign_keys = ON;');
}

/**
 * Returns the shared @libsql/client instance and ensures foreign-key enforcement is enabled.
 */
export async function getDbClient() {
  if (!dbClient) {
    dbClient = createDbClient();
  }
  if (!dbInitialized) {
    await enableForeignKeys(dbClient);
    dbInitialized = true;
  }
  return dbClient;
}

/**
 * Gracefully closes the shared database client during server shutdown.
 */
export async function closeDbClient() {
  if (!dbClient) return;
  try {
    dbClient.close?.();
  } finally {
    dbClient = null;
    dbInitialized = false;
  }
}

/**
 * Performs a lightweight connectivity check without exposing credentials, tokens, or URLs.
 */
export async function checkDatabaseHealth(clientOverride = null) {
  const configured = clientOverride ? true : Boolean(env.tursoDatabaseUrl);
  const mode = clientOverride ? 'test' : env.databaseMode;

  if (!configured) {
    return {
      configured: false,
      status: 'unconfigured',
      mode,
    };
  }

  try {
    const client = clientOverride || (await getDbClient());
    await client.execute('SELECT 1 AS ok;');
    return {
      configured: true,
      status: 'connected',
      mode,
    };
  } catch {
    return {
      configured: true,
      status: 'disconnected',
      mode,
    };
  }
}
