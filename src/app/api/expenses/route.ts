import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listExpenses, recordExpense } from '@/domain/commerce/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  farmId: z.string().uuid(),
  lotId: z.string().uuid().nullable().optional(),
  category: z.enum(['feed', 'veterinary', 'staff', 'purchase', 'utilities', 'other']),
  description: z.string().min(2).max(250),
  amountMinor: z.number().int().nonnegative(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const sp = req.nextUrl.searchParams;
    const expenses = await listExpenses(ctx, {
      farmId: sp.get('farmId') || undefined,
      from: sp.get('from') || undefined,
      to: sp.get('to') || undefined,
      category: sp.get('category') || undefined,
      limit: sp.get('limit') ? Number(sp.get('limit')) : undefined,
    });
    return NextResponse.json({ expenses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = schema.parse(await req.json());
    const res = await recordExpense(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
