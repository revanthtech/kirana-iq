import { getDbClient } from '../config/db.js';

/**
 * Resolves the database client for a request, allowing isolated test apps
 * to inject a disposable client via `app.locals.dbClient`.
 */
export async function resolveDbClient(req) {
  if (req?.app?.locals?.dbClient) {
    return req.app.locals.dbClient;
  }
  return getDbClient();
}
