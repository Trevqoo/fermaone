import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAndEnableMfa } from '@/domain/identity/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({ code: z.string().regex(/^\d{6}$/) });

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await verifyAndEnableMfa(ctx, body.code);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
