import QRCode from 'qrcode';
import { NextRequest, NextResponse } from 'next/server';
import { ApiError, handleApiError, requireAuth, requirePermission, withAuthTenantTx } from '@/lib/auth/session';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth(req);
    requirePermission(ctx, 'animals.read');
    const { id } = await context.params;

    const data = await withAuthTenantTx(ctx, async (tx) => {
      const bRes = await tx.client.query<{
        id: string;
        code: string;
        name: string;
        max_capacity: number;
        is_isolation: boolean;
        compatible_species_codes: string[];
        health_restriction_note: string;
        farm_name: string;
      }>(
        `SELECT b.*, f.name AS farm_name
         FROM buildings b
         JOIN farms f ON f.id = b.farm_id
         WHERE b.id = $1 AND b.organization_id = $2`,
        [id, ctx.organizationId],
      );
      const building = bRes.rows[0];
      if (!building) throw new ApiError(404, 'BUILDING_NOT_FOUND', 'Bâtiment introuvable');

      const lots = (
        await tx.client.query(
          `SELECT l.code, l.name, l.living_count, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                  lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en
           FROM animal_lots l
           JOIN species s ON s.id = l.species_id
           LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
           WHERE l.organization_id = $1 AND l.building_id = $2 AND l.status = 'active' AND l.living_count > 0
           ORDER BY l.code ASC`,
          [ctx.organizationId, building.id],
        )
      ).rows;

      return { building, lots };
    });

    const qrPayload = `FO-BLD-${data.building.code}`;
    const svg = await QRCode.toString(qrPayload, { type: 'svg', margin: 1, width: 160 });
    return NextResponse.json({
      building: data.building,
      lots: data.lots,
      qrCode: qrPayload,
      svg,
      organizationName: ctx.organizationName,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
