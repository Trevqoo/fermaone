import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { loginWithEmailPassword } from '@/domain/identity/service';
import { handleApiError, setAuthCookie, verifyCsrfOrigin } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/auth/rate-limit';

const loginSchema = z
  .object({
    email: z.string().trim().min(2).max(150).optional(),
    identifier: z.string().trim().min(2).max(150).optional(),
    password: z.string().min(6),
    totpCode: z.string().optional(),
    deviceLabel: z.string().max(120).optional(),
  })
  .refine((v) => Boolean((v.identifier || v.email || '').trim()), {
    message: 'Identifiant requis',
  });

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ip = req.headers.get('x-forwarded-for') || 'local';
    const rl = checkRateLimit(`login:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'RATE_LIMITED', message: 'Trop de tentatives. Réessayez plus tard.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
      );
    }

    const body = loginSchema.parse(await req.json());
    const result = await loginWithEmailPassword({
      identifier: body.identifier || body.email,
      password: body.password,
      totpCode: body.totpCode,
      deviceLabel: body.deviceLabel || 'Web Browser',
      ipAddress: ip,
      userAgent: req.headers.get('user-agent') || '',
    });

    if (result.mfaRequired) {
      return NextResponse.json({ mfaRequired: true }, { status: 200 });
    }

    const res = NextResponse.json({
      mfaRequired: false,
      userId: result.userId,
      organizationId: result.organizationId,
      roleCode: result.roleCode,
      locale: result.locale,
    });
    setAuthCookie(res, result.token);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
