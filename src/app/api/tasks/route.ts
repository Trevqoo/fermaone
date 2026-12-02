import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createManualTask, listTasks } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  farmId: z.string().uuid(),
  lotId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  taskType: z.enum(['feeding', 'health', 'movement', 'checkup', 'stock', 'maintenance', 'custom']).default('custom'),
  title: z.string().min(2).max(150),
  instructionsSteps: z.array(z.string()).optional(),
  plannedQty: z.number().nonnegative().nullable().optional(),
  unit: z.string().max(30).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  dueAt: z.string(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  assignedToUserIds: z.array(z.string().uuid()).optional(),
  requiresApproval: z.boolean().optional(),
  requiresPhoto: z.boolean().optional(),
  requiresQuantity: z.boolean().optional(),
  reminderOffsetsDays: z.array(z.number().int().min(0)).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const status = req.nextUrl.searchParams.get('status') || undefined;
    const assignedToMe = req.nextUrl.searchParams.get('mine') === '1';
    const tasks = await listTasks(ctx, { farmId, status, assignedToMe });
    return NextResponse.json({ tasks });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createManualTask(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
