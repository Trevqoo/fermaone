import { NextRequest, NextResponse } from 'next/server';
import { getSyncBootstrapSnapshot } from '@/domain/sync/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const snapshot = await getSyncBootstrapSnapshot(ctx);
    return NextResponse.json(snapshot);
  } catch (err) {
    return handleApiError(err);
  }
}
