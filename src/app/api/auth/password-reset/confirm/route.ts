import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { confirmPasswordReset } from '@/domain/identity/service';
import { handleApiError, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const body = schema.parse(await req.json());
    const result = await confirmPasswordReset(body.token, body.newPassword);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
