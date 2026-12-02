import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { updatePlatformUser } from '@/domain/admin/service';

const patchUserSchema = z.object({
  isActive: z.boolean().optional(),
  isPlatformAdmin: z.boolean().optional(),
  newPassword: z.string().min(8).max(120).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { userId } = await context.params;
    const body = patchUserSchema.parse(await req.json());
    const res = await updatePlatformUser(ctx, userId, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
