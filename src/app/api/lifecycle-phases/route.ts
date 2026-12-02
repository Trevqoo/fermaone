import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { upsertLifecyclePhase } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  id: z.string().uuid().optional(),
  speciesId: z.string().uuid(),
  productionTypeId: z.string().uuid().nullable().optional(),
  code: z.string().min(2).max(40),
  nameFr: z.string().min(2).max(100),
  nameEn: z.string().min(2).max(100),
  sortOrder: z.number().int().min(1),
  minAgeDays: z.number().int().min(0),
  targetAgeDays: z.number().int().min(0).nullable().optional(),
  targetWeightG: z.number().int().min(0).nullable().optional(),
  sexFilter: z.enum(['all', 'male', 'female']).optional(),
  defaultBuildingId: z.string().uuid().nullable().optional(),
  requiresApproval: z.boolean().optional(),
  isRestricted: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await upsertLifecyclePhase(ctx, body);
    return NextResponse.json(res, { status: body.id ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
