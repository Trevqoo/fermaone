import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listFeedingOverview, recordFeedingLog } from '@/domain/feeding/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  lotId: z.string().uuid(),
  feedingPlanId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  batchId: z.string().uuid().nullable().optional(),
  stockLocationId: z.string().uuid().nullable().optional(),
  plannedQty: z.number().min(0),
  actualQty: z.number().min(0),
  unit: z.string().max(20).optional(),
  notes: z.string().max(400).optional(),
  allowShortageDefer: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const data = await listFeedingOverview(ctx, farmId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await recordFeedingLog(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
