import { NextRequest, NextResponse } from 'next/server';
import { generateInvoicePdfBuffer } from '@/domain/commerce/service';
import { handleApiError, requireAuth } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const { buffer, filename } = await generateInvoicePdfBuffer(ctx, id);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
