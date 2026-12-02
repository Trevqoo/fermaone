import { NextRequest, NextResponse } from 'next/server';
import { listInvoices } from '@/domain/commerce/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const invoices = await listInvoices(ctx);
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}
