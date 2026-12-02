import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordStockMovement } from '@/domain/inventory/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid(),
  movementType: z.enum(['receive', 'issue', 'transfer', 'adjust', 'damage_expire']),
  quantity: z.number().positive(),
  fromLocationId: z.string().uuid().nullable().optional(),
  toLocationId: z.string().uuid().nullable().optional(),
  lotId: z.string().uuid().nullable().optional(),
  batchNumber: z.string().max(60).optional(),
  expiresAt: z.string().nullable().optional(),
  unitCostMinor: z.number().int().min(0).optional(),
  reason: z.string().max(300).optional(),
  expectedVersion: z.number().int().optional(),
  adjustDirection: z.enum(['increase', 'decrease']).optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await recordStockMovement(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
