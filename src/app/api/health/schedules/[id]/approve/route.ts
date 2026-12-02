import { NextRequest, NextResponse } from 'next/server';
import { approveHealthSchedule } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await approveHealthSchedule(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
