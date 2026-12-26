import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { getAiStatusHandler, createAskAiHandler } from '../controllers/aiController.js';

export function createAiRoutes({ askRateLimiter, aiServiceOptions } = {}) {
  const router = Router();

  const limiter =
    askRateLimiter ||
    createRateLimiter({
      windowMs: 5 * 60 * 1000,
      maxAttempts: 20,
      keyGenerator: (req) => `ai:${req.auth?.userId || req.ip || 'unknown'}`,
      message: 'Too many AI assistant requests. Please wait a few minutes and try again.',
    });

  router.use(requireAuth);

  router.get('/status', getAiStatusHandler);
  router.post('/ask', limiter, createAskAiHandler(aiServiceOptions));

  return router;
}

export default createAiRoutes();
