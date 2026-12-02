import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { createSubscriptionUpgradeRequest } from '@/domain/admin/service';

const reqSchema = z.object({
  requestedPlan: z.enum(['free', 'starter', 'pro', 'enterprise']),
  billingInterval: z.enum(['monthly', 'yearly']).default('monthly'),
  paymentMethod: z.string().min(2).max(60).default('mobile_money'),
  paymentReference: z.string().max(120).optional(),
  notes: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = reqSchema.parse(await req.json());
    const res = await createSubscriptionUpgradeRequest(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
