import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getLotDetail, updateAnimalLot } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const updateSchema = z.object({
  name: z.string().min(1).max(150).optional(),
  maleCount: z.number().int().min(0).optional(),
  femaleCount: z.number().int().min(0).optional(),
  unknownSexCount: z.number().int().min(0).optional(),
  approximateAgeDays: z.number().int().min(0).nullable().optional(),
  ageUnknown: z.boolean().optional(),
  birthDate: z.string().nullable().optional(),
  lifecyclePhaseId: z.string().uuid().nullable().optional(),
  averageWeightG: z.number().int().min(0).nullable().optional(),
  targetWeightG: z.number().int().min(1).nullable().optional(),
  targetSaleDate: z.string().nullable().optional(),
  notes: z.string().max(500).optional(),
  reason: z.string().max(250).optional(),
});

export async function GET(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const detail = await getLotDetail(ctx, lotId);
    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = updateSchema.parse(await req.json());
    const res = await updateAnimalLot(ctx, lotId, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
