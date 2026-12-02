import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createOrUpdateCustomRole, listRoles } from '@/domain/identity/service';
import { PERMISSION_DEFINITIONS } from '@/domain/identity/permissions';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const roleSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().min(2).max(40).optional(),
  nameFr: z.string().min(2).max(100),
  nameEn: z.string().min(2).max(100),
  descriptionFr: z.string().max(300).optional(),
  descriptionEn: z.string().max(300).optional(),
  permissions: z.array(z.string()).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const roles = await listRoles(ctx);
    return NextResponse.json({ roles, permissionDefinitions: PERMISSION_DEFINITIONS });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = roleSchema.parse(await req.json());
    const res = await createOrUpdateCustomRole(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
