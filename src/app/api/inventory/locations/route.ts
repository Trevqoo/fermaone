import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createStockLocation } from '@/domain/inventory/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid().nullable().optional(),
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(120),
  locationType: z.enum(['main_warehouse', 'farm_warehouse', 'building', 'treatment', 'restaurant', 'other']),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createStockLocation(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
