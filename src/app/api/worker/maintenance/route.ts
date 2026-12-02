import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { reportMaintenanceIssue } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid().optional(),
  lotId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  title: z.string().min(2).max(160),
  description: z.string().min(2).max(1000),
  photoFileId: z.string().uuid().nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await reportMaintenanceIssue(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
