import { NextRequest, NextResponse } from 'next/server';
import { getDashboardAnalytics } from '@/domain/analytics/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const sp = req.nextUrl.searchParams;
    const data = await getDashboardAnalytics(ctx, {
      farmId: sp.get('farmId') || undefined,
      speciesCode: sp.get('species') || undefined,
      lotId: sp.get('lotId') || undefined,
      buildingId: sp.get('buildingId') || undefined,
      from: sp.get('from') || undefined,
      to: sp.get('to') || undefined,
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
