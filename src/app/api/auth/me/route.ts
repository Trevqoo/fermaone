import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireAuth, withAuthTenantTx } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farms = await withAuthTenantTx(ctx, async (tx) => {
      const res = await tx.client.query<{
        id: string;
        code: string;
        name: string;
        currency: string;
        timezone: string;
        language: string;
      }>(
        `SELECT id, code, name, currency, timezone, language
         FROM farms WHERE organization_id = $1 AND is_active = TRUE
         ORDER BY created_at ASC`,
        [ctx.organizationId],
      );
      return res.rows;
    });

    return NextResponse.json({
      user: {
        id: ctx.userId,
        email: ctx.email,
        fullName: ctx.fullName,
        locale: ctx.locale,
        theme: ctx.theme,
        mfaEnabled: ctx.mfaEnabled,
        isPlatformAdmin: ctx.isPlatformAdmin,
      },
      organization: {
        id: ctx.organizationId,
        name: ctx.organizationName,
        currency: ctx.organizationCurrency,
        country: ctx.organizationCountry,
        timezone: ctx.organizationTimezone,
        isDemo: ctx.isDemoOrg,
        subscriptionPlan: ctx.subscriptionPlan,
        subscriptionStatus: ctx.subscriptionStatus,
        trialEndsAt: ctx.trialEndsAt,
        currentPeriodEndsAt: ctx.currentPeriodEndsAt,
        maxFarms: ctx.maxFarms,
        maxUsers: ctx.maxUsers,
      },
      role: {
        id: ctx.roleId,
        code: ctx.roleCode,
        nameFr: ctx.roleNameFr,
        nameEn: ctx.roleNameEn,
        isOwner: ctx.isOwner,
      },
      activeFarmId: ctx.activeFarmId || farms[0]?.id || null,
      farms,
      permissions: Array.from(ctx.permissions),
      scopes: ctx.scopes,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
