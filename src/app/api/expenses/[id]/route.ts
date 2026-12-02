import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteExpense, updateExpense } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  category: z.enum(['feed', 'veterinary', 'staff', 'purchase', 'utilities', 'other']).optional(),
  description: z.string().min(2).max(250).optional(),
  amountMinor: z.number().int().nonnegative().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await updateExpense(ctx, id, body);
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
    const res = await deleteExpense(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
