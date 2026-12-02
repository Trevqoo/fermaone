import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { acceptInvitation } from '@/domain/identity/service';
import { handleApiError, setAuthCookie, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  password: z.string().min(8),
  fullName: z.string().min(2).max(120).optional(),
  locale: z.enum(['fr', 'en']).optional(),
});

export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const { token } = await context.params;
    const body = schema.parse(await req.json());
    const resData = await acceptInvitation({ token, ...body });
    const res = NextResponse.json({ accepted: true, organizationId: resData.organizationId });
    setAuthCookie(res, resData.token);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
