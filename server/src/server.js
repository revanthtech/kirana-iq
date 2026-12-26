import { env, getProductionConfigWarnings } from './config/env.js';
import { closeDbClient } from './config/db.js';
import { createApp } from './app.js';

const app = createApp();

for (const warning of getProductionConfigWarnings(env)) {
  console.warn(`[KiranaIQ Config Warning] ${warning}`);
}

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(
    `KiranaIQ API listening on port ${env.port} (${env.nodeEnv} | db=${env.databaseMode} | cookie=${env.cookieSameSite}${env.cookieSecure ? '/Secure' : ''})`
  );
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[KiranaIQ] Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await closeDbClient();
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(1);
  }, 10_000).unref?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
