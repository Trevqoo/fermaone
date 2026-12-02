import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';
import { updatePlatformSettings } from '@/domain/admin/service';

const planSchema = z.object({
  code: z.enum(['free', 'starter', 'pro', 'enterprise']),
  nameFr: z.string().min(1).max(80),
  nameEn: z.string().min(1).max(80),
  priceXof: z.number().min(0),
  priceEur: z.number().min(0),
  priceUsd: z.number().min(0),
  maxFarms: z.number().int().min(1).max(10000),
  maxUsers: z.number().int().min(1).max(100000),
  badgeFr: z.string().max(40),
  badgeEn: z.string().max(40),
  featuresFr: z.array(z.string()),
  featuresEn: z.array(z.string()),
});

const patchSchema = z.object({
  subscriptionsEnabled: z.boolean().optional(),
  defaultTrialDays: z.number().int().min(1).max(365).optional(),
  plans: z.array(planSchema).optional(),
  paymentInstructionsFr: z.string().max(500).optional(),
  paymentInstructionsEn: z.string().max(500).optional(),
  supportPhone: z.string().max(60).optional(),
  supportEmail: z.string().max(120).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = patchSchema.parse(await req.json());
    const updated = await updatePlatformSettings(ctx, body);
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
