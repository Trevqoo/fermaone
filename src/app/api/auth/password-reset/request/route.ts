import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requestPasswordReset } from '@/domain/identity/service';
import { handleApiError, verifyCsrfOrigin } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/auth/rate-limit';

const schema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ip = req.headers.get('x-forwarded-for') || 'local';
    const rl = checkRateLimit(`reset:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 });
    }
    const body = schema.parse(await req.json());
    const result = await requestPasswordReset(body.email);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
