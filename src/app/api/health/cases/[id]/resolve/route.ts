import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveHealthCase } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  resolutionNote: z.string().max(400).optional(),
  outcome: z.enum(['recovered', 'closed_loss']).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const raw = await req.json().catch(() => ({}));
    const body = schema.parse(raw);
    const res = await resolveHealthCase(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
