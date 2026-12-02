import { NextRequest, NextResponse } from 'next/server';
import { revokeSession } from '@/domain/identity/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    await revokeSession(ctx, id);
    return NextResponse.json({ revoked: true });
  } catch (err) {
    return handleApiError(err);
  }
}
