import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateUserPreferences } from '@/domain/identity/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const prefSchema = z.object({
  locale: z.enum(['fr', 'en']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  activeFarmId: z.string().uuid().nullable().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = prefSchema.parse(await req.json());
    await updateUserPreferences(ctx, body);
    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
