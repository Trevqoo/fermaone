import { NextRequest, NextResponse } from 'next/server';
import { listHealthOverview } from '@/domain/health/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const data = await listHealthOverview(ctx, farmId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
