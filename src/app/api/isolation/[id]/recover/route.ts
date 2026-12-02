import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recoverIsolation } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  recoveredQty: z.number().int().min(1).optional(),
  destinationLotId: z.string().uuid().optional(),
  recoveryNotes: z.string().min(2).max(400),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await recoverIsolation(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
