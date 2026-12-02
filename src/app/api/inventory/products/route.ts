import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createProduct, listInventoryOverview } from '@/domain/inventory/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const createSchema = z.object({
  farmId: z.string().uuid().nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  sku: z.string().min(2).max(60),
  name: z.string().min(2).max(150),
  category: z.enum(['feed', 'veterinary', 'vaccine', 'equipment', 'supplies', 'packaging', 'sale_product']),
  unit: z.string().min(1).max(30),
  purchaseCostMinor: z.number().int().min(0),
  salePriceMinor: z.number().int().min(0).optional(),
  minThreshold: z.number().min(0).optional(),
  description: z.string().max(400).optional(),
  targetSpeciesCodes: z.array(z.string()).optional(),
  photoFileId: z.string().uuid().nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const farmId = req.nextUrl.searchParams.get('farmId') || undefined;
    const data = await listInventoryOverview(ctx, farmId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = createSchema.parse(await req.json());
    const res = await createProduct(ctx, body);
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
