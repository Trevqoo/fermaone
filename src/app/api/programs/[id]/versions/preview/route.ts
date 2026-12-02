import { NextRequest, NextResponse } from 'next/server';
import { previewProgramVersionImpact } from '@/domain/programs/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await previewProgramVersionImpact(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
