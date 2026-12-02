import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireAuth } from '@/lib/auth/session';
import { getPlatformAdminOverview } from '@/domain/admin/service';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const data = await getPlatformAdminOverview(ctx);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
