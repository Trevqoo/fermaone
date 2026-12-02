import { NextRequest, NextResponse } from 'next/server';
import { listUserSessions } from '@/domain/identity/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const sessions = await listUserSessions(ctx);
    return NextResponse.json({ sessions, currentSessionId: ctx.sessionId });
  } catch (err) {
    return handleApiError(err);
  }
}
