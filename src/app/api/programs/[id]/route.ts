import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateProgramStatus } from '@/domain/programs/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  status: z.enum(['active', 'paused', 'archived']),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await updateProgramStatus(ctx, id, body.status);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
