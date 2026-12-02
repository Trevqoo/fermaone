import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isolateAnimals } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  quantity: z.number().int().min(1),
  isolationBuildingId: z.string().uuid(),
  reason: z.string().min(2).max(250),
  symptoms: z.string().max(500).optional(),
  severity: z.enum(['low', 'moderate', 'high', 'critical']).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = schema.parse(await req.json());
    const res = await isolateAnimals(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
