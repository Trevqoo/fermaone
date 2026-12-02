import { NextRequest, NextResponse } from 'next/server';
import { deleteVaccinationPlanStep } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await deleteVaccinationPlanStep(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
