import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSalesOrder, listSalesOrders } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  farmId: z.string().uuid(),
  customerId: z.string().uuid(),
  stage: z.enum(['quote', 'order']).optional(),
  notes: z.string().max(400).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid().nullable().optional(),
        lotId: z.string().uuid().nullable().optional(),
        stockLocationId: z.string().uuid().nullable().optional(),
        description: z.string().min(1).max(200),
        quantity: z.number().positive(),
        unit: z.string().min(1).max(30),
        unitPriceMinor: z.number().int().min(0),
        discountMinor: z.number().int().min(0).optional(),
        taxRateBps: z.number().int().min(0).max(5000).optional(),
      }),
    )
    .min(1),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const orders = await listSalesOrders(ctx, farmId);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createSalesOrder(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
