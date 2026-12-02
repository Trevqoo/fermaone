import { NextResponse } from 'next/server';
import { withSystemTransaction } from '@/db';

export async function GET() {
  try {
    await withSystemTransaction(async (tx) => {
      await tx.client.query('SELECT 1');
    });
    const hasCloudDb = Boolean(process.env.NETLIFY_DB_URL || (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('127.0.0.1')));
    return NextResponse.json({
      status: 'ok',
      service: 'fermaone',
      dbMode: hasCloudDb ? 'cloud-postgres' : 'local-or-embedded',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[health]', err);
    return NextResponse.json({ status: 'error' }, { status: 503 });
  }
}
