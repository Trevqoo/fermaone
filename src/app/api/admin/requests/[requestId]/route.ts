import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { reviewSubscriptionRequest } from '@/domain/admin/service';

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { requestId } = await context.params;
    const body = reviewSchema.parse(await req.json());
    const res = await reviewSubscriptionRequest(ctx, requestId, body.action);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
