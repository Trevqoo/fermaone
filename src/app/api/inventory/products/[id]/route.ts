import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { updateProduct } from '@/domain/inventory/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const schema = z.object({
  name: z.string().min(2).max(150).optional(),
  category: z.enum(['feed', 'veterinary', 'vaccine', 'equipment', 'supplies', 'packaging', 'sale_product']).optional(),
  unit: z.string().min(1).max(30).optional(),
  purchaseCostMinor: z.number().int().nonnegative().optional(),
  salePriceMinor: z.number().int().nonnegative().optional(),
  minThreshold: z.number().nonnegative().optional(),
  targetSpeciesCodes: z.array(z.string()).optional(),
  photoFileId: z.string().uuid().nullable().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const res = await updateProduct(ctx, id, body);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
