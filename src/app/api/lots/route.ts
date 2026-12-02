import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAnimalLot, getSpeciesUniversesOverview, listLots } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createLotSchema = z.object({
  farmId: z.string().uuid(),
  speciesId: z.string().uuid(),
  productionTypeId: z.string().uuid().nullable().optional(),
  lifecyclePhaseId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  code: z.string().max(40).optional(),
  name: z.string().min(1).max(150),
  trackingMode: z.enum(['group', 'individual']).default('group'),
  livingCount: z.number().int().min(1).max(500000),
  maleCount: z.number().int().min(0).nullable().optional(),
  femaleCount: z.number().int().min(0).nullable().optional(),
  unknownSexCount: z.number().int().min(0).nullable().optional(),
  birthDate: z.string().nullable().optional(),
  approximateAgeDays: z.number().int().min(0).nullable().optional(),
  ageUnknown: z.boolean().optional(),
  averageWeightG: z.number().int().min(0).nullable().optional(),
  origin: z.string().max(150).optional(),
  notes: z.string().max(500).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const speciesCode = req.nextUrl.searchParams.get('species') || undefined;
    const includeZero = req.nextUrl.searchParams.get('includeZero') === '1';

    const [universes, lots] = await Promise.all([
      getSpeciesUniversesOverview(ctx, farmId),
      listLots(ctx, { farmId, speciesCode, includeZero }),
    ]);

    return NextResponse.json({ universes, lots });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createLotSchema.parse(await req.json());
    const res = await createAnimalLot(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
