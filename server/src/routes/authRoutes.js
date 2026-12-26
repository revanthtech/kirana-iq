import { Router } from 'express';
import { register, login, logout, getMe } from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { normalizeEmail } from '../validators/authValidator.js';

export function createAuthRoutes({
  loginRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 10,
    keyGenerator: (req) =>
      `${req.ip || req.socket?.remoteAddress || 'unknown'}:${normalizeEmail(req.body?.email)}`,
    message: 'Too many sign-in attempts. Please wait before trying again.',
  }),
  loginIpRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 30,
    keyGenerator: (req) => req.ip || req.socket?.remoteAddress || 'unknown',
    message: 'Too many sign-in attempts from this network. Please wait before trying again.',
  }),
  registerRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxAttempts: 5,
    keyGenerator: (req) => req.ip || req.socket?.remoteAddress || 'unknown',
    message: 'Too many registration attempts. Please wait before trying again.',
  }),
} = {}) {
  const router = Router();

  router.post('/register', registerRateLimiter, register);
  router.post('/login', loginIpRateLimiter, loginRateLimiter, login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, getMe);

  return router;
}

export default createAuthRoutes();
