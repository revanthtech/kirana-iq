import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { createApiRoutes } from './routes/index.js';
import { createOriginGuard } from './middleware/originCheck.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (env.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function createApp({ authRouteOptions, aiRouteOptions, originGuardOptions } = {}) {
  const app = express();
  app.disable('x-powered-by');

  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(securityHeaders);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / non-browser requests with no Origin header
        if (!origin) return callback(null, true);
        let normalized = null;
        try {
          normalized = new URL(origin).origin;
        } catch {
          return callback(null, false);
        }
        if (env.allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(createOriginGuard(originGuardOptions));

  app.get('/', (_req, res) => {
    res.json({
      name: 'KiranaIQ API',
      version: '0.9.0',
      health: '/api/health',
    });
  });

  app.use('/api', createApiRoutes({ authRouteOptions, aiRouteOptions }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
