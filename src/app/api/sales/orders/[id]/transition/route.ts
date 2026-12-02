import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { transitionSalesOrder } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  stage: z.enum(['order', 'reserved', 'preparing', 'delivered', 'invoiced', 'cancelled']),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await transitionSalesOrder(ctx, id, body.stage);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
