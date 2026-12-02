import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createOrUpdateBuilding } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  farmId: z.string().uuid(),
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(150),
  buildingType: z.string().optional(),
  compatibleSpeciesCodes: z.array(z.string()).default([]),
  maxCapacity: z.number().int().min(0).max(100000),
  isIsolation: z.boolean().optional(),
  healthRestrictionNote: z.string().max(300).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await createOrUpdateBuilding(ctx, { ...body, id });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
