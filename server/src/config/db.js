import { createClient } from '@libsql/client';
import { env } from './env.js';

let dbClient = null;

/**
 * Returns a shared @libsql/client instance once TURSO_DATABASE_URL is configured.
 * Kept lazy in Phase 0 so the server can boot and serve /api/health without live DB credentials.
 */
export function getDbClient() {
  if (!env.tursoDatabaseUrl) {
    throw new Error(
      'Database is not configured. Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN for remote Turso) in server/.env.'
    );
  }

  if (!dbClient) {
    dbClient = createClient({
      url: env.tursoDatabaseUrl,
      authToken: env.tursoAuthToken || undefined,
    });
  }

  return dbClient;
}
