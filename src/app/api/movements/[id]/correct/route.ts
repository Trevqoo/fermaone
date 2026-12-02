import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { correctConfirmedMovement } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({ reason: z.string().min(2).max(250) });

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await correctConfirmedMovement(ctx, id, body.reason);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
