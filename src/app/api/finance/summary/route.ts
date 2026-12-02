import { NextRequest, NextResponse } from 'next/server';
import { getFinancialSummary } from '@/domain/commerce/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const from = req.nextUrl.searchParams.get('from') || undefined;
    const to = req.nextUrl.searchParams.get('to') || undefined;
    const summary = await getFinancialSummary(ctx, farmId, { from, to });
    return NextResponse.json(summary);
  } catch (err) {
    return handleApiError(err);
  }
}
