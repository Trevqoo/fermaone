import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createHealthProtocol } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  speciesId: z.string().uuid(),
  nameFr: z.string().min(2).max(150),
  nameEn: z.string().max(150).optional(),
  protocolType: z.enum(['vaccination', 'treatment', 'deworming', 'checkup']),
  productName: z.string().max(150).optional(),
  dosageInstruction: z.string().max(300).optional(),
  route: z.string().max(80).optional(),
  intervalDays: z.number().int().min(0).nullable().optional(),
  withdrawalDays: z.number().int().min(0).optional(),
  requiresVetApproval: z.boolean().optional(),
  notes: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createHealthProtocol(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
