import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookie, getAuthContext, handleApiError, verifyCsrfOrigin } from '@/lib/auth/session';
import { logoutSession } from '@/domain/identity/service';

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await getAuthContext(req);
    if (ctx) {
      await logoutSession(ctx);
    }
    const res = NextResponse.json({ loggedOut: true });
    clearAuthCookie(res);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
