import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateCustomer } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const patchSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  companyName: z.string().max(150).optional(),
  category: z.string().max(50).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(250).optional(),
  notes: z.string().max(400).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const res = await updateCustomer(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
