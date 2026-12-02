import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteOrCancelTask, updateTask } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const updateSchema = z.object({
  title: z.string().min(2).max(150).optional(),
  taskType: z.enum(['feeding', 'health', 'movement', 'checkup', 'stock', 'maintenance', 'custom']).optional(),
  lotId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  plannedQty: z.number().nonnegative().nullable().optional(),
  unit: z.string().max(30).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  dueAt: z.string().optional(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  instructionsSteps: z.array(z.string()).optional(),
  requiresApproval: z.boolean().optional(),
  requiresPhoto: z.boolean().optional(),
  requiresQuantity: z.boolean().optional(),
  reminderOffsetsDays: z.array(z.number().int().min(0)).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = updateSchema.parse(await req.json());
    const res = await updateTask(ctx, id, body);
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
    const res = await deleteOrCancelTask(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
