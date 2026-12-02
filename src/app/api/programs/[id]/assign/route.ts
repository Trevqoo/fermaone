import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assignProgramToLot } from '@/domain/programs/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  lotId: z.string().uuid(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  startDate: z.string().optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await assignProgramToLot(ctx, id, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
