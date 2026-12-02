import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listVaccinationPlanSteps, upsertVaccinationPlanStep } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  speciesId: z.string().uuid(),
  protocolId: z.string().uuid().nullable().optional(),
  nameFr: z.string().min(2).max(180),
  nameEn: z.string().max(180).optional(),
  actionType: z.enum(['vaccination', 'treatment', 'deworming', 'checkup']).optional(),
  ageDay: z.number().int().min(0).max(3650),
  requiresVetApproval: z.boolean().optional(),
  withdrawalDays: z.number().int().min(0).max(365).optional(),
  notes: z.string().max(400).optional(),
  sortOrder: z.number().int().min(1).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const speciesId = req.nextUrl.searchParams.get('speciesId') || undefined;
    const steps = await listVaccinationPlanSteps(ctx, speciesId);
    return NextResponse.json({ steps });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = upsertSchema.parse(await req.json());
    const res = await upsertVaccinationPlanStep(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
