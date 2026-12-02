import './load-env';
import { getPool, closePool } from '../src/db';
import { applyMigrations } from '../src/db/migrate';

async function main() {
  const pool = getPool();
  const applied = await applyMigrations(pool);
  console.log('[fermaone-migrate] Applied migrations:', applied.length ? applied.join(', ') : 'none (up to date)');
  await closePool();
}

main().catch((err) => {
  console.error('[fermaone-migrate] Migration failed:', err);
  process.exit(1);
});
