import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { confirmMovement } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  departedQty: z.number().int().min(0),
  arrivedQty: z.number().int().min(0),
  discrepancyReason: z.string().max(300).optional(),
  destinationSubgroupName: z.string().max(120).optional(),
  notes: z.string().max(400).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await confirmMovement(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
