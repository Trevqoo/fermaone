import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { submitTask } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  outcome: z.enum(['completed', 'partially_completed', 'blocked']),
  actualQty: z.number().nonnegative().nullable().optional(),
  departedQty: z.number().int().nonnegative().nullable().optional(),
  arrivedQty: z.number().int().nonnegative().nullable().optional(),
  discrepancyReason: z.string().max(400).optional(),
  notes: z.string().max(600).optional(),
  evidenceFileIds: z.array(z.string().uuid()).optional(),
  expectedVersion: z.number().int().optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await submitTask(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
