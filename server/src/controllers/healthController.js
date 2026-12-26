import { env } from '../config/env.js';
import { checkDatabaseHealth } from '../config/db.js';

export async function getHealthStatus(req, res) {
  const dbHealth = await checkDatabaseHealth(req.app.locals.dbClient || null);
  const isHealthy = dbHealth.status === 'connected' || dbHealth.status === 'unconfigured';

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    service: 'kirana-iq-api',
    environment: env.nodeEnv,
    databaseConfigured: dbHealth.configured,
    databaseStatus: dbHealth.status,
    databaseMode: dbHealth.mode,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
}
