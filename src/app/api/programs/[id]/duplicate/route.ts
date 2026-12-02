import { NextRequest, NextResponse } from 'next/server';
import { duplicateProgram } from '@/domain/programs/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await duplicateProgram(ctx, id);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
