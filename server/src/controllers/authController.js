import { resolveDbClient } from '../utils/dbResolver.js';
import {
  buildSessionCookieHeader,
  buildClearSessionCookieHeader,
  getSessionCookieFromRequest,
} from '../utils/cookies.js';
import { validateRegisterInput, validateLoginInput } from '../validators/authValidator.js';
import {
  registerOwnerAccount,
  loginWithPassword,
  logoutSession,
} from '../services/authService.js';

export async function register(req, res) {
  const input = validateRegisterInput(req.body);
  const db = await resolveDbClient(req);
  const result = await registerOwnerAccount(db, input, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip || req.socket?.remoteAddress,
  });

  res.setHeader('Set-Cookie', buildSessionCookieHeader(result.rawToken, result.maxAgeSeconds));
  res.status(201).json({
    user: result.user,
    store: result.store,
  });
}

export async function login(req, res) {
  const input = validateLoginInput(req.body);
  const db = await resolveDbClient(req);
  const result = await loginWithPassword(db, input, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip || req.socket?.remoteAddress,
  });

  res.setHeader('Set-Cookie', buildSessionCookieHeader(result.rawToken, result.maxAgeSeconds));
  res.status(200).json({
    user: result.user,
    store: result.store,
  });
}

export async function logout(req, res) {
  const db = await resolveDbClient(req);
  const rawToken = getSessionCookieFromRequest(req);
  await logoutSession(db, rawToken);

  res.setHeader('Set-Cookie', buildClearSessionCookieHeader());
  res.status(200).json({ loggedOut: true });
}

export function getMe(req, res) {
  res.status(200).json({
    user: req.auth.user,
    store: req.auth.store,
  });
}
