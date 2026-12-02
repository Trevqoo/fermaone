import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import bundledMigrations from './migrations-bundle.json';

interface MigrationEntry {
  version: string;
  sql: string;
}

const MIGRATIONS: MigrationEntry[] = bundledMigrations as MigrationEntry[];

export async function applyMigrations(target: Pool | PGlite): Promise<string[]> {
  const applied: string[] = [];
  const isPglite = 'waitReady' in target && typeof (target as PGlite).exec === 'function';

  if (isPglite) {
    const pgLite = target as PGlite;
    await pgLite.waitReady;
    await pgLite.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    for (const entry of MIGRATIONS) {
      const existing = await pgLite.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [entry.version],
      );
      if (existing.rows.length > 0) continue;
      await pgLite.exec(entry.sql);
      await pgLite.query('INSERT INTO schema_migrations (version) VALUES ($1)', [entry.version]);
      applied.push(entry.version);
    }
    return applied;
  }

  const pool = target as Pool;
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    for (const entry of MIGRATIONS) {
      const existing = await client.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [entry.version],
      );
      if (existing.rows.length > 0) continue;
      await client.query('BEGIN');
      try {
        await client.query(entry.sql);
      } catch (err) {
        const pgErr = err as { code?: string };
        if (entry.version === '0003_rls_app_role.sql' && pgErr?.code === '42501') {
          await client.query('ROLLBACK');
          await client.query('BEGIN');
        } else {
          throw err;
        }
      }
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [
        entry.version,
      ]);
      await client.query('COMMIT');
      applied.push(entry.version);
    }
    return applied;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
