import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordBirth, recordMating } from '@/domain/livestock/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const matingSchema = z.object({
  type: z.literal('mating'),
  individualAnimalId: z.string().uuid(),
  matingDate: z.string().optional(),
  expectedBirthDate: z.string().nullable().optional(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  notes: z.string().max(400).optional(),
});

const birthSchema = z.object({
  type: z.literal('birth'),
  individualAnimalId: z.string().uuid(),
  birthDate: z.string().optional(),
  bornAlive: z.number().int().min(0),
  stillborn: z.number().int().min(0).optional(),
  maleCount: z.number().int().min(0).optional(),
  femaleCount: z.number().int().min(0).optional(),
  buildingId: z.string().uuid().nullable().optional(),
  offspringLotName: z.string().max(150).optional(),
  notes: z.string().max(400).optional(),
});

const bodySchema = z.discriminatedUnion('type', [matingSchema, birthSchema]);

export async function POST(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;
    const body = bodySchema.parse(await req.json());
    if (body.type === 'mating') {
      const res = await recordMating(ctx, lotId, body);
      return NextResponse.json(res, { status: 201 });
    }
    const res = await recordBirth(ctx, lotId, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
