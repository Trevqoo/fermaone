import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createHealthCase } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  lotId: z.string().uuid(),
  individualAnimalId: z.string().uuid().nullable().optional(),
  title: z.string().min(2).max(150),
  symptoms: z.string().min(2).max(500),
  severity: z.enum(['low', 'moderate', 'high', 'critical']).optional(),
  affectedCount: z.number().int().min(1),
  diagnosisNote: z.string().max(400).optional(),
  photoFileId: z.string().uuid().nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createHealthCase(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
