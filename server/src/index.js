import { config, DEMO_ACCOUNTS } from './config.js';
import { getDb, migrate, closeDb } from './db.js';
import { createApp } from './app.js';
import { seedDatabase } from './seed.js';
import { closeAllStreams } from './services/live.js';
import { startExpiryWorker, stopExpiryWorker } from './worker.js';

function bootstrap() {
  migrate();
  const userCount = getDb().prepare('SELECT COUNT(*) AS total FROM users').get().total;

  if (config.seedOnStart) {
    const result = seedDatabase();
    if (!result.skipped) {
      console.log(
        `[seed] database seeded with ${result.counts.seats.toLocaleString('en-IN')} seats across ${result.counts.events} events`,
      );
    }
  } else if (userCount === 0) {
    console.warn('[seed] database is empty and SEED_ON_START=false. Create an account through the app.');
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log('');
    console.log('  ◈  SeatPulse API');
    console.log(`     ${config.env} · http://localhost:${config.port}`);
    console.log(`     health: http://localhost:${config.port}/api/health`);
    console.log(`     client: ${config.clientOrigin}`);
    if (!config.isProduction) {
      console.log('');
      console.log('     Demo accounts');
      for (const account of DEMO_ACCOUNTS) {
        console.log(`       ${account.role.padEnd(9)} ${account.email} / ${account.password}`);
      }
    }
    console.log('');
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${config.port} is already in use. Stop the other process or set PORT in server/.env.`);
      process.exit(1);
    }
    console.error('[server] failed to start', error);
    process.exit(1);
  });

  startExpiryWorker();

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[server] ${signal} received, shutting down…`);
    stopExpiryWorker();
    closeAllStreams();
    server.close(() => {
      closeDb();
      console.log('[server] closed cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection', reason);
  });

  return server;
}

bootstrap();
