import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateSpecies } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  isActive: z.boolean().optional(),
  nameFr: z.string().min(2).max(80).optional(),
  nameEn: z.string().min(2).max(80).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await updateSpecies(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
