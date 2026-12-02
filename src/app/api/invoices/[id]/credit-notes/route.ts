import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { issueCreditNote } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  amountMinor: z.number().int().positive(),
  reason: z.string().min(2).max(300),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await issueCreditNote(ctx, id, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
