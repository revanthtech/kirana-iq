import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError, isUniqueConstraintError } from '../utils/AppError.js';
import { hashPassword, verifyPassword, verifyDummyPassword } from '../utils/password.js';
import { generateSessionToken, hashSessionToken } from '../utils/cookies.js';
import { findUserAuthByEmail, createUser } from '../repositories/userRepository.js';
import { createStore } from '../repositories/storeRepository.js';
import {
  createSession,
  revokeSessionByTokenHash,
} from '../repositories/sessionRepository.js';

function sanitizeUserResponse(user) {
  return {
    id: user.id,
    storeId: user.storeId,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    isDemo: user.isDemo,
  };
}

function sanitizeStoreResponse(store) {
  return {
    id: store.id,
    name: store.name,
    code: store.code,
    city: store.city,
    state: store.state,
    currency: store.currency,
    timezone: store.timezone,
    isDemo: store.isDemo,
  };
}

function computeSessionMaxAgeSeconds(remember = false) {
  return remember
    ? env.rememberSessionTtlDays * 24 * 60 * 60
    : env.sessionTtlHours * 60 * 60;
}

function extractClientMeta(meta = {}) {
  return {
    userAgent: meta.userAgent ? String(meta.userAgent).slice(0, 255) : null,
    ipAddress: meta.ipAddress ? String(meta.ipAddress).slice(0, 64) : null,
  };
}

function generateStoreCode() {
  return `STORE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Registers a brand-new isolated store, owner account, and revocable session atomically.
 * Public registration can never attach to an existing store or choose a privileged role.
 */
export async function registerOwnerAccount(db, input, clientMeta = {}) {
  const existing = await findUserAuthByEmail(db, input.email);
  if (existing) {
    throw new AppError(
      409,
      'EMAIL_ALREADY_REGISTERED',
      'An account with this email address already exists.'
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const maxAgeSeconds = computeSessionMaxAgeSeconds(false);
  const expiresAtIso = new Date(now.getTime() + maxAgeSeconds * 1000).toISOString();

  const storeId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const storeCode = generateStoreCode();
  const passwordHash = await hashPassword(input.password);
  const { rawToken, tokenHash } = generateSessionToken();
  const { userAgent, ipAddress } = extractClientMeta(clientMeta);

  const storeRecord = {
    id: storeId,
    name: input.storeName,
    code: storeCode,
    city: input.city,
    state: input.state,
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    isDemo: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const userRecord = {
    id: userId,
    storeId,
    name: input.name,
    email: input.email,
    passwordHash,
    role: 'owner',
    isActive: true,
    isDemo: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const tx = await db.transaction('write');
  try {
    await createStore(tx, storeRecord);
    await createUser(tx, userRecord);
    await createSession(tx, {
      id: sessionId,
      userId,
      storeId,
      tokenHash,
      expiresAt: expiresAtIso,
      userAgent,
      ipAddress,
      createdAt: nowIso,
      lastSeenAt: nowIso,
    });
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email address already exists.'
      );
    }
    throw error;
  }

  return {
    rawToken,
    maxAgeSeconds,
    user: sanitizeUserResponse(userRecord),
    store: sanitizeStoreResponse(storeRecord),
  };
}

/**
 * Authenticates an existing active user and creates a new revocable server-side session.
 * Returns identical generic errors for unknown email, wrong password, or inactive account.
 */
export async function loginWithPassword(db, input, clientMeta = {}) {
  const authRecord = await findUserAuthByEmail(db, input.email);

  if (!authRecord) {
    await verifyDummyPassword();
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const passwordMatches = await verifyPassword(input.password, authRecord.passwordHash);
  if (!passwordMatches || !authRecord.user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const maxAgeSeconds = computeSessionMaxAgeSeconds(input.remember);
  const expiresAtIso = new Date(now.getTime() + maxAgeSeconds * 1000).toISOString();

  const { rawToken, tokenHash } = generateSessionToken();
  const { userAgent, ipAddress } = extractClientMeta(clientMeta);

  await createSession(db, {
    id: crypto.randomUUID(),
    userId: authRecord.user.id,
    storeId: authRecord.store.id,
    tokenHash,
    expiresAt: expiresAtIso,
    userAgent,
    ipAddress,
    createdAt: nowIso,
    lastSeenAt: nowIso,
  });

  return {
    rawToken,
    maxAgeSeconds,
    user: sanitizeUserResponse(authRecord.user),
    store: sanitizeStoreResponse(authRecord.store),
  };
}

/**
 * Revokes an active session token in the database. Safe to call even if token is already invalid.
 */
export async function logoutSession(db, rawToken) {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await revokeSessionByTokenHash(db, tokenHash, new Date().toISOString());
}
