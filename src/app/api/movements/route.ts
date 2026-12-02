import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createMovementRequest, listMovements } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  sourceLotId: z.string().uuid(),
  destinationBuildingId: z.string().uuid().nullable().optional(),
  destinationPhaseId: z.string().uuid().nullable().optional(),
  destinationLotId: z.string().uuid().nullable().optional(),
  movementType: z.enum(['phase_transition', 'transfer', 'split']).optional(),
  plannedQty: z.number().int().min(1),
  assignedToUserId: z.string().uuid().nullable().optional(),
  overrideCompatibility: z.boolean().optional(),
  overrideCapacity: z.boolean().optional(),
  acknowledgeHealthRisk: z.boolean().optional(),
  scheduledFor: z.string().optional(),
  notes: z.string().max(400).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const movements = await listMovements(ctx, farmId);
    return NextResponse.json({ movements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createMovementRequest(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
