import { NextRequest, NextResponse } from 'next/server';
import { setupMfa } from '@/domain/identity/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const data = await setupMfa(ctx);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
