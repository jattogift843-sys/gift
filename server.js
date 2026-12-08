import { createApp } from './src/app.js';
import { config } from './src/config/index.js';
import { ensureSeed } from './src/db/seed.js';
import { startScheduler } from './src/jobs/scheduler.js';
import { startWatchdog } from './src/utils/watchdog.js';
import { closeDatabase } from './src/db/client.js';

/**
 * Render's free plan puts the service to sleep after 15 quiet minutes, and the next visitor then waits for it to
 * start up again. A request to our own public address every 10 minutes counts as traffic and keeps it awake.
 */
function keepAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  if (config.env !== 'production' || !url) return;
  setInterval(() => {
    fetch(`${url}/api/health`, { signal: AbortSignal.timeout(20000) }).catch(() => {});
  }, 10 * 60 * 1000).unref();
}

async function main() {
  const app = createApp();
  startScheduler();
  if (config.env === 'production') startWatchdog();
  keepAwake();

  const server = app.listen(config.port, () => {
    const { port } = server.address();
    console.log('');
    console.log('  MT5 Smart Market');
    console.log(`  ─ Frontend & API : http://localhost:${port}`);
    console.log(`  ─ Admin console  : http://localhost:${port}/admin`);
    // never print credentials into production logs
    if (config.env !== 'production') {
      console.log(`  ─ Admin login    : ${config.admin.email} / ${config.admin.password}`);
      console.log(`  ─ Member login   : ${process.env.MEMBER_EMAIL || 'member@mt5smartmarket.com'} / ${process.env.MEMBER_PASSWORD || 'Member@12345'}`);
    }
    console.log('');
  });

  // Keep long-lived sockets from outliving a deploy, and never let one bad request take the process down.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 70000;

  // Graceful shutdown (Render sends SIGTERM on every deploy/restart): stop taking requests, let in-flight ones
  // finish, then close the database pool cleanly so no connection is left stuck on the Supabase side.
  let closing = false;
  const shutdown = (sig) => {
    if (closing) return;
    closing = true;
    console.log(`[shutdown] ${sig} received — draining`);
    const force = setTimeout(() => process.exit(0), 10000);
    force.unref?.();
    server.close(async () => {
      await closeDatabase().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason?.message || reason));
  process.on('uncaughtException', (err) => console.error('[uncaughtException]', err?.stack || err));

  // Run database warmup and seed checks asynchronously in the background so boot is non-blocking
  Promise.resolve().then(async () => {
    try {
      await ensureSeed();
      console.log('[db] Database pool & seed check complete.');
    } catch (err) {
      console.error('[seed] Warning during initial seed:', err?.message || err);
    }
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
