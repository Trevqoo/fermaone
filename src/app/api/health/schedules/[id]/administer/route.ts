import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { administerTreatment } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  healthCaseId: z.string().uuid().nullable().optional(),
  lotId: z.string().uuid(),
  individualAnimalId: z.string().uuid().nullable().optional(),
  treatedCount: z.number().int().min(1),
  productId: z.string().uuid().nullable().optional(),
  productName: z.string().max(150).optional(),
  dosageNote: z.string().max(300).optional(),
  withdrawalDays: z.number().int().min(0).optional(),
  outcomeNote: z.string().max(400).optional(),
  scheduleBooster: z.boolean().optional(),
  deductStock: z.boolean().optional(),
  stockLocationId: z.string().uuid().nullable().optional(),
  stockQty: z.number().positive().nullable().optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await administerTreatment(ctx, {
      ...body,
      healthScheduleId: id === 'direct' ? null : id,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
