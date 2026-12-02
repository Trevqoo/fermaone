import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { addIndividualAnimal } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  tagNumber: z.string().min(1).max(60),
  rfidCode: z.string().max(80).optional(),
  name: z.string().max(120).optional(),
  sex: z.enum(['male', 'female', 'unknown']).optional(),
  birthDate: z.string().nullable().optional(),
  approximateAgeDays: z.number().int().min(0).nullable().optional(),
  weightG: z.number().int().min(0).nullable().optional(),
  origin: z.string().max(150).optional(),
  reproductionNotes: z.string().max(300).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = schema.parse(await req.json());
    const res = await addIndividualAnimal(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
