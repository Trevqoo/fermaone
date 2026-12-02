import './load-env';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.env.PG_LOCAL_PORT || 54332);
const host = process.env.PG_LOCAL_HOST || '127.0.0.1';
const dataDir = path.resolve(process.cwd(), process.env.PG_LOCAL_DATA_DIR || 'data/pgdata');

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;

  const server = new PGLiteSocketServer({
    db,
    host,
    port,
    maxConnections: 64,
    debug: false,
  });

  await server.start();
  console.log(`[fermaone-pg] PostgreSQL (PGlite) listening on ${host}:${port} (data: ${dataDir})`);

  const shutdown = async () => {
    console.log('[fermaone-pg] Shutting down...');
    await server.stop();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[fermaone-pg] Fatal startup error:', err);
  process.exit(1);
});
