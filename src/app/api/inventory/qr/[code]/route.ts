import { NextRequest, NextResponse } from 'next/server';
import { lookupQrCode } from '@/domain/inventory/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ code: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { code } = await context.params;
    const res = await lookupQrCode(ctx, decodeURIComponent(code));
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
