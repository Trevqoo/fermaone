import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createCustomSpecies, listSpeciesCatalog } from '@/domain/farms/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  code: z.string().min(2).max(30),
  nameFr: z.string().min(2).max(80),
  nameEn: z.string().min(2).max(80),
  iconKey: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const includeInactive = req.nextUrl.searchParams.get('includeInactive') === '1';
    const species = await listSpeciesCatalog(ctx, { includeInactive });
    return NextResponse.json({ species });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createCustomSpecies(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
