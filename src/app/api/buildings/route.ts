import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createOrUpdateBuilding, listBuildings } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  id: z.string().uuid().optional(),
  farmId: z.string().uuid(),
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(150),
  buildingType: z.string().optional(),
  compatibleSpeciesCodes: z.array(z.string()).default([]),
  maxCapacity: z.number().int().min(0).max(100000),
  isIsolation: z.boolean().optional(),
  healthRestrictionNote: z.string().max(300).optional(),
  mapX: z.number().int().optional(),
  mapY: z.number().int().optional(),
  mapW: z.number().int().optional(),
  mapH: z.number().int().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const buildings = await listBuildings(ctx, farmId);
    return NextResponse.json({ buildings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createOrUpdateBuilding(ctx, body);
    return NextResponse.json(res, { status: body.id ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
