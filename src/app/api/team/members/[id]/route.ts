import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateMemberRoleAndScopes } from '@/domain/identity/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  roleId: z.string().uuid().optional(),
  status: z.enum(['active', 'suspended', 'revoked']).optional(),
  scopes: z
    .array(
      z.object({
        farmId: z.string().uuid().nullable().optional(),
        speciesId: z.string().uuid().nullable().optional(),
        buildingId: z.string().uuid().nullable().optional(),
        lotId: z.string().uuid().nullable().optional(),
      }),
    )
    .optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const result = await updateMemberRoleAndScopes(ctx, id, body);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
