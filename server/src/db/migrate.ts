import { env } from '../config/env.js';
import { runMigrations } from './connection.js';

async function main(): Promise<void> {
  if (!env.databaseDirectUrl) {
    console.error(
      '[migrate] Missing DATABASE_DIRECT_URL (or DATABASE_URL) environment variable.'
    );
    process.exit(1);
  }
  console.log('[migrate] Running Neon PostgreSQL schema migrations...');
  await runMigrations(env.databaseDirectUrl);
  console.log('[migrate] Database schema is up to date.');
}

main().catch((err) => {
  console.error(
    '[migrate] Migration failed:',
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
