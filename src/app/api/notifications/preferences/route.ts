import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getOrUpdateNotificationPreferences } from '@/domain/tasks/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  overdueAlerts: z.boolean().optional(),
  healthAlerts: z.boolean().optional(),
  stockAlerts: z.boolean().optional(),
  financeAlerts: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const preferences = await getOrUpdateNotificationPreferences(ctx);
    return NextResponse.json({ preferences });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const preferences = await getOrUpdateNotificationPreferences(ctx, body);
    return NextResponse.json({ preferences });
  } catch (err) {
    return handleApiError(err);
  }
}
