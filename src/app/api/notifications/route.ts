import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listNotifications, markNotificationsRead } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  ids: z.union([z.literal('all'), z.array(z.string().uuid())]),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const unreadOnly = req.nextUrl.searchParams.get('unreadOnly') === '1';
    const data = await listNotifications(ctx, unreadOnly);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = patchSchema.parse(await req.json());
    const res = await markNotificationsRead(ctx, body.ids);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
