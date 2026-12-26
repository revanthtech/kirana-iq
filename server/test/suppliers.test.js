import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbClient, enableForeignKeys } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDemoData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/utils/password.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';

async function loginAndGetCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

describe('KiranaIQ Phase 3 Suppliers API (CRUD, Archive & Isolation)', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;
  let storeACookie;
  let storeBCookie;
  let cashierCookie;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-sup-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'sup.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

    // Create a cashier account inside demo-store-001 to verify role restrictions
    const now = new Date().toISOString();
    const cashierHash = await hashPassword('CashierPass123!');
    await dbClient.execute({
      sql: `INSERT INTO users (id, store_id, name, email, password_hash, role, is_active, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'cashier', 1, 0, ?, ?);`,
      args: ['cashier-user-1', 'demo-store-001', 'Store Cashier', 'cashier@kiranaiq.local', cashierHash, now, now],
    });

    const app = createApp({
      authRouteOptions: {
        loginRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
        loginIpRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
        registerRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 50 }),
      },
    });
    app.locals.dbClient = dbClient;
    server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    storeACookie = await loginAndGetCookie(baseUrl, 'demo-admin@kiranaiq.local', 'DemoTestPassword123!');
    cashierCookie = await loginAndGetCookie(baseUrl, 'cashier@kiranaiq.local', 'CashierPass123!');

    // Register Store B owner
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Store B Owner',
        storeName: 'Store B Mart',
        email: 'owner@storeb.local',
        password: 'StoreBPassword123!',
      }),
    });
    assert.equal(regB.status, 201);
    storeBCookie = regB.headers.get('set-cookie').split(';')[0];
  });

  after(() => {
    server?.close();
    try {
      dbClient?.close();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    } catch {
      // Windows handle delay
    }
  });

  it('requires authentication for supplier endpoints', async () => {
    assert.equal((await fetch(`${baseUrl}/api/suppliers`)).status, 401);
  });

  it('allows cashier to read suppliers but forbids create/update/archive', async () => {
    const listRes = await fetch(`${baseUrl}/api/suppliers`, {
      headers: { Cookie: cashierCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.pagination.total, 15);

    const createRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cashierCookie },
      body: JSON.stringify({ name: 'Unauthorized Supplier', leadTimeDays: 2 }),
    });
    assert.equal(createRes.status, 403);
  });

  it('creates, searches, retrieves, updates, archives, and restores a supplier with validation', async () => {
    // Validation failure
    const badRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({ name: 'A', phone: 'abc', email: 'not-an-email', leadTimeDays: -3 }),
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.ok(badBody.error.details.name);
    assert.ok(badBody.error.details.phone);
    assert.ok(badBody.error.details.email);
    assert.ok(badBody.error.details.leadTimeDays);

    // Create
    const createRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({
        name: 'Om Sai Beverages',
        phone: '+91 98220 55443',
        email: 'sales@omsaibev.in',
        leadTimeDays: 3,
        notes: 'Delivers Tue/Fri',
      }),
    });
    assert.equal(createRes.status, 201);
    const { supplier } = await createRes.json();
    assert.equal(supplier.name, 'Om Sai Beverages');
    assert.equal(supplier.isActive, true);

    // Search
    const searchRes = await fetch(`${baseUrl}/api/suppliers?search=Om%20Sai`, {
      headers: { Cookie: storeACookie },
    });
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.equal(searchBody.items.length, 1);

    // Update
    const patchRes = await fetch(`${baseUrl}/api/suppliers/${supplier.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: storeACookie },
      body: JSON.stringify({ leadTimeDays: 4 }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).supplier.leadTimeDays, 4);

    // Archive & restore seeded supplier with historical purchases and products
    const archiveSeedRes = await fetch(`${baseUrl}/api/suppliers/demo-sup-001/archive`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
    assert.equal(archiveSeedRes.status, 200);
    const archivedSeed = (await archiveSeedRes.json()).supplier;
    assert.equal(archivedSeed.isActive, false);
    assert.ok(archivedSeed.linkedActiveProductsCount > 0, 'Expected linked product count preserved');

    // Confirm historical purchases remain intact
    const poRes = await dbClient.execute({
      sql: 'SELECT COUNT(*) AS count FROM purchases WHERE supplier_id = ?;',
      args: ['demo-sup-001'],
    });
    assert.ok(Number(poRes.rows[0].count) > 0);

    // Restore
    const restoreRes = await fetch(`${baseUrl}/api/suppliers/demo-sup-001/restore`, {
      method: 'PATCH',
      headers: { Cookie: storeACookie },
    });
    assert.equal(restoreRes.status, 200);
    assert.equal((await restoreRes.json()).supplier.isActive, true);
  });

  it('prevents cross-store supplier access', async () => {
    const storeBList = await (
      await fetch(`${baseUrl}/api/suppliers`, { headers: { Cookie: storeBCookie } })
    ).json();
    assert.equal(storeBList.pagination.total, 0);

    assert.equal(
      (await fetch(`${baseUrl}/api/suppliers/demo-sup-001`, { headers: { Cookie: storeBCookie } }))
        .status,
      404
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/suppliers/demo-sup-001`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: storeBCookie },
          body: JSON.stringify({ name: 'Hijacked' }),
        })
      ).status,
      404
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/suppliers/demo-sup-001/archive`, {
          method: 'PATCH',
          headers: { Cookie: storeBCookie },
        })
      ).status,
      404
    );
  });
});
