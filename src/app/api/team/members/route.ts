import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createTeamMemberDirect, listTeamMembers } from '@/domain/identity/service';
import { handleApiError, requireAuth, requirePermission, verifyCsrfOrigin } from '@/lib/auth/session';

const createMemberSchema = z.object({
  fullName: z.string().min(2).max(120),
  username: z.string().min(3).max(32),
  password: z.string().min(6).max(128),
  email: z.string().email().nullable().optional().or(z.literal('')),
  phone: z.string().max(40).optional(),
  roleId: z.string().uuid(),
  farmId: z.string().uuid().nullable().optional(),
  speciesIds: z.array(z.string().uuid()).optional(),
  locale: z.enum(['fr', 'en']).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    if (!ctx.permissions.has('users.manage') && !ctx.permissions.has('users.invite') && !ctx.permissions.has('tasks.assign')) {
      requirePermission(ctx, 'users.manage');
    }
    const members = await listTeamMembers(ctx);
    return NextResponse.json({ members });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createMemberSchema.parse(await req.json());
    const res = await createTeamMemberDirect(ctx, {
      ...body,
      email: body.email || null,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
