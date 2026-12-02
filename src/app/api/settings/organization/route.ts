import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireAuth, requirePermission, verifyCsrfOrigin, withAuthTenantTx } from '@/lib/auth/session';

const schema = z.object({
  name: z.string().min(2).max(150).optional(),
  country: z.string().min(2).max(5).optional(),
  defaultCurrency: z.string().min(3).max(3).optional(),
  defaultLanguage: z.enum(['fr', 'en']).optional(),
  timezone: z.string().min(2).max(80).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    requirePermission(ctx, 'settings.manage');
    const body = schema.parse(await req.json());
    await withAuthTenantTx(ctx, async (tx) => {
      await tx.client.query(
        `UPDATE organizations
         SET name = COALESCE($2, name),
             country = COALESCE($3, country),
             default_currency = COALESCE($4, default_currency),
             default_language = COALESCE($5, default_language),
             timezone = COALESCE($6, timezone),
             updated_at = NOW()
         WHERE id = $1`,
        [
          ctx.organizationId,
          body.name ?? null,
          body.country ?? null,
          body.defaultCurrency?.toUpperCase() ?? null,
          body.defaultLanguage ?? null,
          body.timezone ?? null,
        ],
      );
    });
    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
