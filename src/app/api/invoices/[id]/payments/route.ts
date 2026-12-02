import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordPayment } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  amountMinor: z.number().int().positive(),
  method: z.enum(['cash', 'mobile_money', 'transfer', 'card', 'check']).default('transfer'),
  reference: z.string().max(120).optional(),
  notes: z.string().max(300).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await recordPayment(ctx, id, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
