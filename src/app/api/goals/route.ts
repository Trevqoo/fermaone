import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createGoal } from '@/domain/analytics/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid().nullable().optional(),
  speciesId: z.string().uuid().nullable().optional(),
  metricKey: z.enum(['survival_rate', 'task_completion_rate', 'living_animals']),
  title: z.string().min(2).max(150),
  targetValue: z.number().positive(),
  unit: z.string().max(20).default('%'),
  periodStart: z.string(),
  periodEnd: z.string(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createGoal(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
