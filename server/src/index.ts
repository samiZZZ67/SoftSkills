import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase, initDatabase } from './db/connection.js';
import { startScheduler, stopScheduler } from './scheduler/deliveryScheduler.js';

async function bootstrap(): Promise<void> {
  await initDatabase();

  const app = createApp();
  const server = app.listen(env.port, env.host, () => {
    console.log(
      `[server] Listening on http://${env.host}:${env.port} (model: ${env.geminiModel})`
    );
    startScheduler(30000);
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down cleanly...`);
    stopScheduler();
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

bootstrap().catch((err) => {
  console.error(
    '[server] Fatal startup error:',
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
