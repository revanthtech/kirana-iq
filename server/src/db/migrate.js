import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { enableForeignKeys, getDbClient } from '../config/db.js';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Splits a SQL migration file into individual statements while stripping single-line `--` comments.
 */
function splitSqlStatements(sql) {
  const withoutComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

/**
 * Runs all pending versioned SQL migrations in sorted order.
 * Safe to execute repeatedly: already-applied migrations are skipped.
 */
export async function runMigrations(client, { migrationsDir = DEFAULT_MIGRATIONS_DIR } = {}) {
  await enableForeignKeys(client);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedResult = await client.execute('SELECT id FROM schema_migrations ORDER BY id ASC;');
  const appliedIds = new Set(appliedResult.rows.map((row) => String(row.id)));

  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const applied = [];
  const skipped = [];

  for (const fileName of files) {
    const migrationId = fileName.replace(/\.sql$/, '');
    if (appliedIds.has(migrationId)) {
      skipped.push(migrationId);
      continue;
    }

    const filePath = path.join(migrationsDir, fileName);
    const sqlContent = fs.readFileSync(filePath, 'utf8');
    const statements = splitSqlStatements(sqlContent);
    const tx = await client.transaction('write');

    try {
      for (const statement of statements) {
        await tx.execute(statement);
      }

      await tx.execute({
        sql: 'INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?);',
        args: [migrationId, fileName, new Date().toISOString()],
      });

      await tx.commit();
      applied.push(migrationId);
    } catch (error) {
      await tx.rollback();
      throw new Error(`Migration ${fileName} failed and was rolled back: ${error.message}`, {
        cause: error,
      });
    }
  }

  return { applied, skipped };
}

async function runCli() {
  let client = null;
  try {
    client = await getDbClient();
    const result = await runMigrations(client);
    console.log(
      `[KiranaIQ DB Migrate] Mode: ${env.databaseMode} | Applied: ${result.applied.length} | Skipped: ${result.skipped.length}`
    );
    if (result.applied.length > 0) {
      console.log(`[KiranaIQ DB Migrate] Applied migrations: ${result.applied.join(', ')}`);
    }
  } catch (error) {
    console.error('[KiranaIQ DB Migrate Error]', error.message);
    process.exitCode = 1;
  } finally {
    client?.close?.();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
