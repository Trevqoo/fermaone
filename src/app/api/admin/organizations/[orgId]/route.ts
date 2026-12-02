import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { updateOrganizationSubscription } from '@/domain/admin/service';

const patchOrgSchema = z.object({
  subscriptionPlan: z.enum(['free', 'starter', 'pro', 'enterprise']).optional(),
  subscriptionStatus: z.enum(['trialing', 'active', 'past_due', 'suspended', 'cancelled']).optional(),
  subscriptionInterval: z.enum(['monthly', 'yearly']).optional(),
  isSuspended: z.boolean().optional(),
  extendDays: z.number().int().min(1).max(3650).optional(),
  maxFarms: z.number().int().min(1).max(10000).optional(),
  maxUsers: z.number().int().min(1).max(100000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ orgId: string }> },
) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { orgId } = await context.params;
    const body = patchOrgSchema.parse(await req.json());
    const res = await updateOrganizationSubscription(ctx, orgId, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
