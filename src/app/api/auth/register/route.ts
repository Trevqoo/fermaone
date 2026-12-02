import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { registerOrganizationAndOwner } from '@/domain/identity/service';
import { handleApiError, setAuthCookie, verifyCsrfOrigin } from '@/lib/auth/session';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2).max(120),
  organizationName: z.string().min(2).max(150),
  farmName: z.string().min(2).max(150),
  country: z.string().min(2).max(5).default('CI'),
  currency: z.string().min(3).max(3).default('XOF'),
  language: z.enum(['fr', 'en']).default('fr'),
  timezone: z.string().min(2).max(80).default('Africa/Abidjan'),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const body = registerSchema.parse(await req.json());
    const result = await registerOrganizationAndOwner({
      ...body,
      ipAddress: req.headers.get('x-forwarded-for') || 'local',
    });

    const res = NextResponse.json(
      {
        userId: result.userId,
        organizationId: result.organizationId,
        farmId: result.farmId,
      },
      { status: 201 },
    );
    setAuthCookie(res, result.token);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
