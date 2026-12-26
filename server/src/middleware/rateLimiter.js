import { AppError } from '../utils/AppError.js';

/**
 * Bounded, self-cleaning in-memory sliding-window rate limiter.
 *
 * LIMITATION: State is local to a single Node.js process. Multi-instance or
 * horizontally scaled deployments must replace this with a shared store (e.g., Redis).
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 10,
  maxEntries = 5000,
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  message = 'Too many requests. Please try again later.',
} = {}) {
  const buckets = new Map();

  function pruneExpired(now) {
    for (const [key, timestamps] of buckets.entries()) {
      const active = timestamps.filter((ts) => now - ts < windowMs);
      if (active.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, active);
      }
    }
  }

  const cleanupTimer = setInterval(() => {
    pruneExpired(Date.now());
  }, Math.min(windowMs, 5 * 60 * 1000));
  cleanupTimer.unref?.();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown').slice(0, 256);

    let timestamps = buckets.get(key);
    if (timestamps) {
      timestamps = timestamps.filter((ts) => now - ts < windowMs);
    } else {
      if (buckets.size >= maxEntries) {
        pruneExpired(now);
      }
      if (buckets.size >= maxEntries) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      timestamps = [];
    }

    if (timestamps.length >= maxAttempts) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((windowMs - (now - timestamps[0])) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(new AppError(429, 'TOO_MANY_REQUESTS', message));
    }

    timestamps.push(now);
    // Refresh insertion order for basic LRU/FIFO eviction when bounded
    buckets.delete(key);
    buckets.set(key, timestamps);
    return next();
  }

  middleware.reset = () => {
    buckets.clear();
  };

  middleware.getEntryCount = () => buckets.size;

  return middleware;
}
