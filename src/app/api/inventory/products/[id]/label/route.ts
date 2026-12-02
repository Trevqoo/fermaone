import { NextRequest, NextResponse } from 'next/server';
import { generateProductQrSvg } from '@/domain/inventory/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const res = await generateProductQrSvg(ctx, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
