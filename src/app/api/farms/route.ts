import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createFarm, listFarms } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(150),
  country: z.string().min(2).max(5).optional(),
  currency: z.string().min(3).max(3).optional(),
  timezone: z.string().optional(),
  language: z.enum(['fr', 'en']).optional(),
  address: z.string().max(250).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farms = await listFarms(ctx);
    return NextResponse.json({ farms });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createFarm(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
