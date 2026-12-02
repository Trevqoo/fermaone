import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listLotWeights, recordLotWeight } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createWeightSchema = z.object({
  averageWeightG: z.number().int().min(1).max(2_000_000),
  sampleSize: z.number().int().min(1).max(100_000).optional(),
  minWeightG: z.number().int().min(1).max(2_000_000).nullable().optional(),
  maxWeightG: z.number().int().min(1).max(2_000_000).nullable().optional(),
  measuredAt: z.string().optional(),
  notes: z.string().max(400).optional(),
});

export async function GET(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const data = await listLotWeights(ctx, lotId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = createWeightSchema.parse(await req.json());
    const res = await recordLotWeight(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
