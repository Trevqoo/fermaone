import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createInternalTransfer, listInternalTransfers } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid(),
  productId: z.string().uuid(),
  fromLocationId: z.string().uuid(),
  toLocationId: z.string().uuid(),
  businessUnitName: z.string().min(2).max(120),
  quantity: z.number().positive(),
  notes: z.string().max(300).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const transfers = await listInternalTransfers(ctx);
    return NextResponse.json({ transfers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createInternalTransfer(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
