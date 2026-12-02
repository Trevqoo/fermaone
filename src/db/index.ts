import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import type { PGlite } from '@electric-sql/pglite';
import * as schema from './schema';

export type FermaDrizzleDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

export interface QueryExecutor {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
  exec?(sql: string): Promise<unknown>;
}

export interface TxContext {
  db: FermaDrizzleDb;
  client: QueryExecutor;
  organizationId: string | null;
  userId: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

declare global {
  var __fermaonePool: Pool | undefined;
  var __fermaoneTestPglite: PGlite | undefined;
  var __fermaoneEmbeddedPglite: PGlite | undefined;
  var __fermaoneEmbeddedInitPromise: Promise<PGlite> | undefined;
  var __fermaoneRemoteInitPromise: Promise<void> | undefined;
  var __fermaoneBootstrapping: boolean | undefined;
  var __fermaoneHasAppRole: boolean | undefined;
}

export function setTestPglite(instance: PGlite | undefined): void {
  globalThis.__fermaoneTestPglite = instance;
}

function resolveRemoteConnectionString(): string | null {
  const raw = process.env.NETLIFY_DB_URL || process.env.DATABASE_URL || '';
  if (!raw) return null;
  const isLocal = raw.includes('127.0.0.1') || raw.includes('localhost');
  const isServerless =
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.VERCEL);
  if (isServerless && isLocal) {
    return null;
  }
  return raw;
}

function shouldUseEmbeddedServerlessPglite(): boolean {
  if (globalThis.__fermaoneTestPglite) return false;
  const remote = resolveRemoteConnectionString();
  if (remote) return false;
  const isServerless =
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.VERCEL) ||
    process.env.FERMAONE_EMBEDDED_DB === 'true';
  return isServerless;
}

async function getOrInitEmbeddedPglite(): Promise<PGlite> {
  if (globalThis.__fermaoneEmbeddedPglite) {
    return globalThis.__fermaoneEmbeddedPglite;
  }
  if (!globalThis.__fermaoneEmbeddedInitPromise) {
    globalThis.__fermaoneEmbeddedInitPromise = (async () => {
      try {
        const pgliteMod = ['@electric-sql', 'pglite'].join('/');
        const { PGlite: PGliteCtor } = (await import(/* webpackIgnore: true */ pgliteMod)) as {
          PGlite: new () => PGlite;
        };
        const pg = new PGliteCtor();
        await pg.waitReady;
        globalThis.__fermaoneEmbeddedPglite = pg;
        const { applyMigrations } = await import('./migrate');
        await applyMigrations(pg);
        globalThis.__fermaoneBootstrapping = true;
        try {
          const { runDemoSeed } = await import('./seed');
          await runDemoSeed();
        } finally {
          globalThis.__fermaoneBootstrapping = false;
        }
        return pg;
      } catch (err) {
        globalThis.__fermaoneEmbeddedInitPromise = undefined;
        globalThis.__fermaoneEmbeddedPglite = undefined;
        console.error('[fermaone-db] Embedded PGlite init failed:', err);
        throw err;
      }
    })();
  }
  return globalThis.__fermaoneEmbeddedInitPromise;
}

async function ensureRemoteInitialized(pool: Pool): Promise<void> {
  if (globalThis.__fermaoneBootstrapping) return;
  if (globalThis.__fermaoneRemoteInitPromise) {
    return globalThis.__fermaoneRemoteInitPromise;
  }
  const raw = resolveRemoteConnectionString();
  const isRemote = Boolean(raw && !raw.includes('127.0.0.1') && !raw.includes('localhost'));
  if (!isRemote) return;

  globalThis.__fermaoneRemoteInitPromise = (async () => {
    try {
      const { applyMigrations } = await import('./migrate');
      await applyMigrations(pool);
      const adminCheck = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM users WHERE email = 'admin@fermaone.com'`,
      );
      if (Number(adminCheck.rows[0]?.cnt || 0) === 0) {
        globalThis.__fermaoneBootstrapping = true;
        try {
          const { runDemoSeed } = await import('./seed');
          await runDemoSeed();
        } finally {
          globalThis.__fermaoneBootstrapping = false;
        }
      }
    } catch (err) {
      globalThis.__fermaoneRemoteInitPromise = undefined;
      console.error('[fermaone-db] Remote bootstrap failed:', err);
      throw err;
    }
  })();
  return globalThis.__fermaoneRemoteInitPromise;
}

export function getPool(): Pool {
  if (!globalThis.__fermaonePool) {
    const connectionString =
      resolveRemoteConnectionString() || 'postgresql://postgres:postgres@127.0.0.1:54332/fermaone';
    const isRemote = !connectionString.includes('127.0.0.1') && !connectionString.includes('localhost');
    globalThis.__fermaonePool = new Pool({
      connectionString,
      max: isRemote ? 8 : 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ...(isRemote && !connectionString.includes('sslmode=disable')
        ? { ssl: { rejectUnauthorized: false } }
        : {}),
    });
  }
  return globalThis.__fermaonePool;
}

export async function closePool(): Promise<void> {
  if (globalThis.__fermaonePool) {
    await globalThis.__fermaonePool.end();
    globalThis.__fermaonePool = undefined;
  }
}

async function runWithPglite<T>(
  pglite: PGlite,
  mode: 'system' | 'tenant',
  orgId: string | null,
  userId: string | null,
  fn: (tx: TxContext) => Promise<T>,
): Promise<T> {
  return pglite.transaction(async (pgTx) => {
    const executor: QueryExecutor = {
      query: async <R extends QueryResultRow = Record<string, unknown>>(
        sql: string,
        params?: unknown[],
      ) => {
        const res = await pgTx.query<R>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      exec: (sql: string) => pgTx.exec(sql),
    };
    if (mode === 'system') {
      await executor.query("SELECT set_config('app.bypass_rls', 'on', true)");
      await executor.query("SELECT set_config('app.current_org_id', '', true)");
    } else {
      await executor.query("SELECT set_config('app.bypass_rls', 'off', true)");
      await executor.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
      await executor.query("SELECT set_config('app.current_user_id', $1, true)", [userId ?? '']);
      await executor.query('SET LOCAL ROLE fermaone_app');
    }
    const drizzlePgliteMod = ['drizzle-orm', 'pglite'].join('/');
    const { drizzle: drizzlePglite } = (await import(/* webpackIgnore: true */ drizzlePgliteMod)) as {
      drizzle: (client: PGlite, config: { schema: typeof schema }) => PgliteDatabase<typeof schema>;
    };
    const db = drizzlePglite(pgTx as unknown as PGlite, { schema });
    return fn({ db, client: executor, organizationId: orgId, userId });
  });
}

async function runInTransaction<T>(
  mode: 'system' | 'tenant',
  orgId: string | null,
  userId: string | null,
  fn: (tx: TxContext) => Promise<T>,
): Promise<T> {
  if (mode === 'tenant') {
    if (!orgId || !UUID_RE.test(orgId)) {
      throw new Error('withTenantTransaction requires a valid organization UUID');
    }
    if (userId && !UUID_RE.test(userId)) {
      throw new Error('withTenantTransaction received invalid user UUID');
    }
  }

  const testPglite = globalThis.__fermaoneTestPglite;
  if (testPglite) {
    return runWithPglite(testPglite, mode, orgId, userId, fn);
  }

  if (shouldUseEmbeddedServerlessPglite()) {
    const embedded = await getOrInitEmbeddedPglite();
    return runWithPglite(embedded, mode, orgId, userId, fn);
  }

  const pool = getPool();
  await ensureRemoteInitialized(pool);
  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');
    if (mode === 'system') {
      await client.query("SELECT set_config('app.bypass_rls', 'on', true)");
      await client.query("SELECT set_config('app.current_org_id', '', true)");
    } else {
      await client.query("SELECT set_config('app.bypass_rls', 'off', true)");
      await client.query("SELECT set_config('app.current_org_id', $1, true)", [orgId]);
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId ?? '']);
      if (globalThis.__fermaoneHasAppRole !== false) {
        await client.query('SAVEPOINT sp_app_role');
        try {
          await client.query('SET LOCAL ROLE fermaone_app');
          globalThis.__fermaoneHasAppRole = true;
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT sp_app_role');
          globalThis.__fermaoneHasAppRole = false;
        }
      }
    }
    const db = drizzlePg(client, { schema });
    const executor: QueryExecutor = {
      query: async <R extends QueryResultRow = Record<string, unknown>>(
        sql: string,
        params?: unknown[],
      ) => client.query<R>(sql, params),
    };
    const result = await fn({ db, client: executor, organizationId: orgId, userId });
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function withSystemTransaction<T>(fn: (tx: TxContext) => Promise<T>): Promise<T> {
  return runInTransaction('system', null, null, fn);
}

export async function withTenantTransaction<T>(
  organizationId: string,
  userId: string | null,
  fn: (tx: TxContext) => Promise<T>,
): Promise<T> {
  return runInTransaction('tenant', organizationId, userId, fn);
}
