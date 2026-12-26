import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

// Precomputed valid-format dummy hash so unknown-email lookups still spend scrypt CPU time.
const DUMMY_SALT = 'kiranaiq-dummy-timing-salt-v1';
const DUMMY_HASH_HEX = '0'.repeat(KEY_LENGTH * 2);

/**
 * Hashes a plaintext password using async crypto.scrypt with a unique random 16-byte salt.
 * Output format: `scrypt:<salt>:<hexHash>` (compatible with Phase 2 seeded demo user).
 */
export async function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(plainPassword, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt:<salt>:<hexHash>` value
 * using constant-time comparison. Never logs passwords or hashes.
 */
export async function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') {
    await scryptAsync('timing-equalization', DUMMY_SALT, KEY_LENGTH, SCRYPT_OPTIONS);
    return false;
  }

  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    await scryptAsync('timing-equalization', DUMMY_SALT, KEY_LENGTH, SCRYPT_OPTIONS);
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !/^[0-9a-f]+$/i.test(expectedHex) || expectedHex.length !== KEY_LENGTH * 2) {
    await scryptAsync('timing-equalization', DUMMY_SALT, KEY_LENGTH, SCRYPT_OPTIONS);
    return false;
  }

  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  const actualBuffer = await scryptAsync(plainPassword, salt, KEY_LENGTH, SCRYPT_OPTIONS);

  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

/**
 * Burns the equivalent scrypt verification time when an account does not exist.
 */
export async function verifyDummyPassword() {
  await verifyPassword('timing-equalization', `scrypt:${DUMMY_SALT}:${DUMMY_HASH_HEX}`);
  return false;
}
