import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteGoal, updateGoal } from '@/domain/analytics/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  metricKey: z.enum(['survival_rate', 'task_completion_rate', 'living_animals']).optional(),
  title: z.string().min(2).max(150).optional(),
  targetValue: z.number().positive().optional(),
  unit: z.string().max(20).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await updateGoal(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await deleteGoal(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
