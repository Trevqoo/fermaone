import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordMortality } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  quantity: z.number().int().min(1),
  individualAnimalId: z.string().uuid().nullable().optional(),
  cause: z.string().max(150).optional(),
  notes: z.string().max(400).optional(),
  sexSplit: z
    .object({
      maleQty: z.number().int().min(0),
      femaleQty: z.number().int().min(0),
      unknownSexQty: z.number().int().min(0),
    })
    .optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = schema.parse(await req.json());
    const res = await recordMortality(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
