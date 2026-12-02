import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createProgram, listPrograms } from '@/domain/programs/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const rulesSchema = z.object({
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
  withdrawalDays: z.number().int().min(0).optional(),
});

const createSchema = z.object({
  farmId: z.string().uuid().nullable().optional(),
  category: z.enum(['feeding', 'health', 'routine']),
  speciesId: z.string().uuid(),
  productionTypeId: z.string().uuid().nullable().optional(),
  name: z.string().min(2).max(150),
  description: z.string().max(400).optional(),
  rules: rulesSchema,
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const data = await listPrograms(ctx);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createProgram(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
