import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { createApiRoutes } from './routes/index.js';
import { createOriginGuard } from './middleware/originCheck.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp({ authRouteOptions, originGuardOptions } = {}) {
  const app = express();

  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / non-browser requests with no Origin header
        if (!origin) return callback(null, true);
        if (env.allowedOrigins.includes(origin.replace(/\/$/, ''))) {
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
      phase: 'Phase 3 - Auth, Products & Suppliers',
      health: '/api/health',
    });
  });

  app.use('/api', createApiRoutes({ authRouteOptions }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
