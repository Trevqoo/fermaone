import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { ApiError, handleApiError, requireAuth, requirePermission, withAuthTenantTx } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ lotId: string }> }) {
  try {
    const ctx = await requireAuth(req);
    const { lotId } = await context.params;

    const lot = await withAuthTenantTx(ctx, async (tx) => {
      const res = await tx.client.query<{
        id: string;
        farm_id: string;
        species_id: string;
        code: string;
        name: string;
        living_count: number;
        species_code: string;
        species_name_fr: string;
        species_name_en: string;
        building_name: string | null;
      }>(
        `SELECT l.id, l.farm_id, l.species_id, l.code, l.name, l.living_count,
                s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                b.name AS building_name
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         LEFT JOIN buildings b ON b.id = l.building_id
         WHERE l.id = $1 AND l.organization_id = $2`,
        [lotId, ctx.organizationId],
      );
      return res.rows[0];
    });

    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'animals.read', {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      lotId: lot.id,
    });

    const svg = await QRCode.toString(lot.code, { type: 'svg', margin: 2, width: 220 });
    return NextResponse.json({ lot, svg });
  } catch (err) {
    return handleApiError(err);
  }
}
