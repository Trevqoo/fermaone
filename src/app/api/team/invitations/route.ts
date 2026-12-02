import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { inviteTeamMember } from '@/domain/identity/service';
import { handleApiError, requireAuth, requirePermission, verifyCsrfOrigin, withAuthTenantTx } from '@/lib/auth/session';

const inviteSchema = z.object({
  email: z.string().email(),
  fullName: z.string().max(120).optional(),
  roleId: z.string().uuid(),
  farmId: z.string().uuid().nullable().optional(),
  speciesId: z.string().uuid().nullable().optional(),
  buildingId: z.string().uuid().nullable().optional(),
  lotId: z.string().uuid().nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requirePermission(ctx, 'users.invite');
    const invitations = await withAuthTenantTx(ctx, async (tx) => {
      const res = await tx.client.query(
        `SELECT i.id, i.email, i.full_name, i.expires_at, i.accepted_at, i.created_at,
                r.name_fr AS role_name_fr, r.name_en AS role_name_en
         FROM invitations i
         JOIN roles r ON r.id = i.role_id
         WHERE i.organization_id = $1
         ORDER BY i.created_at DESC`,
        [ctx.organizationId],
      );
      return res.rows;
    });
    return NextResponse.json({ invitations });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = inviteSchema.parse(await req.json());
    const res = await inviteTeamMember(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
