import { env } from '../config/env.js';

export function getHealthStatus(req, res) {
  res.status(200).json({
    status: 'ok',
    service: 'kirana-iq-api',
    environment: env.nodeEnv,
    databaseConfigured: Boolean(env.tursoDatabaseUrl),
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
}
