import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createHealthSchedule } from '@/domain/health/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  lotId: z.string().uuid(),
  protocolId: z.string().uuid().nullable().optional(),
  title: z.string().min(2).max(150),
  actionType: z.enum(['vaccination', 'treatment', 'deworming', 'checkup']),
  plannedCount: z.number().int().min(1).optional(),
  scheduledFor: z.string(),
  requiresVetApproval: z.boolean().optional(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  reminderOffsetsDays: z.array(z.number().int().min(0).max(30)).optional(),
  notes: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await createHealthSchedule(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
