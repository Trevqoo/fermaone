import './load-env';
import { getPool, closePool } from '../src/db';
import { applyMigrations } from '../src/db/migrate';
import { runDemoSeed } from '../src/db/seed';

async function main() {
  const pool = getPool();
  await applyMigrations(pool);
  const summary = await runDemoSeed();
  console.log('[fermaone-seed] Seed complete:', summary);
  await closePool();
}

main().catch((err) => {
  console.error('[fermaone-seed] Seed failed:', err);
  process.exit(1);
});
