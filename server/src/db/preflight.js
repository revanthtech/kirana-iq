import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, getProductionConfigWarnings } from '../config/env.js';
import { checkDatabaseHealth, getDbClient, closeDbClient } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Non-destructive staging/production preflight check.
 * Never prints URLs, auth tokens, API keys, or sensitive values.
 */
async function runPreflight() {
  console.log('[KiranaIQ Preflight] Environment:', env.nodeEnv);
  console.log('[KiranaIQ Preflight] DB Mode:', env.databaseMode);
  console.log(
    '[KiranaIQ Preflight] Cookie:',
    `name=${env.cookieName} sameSite=${env.cookieSameSite} secure=${env.cookieSecure}`
  );
  console.log('[KiranaIQ Preflight] Allowed origins count:', env.allowedOrigins.length);
  console.log('[KiranaIQ Preflight] Gemini AI configured:', Boolean(env.geminiApiKey));

  const warnings = getProductionConfigWarnings(env);
  for (const w of warnings) {
    console.warn('[KiranaIQ Preflight WARNING]', w);
  }

  const health = await checkDatabaseHealth();
  console.log('[KiranaIQ Preflight] DB Health:', health.status);
  if (health.status !== 'connected') {
    process.exitCode = 1;
    await closeDbClient();
    return;
  }

  const client = await getDbClient();
  const expectedFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => f.replace(/\.sql$/, ''))
    .sort();

  const tablesRes = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations';"
  );
  if (tablesRes.rows.length === 0) {
    console.error('[KiranaIQ Preflight ERROR] schema_migrations table missing. Run db:migrate first.');
    process.exitCode = 1;
    await closeDbClient();
    return;
  }

  const appliedRes = await client.execute('SELECT id FROM schema_migrations ORDER BY id ASC;');
  const applied = new Set(appliedRes.rows.map((r) => String(r.id)));
  const pending = expectedFiles.filter((id) => !applied.has(id));

  console.log(`[KiranaIQ Preflight] Migrations applied: ${applied.size}/${expectedFiles.length}`);
  if (pending.length > 0) {
    console.error('[KiranaIQ Preflight ERROR] Pending migrations:', pending.join(', '));
    process.exitCode = 1;
  } else {
    console.log('[KiranaIQ Preflight] All migrations applied cleanly.');
  }

  await closeDbClient();
}

runPreflight().catch(async (err) => {
  console.error('[KiranaIQ Preflight Error]', err.message);
  await closeDbClient();
  process.exitCode = 1;
});
