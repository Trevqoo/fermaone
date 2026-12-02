import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { publishProgramVersion } from '@/domain/programs/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  changeSummary: z.string().min(2).max(250),
  rules: z.object({
    activity: z.string().min(1),
    taskType: z.enum(['feeding', 'health', 'movement', 'checkup', 'maintenance', 'custom']),
    title: z.string().min(2),
    instructions: z.array(z.string()).default([]),
    productId: z.string().uuid().nullable().optional(),
    quantityPerAnimal: z.number().positive().nullable().optional(),
    unit: z.string().optional(),
    frequency: z.enum(['once', 'daily', 'weekly']).default('daily'),
    horizonDays: z.number().int().min(1).max(90).optional(),
    defaultAssigneeUserId: z.string().uuid().nullable().optional(),
    reminderOffsetsDays: z.array(z.number().int().min(0).max(30)).optional(),
    requiresApproval: z.boolean().optional(),
    requiresPhoto: z.boolean().optional(),
    requiresQuantity: z.boolean().optional(),
  }),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await publishProgramVersion(ctx, id, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
