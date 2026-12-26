import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbClient, enableForeignKeys } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDemoData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import { hashSessionToken } from '../src/utils/cookies.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';

function extractCookiePair(res) {
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'Expected Set-Cookie header');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=/i);
  return {
    full: setCookie,
    pair: setCookie.split(';')[0],
    value: decodeURIComponent(setCookie.split(';')[0].split('=').slice(1).join('=')),
  };
}

describe('KiranaIQ Phase 3 Authentication & Security', () => {
  let tempDir;
  let dbClient;
  let server;
  let baseUrl;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiranaiq-auth-test-'));
    dbClient = createDbClient({ url: `file:${path.join(tempDir, 'auth.db')}`, authToken: '' });
    await enableForeignKeys(dbClient);
    await runMigrations(dbClient);
    await seedDemoData(dbClient, { adminPassword: 'DemoTestPassword123!' });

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
      // Windows SQLite handle release delay
    }
  });

  it('registers a new store, owner account, and hashed revocable session atomically', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Asha Deshmukh',
        storeName: 'Asha Fresh Mart',
        email: '  Asha@FreshMart.in ',
        password: 'StrongPassword#2026',
        city: 'Pune',
        state: 'Maharashtra',
      }),
    });

    assert.equal(res.status, 201);
    const cookie = extractCookiePair(res);
    const body = await res.json();

    assert.equal(body.user.email, 'asha@freshmart.in');
    assert.equal(body.user.role, 'owner');
    assert.equal(body.store.name, 'Asha Fresh Mart');
    assert.equal(body.store.isDemo, false);
    assert.equal(body.user.passwordHash, undefined);
    assert.equal(body.user.password_hash, undefined);

    // Ensure raw session token is NOT stored in DB (only SHA-256 hash)
    const tokenHash = hashSessionToken(cookie.value);
    const sesRes = await dbClient.execute({
      sql: 'SELECT token_hash FROM sessions WHERE user_id = ? LIMIT 1;',
      args: [body.user.id],
    });
    assert.equal(sesRes.rows.length, 1);
    assert.equal(String(sesRes.rows[0].token_hash), tokenHash);
    assert.notEqual(String(sesRes.rows[0].token_hash), cookie.value);

    // GET /api/auth/me works with session cookie
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie.pair },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.id, body.user.id);
    assert.equal(meBody.store.id, body.store.id);
  });

  it('blocks duplicate emails regardless of letter case', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Duplicate User',
        storeName: 'Dup Mart',
        email: 'ASHA@FRESHMART.IN',
        password: 'AnotherPassword123!',
      }),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error.code, 'EMAIL_ALREADY_REGISTERED');
  });

  it('rejects client-supplied privileged role or existing storeId during registration', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sneaky User',
        storeName: 'Sneaky Mart',
        email: 'sneaky@mart.in',
        password: 'ValidPassword123!',
        role: 'owner',
        storeId: 'demo-store-001',
      }),
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.ok(body.error.details.role);
    assert.ok(body.error.details.storeId);
  });

  it('authenticates the existing Phase 2 seeded demo user seamlessly', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'DEMO-ADMIN@kiranaiq.local',
        password: 'DemoTestPassword123!',
      }),
    });

    assert.equal(res.status, 200);
    const cookie = extractCookiePair(res);
    const body = await res.json();
    assert.equal(body.user.email, 'demo-admin@kiranaiq.local');
    assert.equal(body.store.code, 'STORE-001');
    assert.equal(body.store.isDemo, true);

    // Logout revokes session server-side immediately
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie.pair },
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/i);

    // Replaying revoked cookie must fail with 401
    const replayRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie.pair },
    });
    assert.equal(replayRes.status, 401);
  });

  it('returns identical generic 401 errors for unknown email, wrong password, and inactive user', async () => {
    const badEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'missing@nowhere.local', password: 'WrongPassword123!' }),
    });
    const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'asha@freshmart.in', password: 'WrongPassword123!' }),
    });

    assert.equal(badEmailRes.status, 401);
    assert.equal(badPassRes.status, 401);
    const badEmailBody = await badEmailRes.json();
    const badPassBody = await badPassRes.json();
    assert.deepEqual(badEmailBody, badPassBody);
    assert.equal(badEmailBody.error.code, 'INVALID_CREDENTIALS');

    // Mark user inactive temporarily
    await dbClient.execute({
      sql: 'UPDATE users SET is_active = 0 WHERE LOWER(email) = LOWER(?);',
      args: ['asha@freshmart.in'],
    });
    const inactiveRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'asha@freshmart.in', password: 'StrongPassword#2026' }),
    });
    assert.equal(inactiveRes.status, 401);
    assert.deepEqual(await inactiveRes.json(), badEmailBody);

    await dbClient.execute({
      sql: 'UPDATE users SET is_active = 1 WHERE LOWER(email) = LOWER(?);',
      args: ['asha@freshmart.in'],
    });
  });

  it('rejects expired sessions with 401', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'asha@freshmart.in', password: 'StrongPassword#2026' }),
    });
    const cookie = extractCookiePair(loginRes);
    const tokenHash = hashSessionToken(cookie.value);

    await dbClient.execute({
      sql: 'UPDATE sessions SET expires_at = ? WHERE token_hash = ?;',
      args: ['2020-01-01T00:00:00.000Z', tokenHash],
    });

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie.pair },
    });
    assert.equal(meRes.status, 401);
  });

  it('enforces exact Origin CSRF protection on state-changing requests (including SameSite=None)', async () => {
    const badOriginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ email: 'asha@freshmart.in', password: 'StrongPassword#2026' }),
    });
    assert.equal(badOriginRes.status, 403);
    const badOriginBody = await badOriginRes.json();
    assert.equal(badOriginBody.error.code, 'ORIGIN_NOT_ALLOWED');

    // Separate app instance configured with SameSite=None requires Origin when cookie is present
    const strictApp = createApp({
      originGuardOptions: {
        allowedOrigins: ['https://app.kiranaiq.in'],
        sameSite: 'None',
        cookieName: 'kiranaiq_session',
      },
    });
    strictApp.locals.dbClient = dbClient;
    const strictSrv = strictApp.listen(0, '127.0.0.1');
    await new Promise((r) => strictSrv.once('listening', r));
    try {
      const strictUrl = `http://127.0.0.1:${strictSrv.address().port}`;
      const missingOriginRes = await fetch(`${strictUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: 'kiranaiq_session=some-cookie-value' },
      });
      assert.equal(missingOriginRes.status, 403);
      const missingBody = await missingOriginRes.json();
      assert.equal(missingBody.error.code, 'ORIGIN_REQUIRED');
    } finally {
      strictSrv.close();
    }
  });

  it('enforces bounded login rate limiting with 429 and Retry-After', async () => {
    const limitedApp = createApp({
      authRouteOptions: {
        loginRateLimiter: createRateLimiter({
          windowMs: 60_000,
          maxAttempts: 2,
          maxEntries: 2,
          keyGenerator: (req) => String(req.body?.email || 'ip'),
        }),
        loginIpRateLimiter: createRateLimiter({ windowMs: 60_000, maxAttempts: 10 }),
      },
    });
    limitedApp.locals.dbClient = dbClient;
    const limitedSrv = limitedApp.listen(0, '127.0.0.1');
    await new Promise((r) => limitedSrv.once('listening', r));

    try {
      const url = `http://127.0.0.1:${limitedSrv.address().port}/api/auth/login`;
      const payload = JSON.stringify({ email: 'ratelimit@test.in', password: 'WrongPassword!' });
      const opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload };

      assert.equal((await fetch(url, opts)).status, 401);
      assert.equal((await fetch(url, opts)).status, 401);
      const third = await fetch(url, opts);
      assert.equal(third.status, 429);
      assert.ok(Number(third.headers.get('retry-after')) >= 1);
    } finally {
      limitedSrv.close();
    }
  });
});
