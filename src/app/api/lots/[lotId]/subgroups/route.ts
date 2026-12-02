import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { splitLotIntoSubgroup } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  subgroupName: z.string().min(1).max(150),
  subgroupCode: z.string().max(40).optional(),
  quantity: z.number().int().min(1),
  sexSplit: z
    .object({
      maleQty: z.number().int().min(0),
      femaleQty: z.number().int().min(0),
      unknownSexQty: z.number().int().min(0),
    })
    .optional(),
  destinationBuildingId: z.string().uuid().nullable().optional(),
  lifecyclePhaseId: z.string().uuid().nullable().optional(),
  approximateAgeDays: z.number().int().min(0).nullable().optional(),
  reason: z.string().max(250).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = schema.parse(await req.json());
    const res = await splitLotIntoSubgroup(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
