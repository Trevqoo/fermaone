import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';
import { recordAudit } from '@/domain/identity/audit';

export async function listFarms(ctx: AuthContext) {
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{
      id: string;
      code: string;
      name: string;
      country: string;
      currency: string;
      timezone: string;
      language: string;
      address: string;
      is_active: boolean;
    }>(
      `SELECT id, code, name, country, currency, timezone, language, address, is_active
       FROM farms WHERE organization_id = $1 AND is_active = TRUE ORDER BY created_at ASC`,
      [ctx.organizationId],
    );
    return res.rows.filter((f) => hasScopeAccess(ctx, { farmId: f.id }));
  });
}

export async function createFarm(
  ctx: AuthContext,
  input: {
    code: string;
    name: string;
    country?: string;
    currency?: string;
    timezone?: string;
    language?: 'fr' | 'en';
    address?: string;
  },
) {
  requirePermission(ctx, 'settings.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO farms (organization_id, code, name, country, currency, timezone, language, address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        ctx.organizationId,
        input.code.trim().toUpperCase(),
        input.name.trim(),
        input.country || ctx.organizationCountry,
        (input.currency || ctx.organizationCurrency).toUpperCase(),
        input.timezone || ctx.organizationTimezone,
        input.language || ctx.locale,
        input.address || '',
      ],
    );
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: ins.rows[0].id,
      actorUserId: ctx.userId,
      eventType: 'farm.created',
      entityType: 'farm',
      entityId: ins.rows[0].id,
      newValues: { code: input.code, name: input.name },
    });
    return { id: ins.rows[0].id };
  });
}

export async function listBuildings(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'animals.read', { farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const bRes = await tx.client.query<{
      id: string;
      farm_id: string;
      code: string;
      name: string;
      building_type: string;
      compatible_species_codes: string[];
      max_capacity: number;
      is_isolation: boolean;
      health_restriction_note: string;
      map_x: number;
      map_y: number;
      map_w: number;
      map_h: number;
    }>(
      `SELECT id, farm_id, code, name, building_type, compatible_species_codes, max_capacity,
              is_isolation, health_restriction_note, map_x, map_y, map_w, map_h
       FROM buildings
       WHERE organization_id = $1 AND is_active = TRUE
         ${farmId ? 'AND farm_id = $2' : ''}
       ORDER BY map_y ASC, map_x ASC, name ASC`,
      farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
    );

    const lotsRes = await tx.client.query<{
      id: string;
      building_id: string | null;
      code: string;
      name: string;
      living_count: number;
      is_isolated: boolean;
      health_status: string;
      species_id: string;
      species_code: string;
      species_name_fr: string;
      species_name_en: string;
    }>(
      `SELECT l.id, l.building_id, l.code, l.name, l.living_count, l.is_isolated, l.health_status,
              l.species_id, s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en
       FROM animal_lots l
       JOIN species s ON s.id = l.species_id
       WHERE l.organization_id = $1 AND l.status = 'active' AND l.living_count > 0`,
      [ctx.organizationId],
    );

    const movRes = await tx.client.query<{
      id: string;
      destination_building_id: string | null;
      source_lot_id: string;
      planned_qty: number;
      status: string;
    }>(
      `SELECT id, destination_building_id, source_lot_id, planned_qty, status
       FROM animal_movements
       WHERE organization_id = $1 AND status IN ('recommended', 'planned', 'in_progress')`,
      [ctx.organizationId],
    );

    return bRes.rows
      .filter((b) => hasScopeAccess(ctx, { farmId: b.farm_id, buildingId: b.id }))
      .map((b) => {
        const lots = lotsRes.rows.filter((l) => l.building_id === b.id);
        const occupancy = lots.reduce((sum, l) => sum + Number(l.living_count), 0);
        const incomingMovements = movRes.rows.filter((m) => m.destination_building_id === b.id);
        const lotIdsInBuilding = new Set(lots.map((l) => l.id));
        const outgoingMovements = movRes.rows.filter((m) => lotIdsInBuilding.has(m.source_lot_id));

        return {
          ...b,
          occupancy,
          utilizationPct: b.max_capacity > 0 ? Math.round((occupancy / b.max_capacity) * 100) : null,
          overCapacity: occupancy > b.max_capacity,
          lots,
          incomingMovementsCount: incomingMovements.length,
          outgoingMovementsCount: outgoingMovements.length,
        };
      });
  });
}

export async function createOrUpdateBuilding(
  ctx: AuthContext,
  input: {
    id?: string;
    farmId: string;
    code: string;
    name: string;
    buildingType?: string;
    compatibleSpeciesCodes: string[];
    maxCapacity: number;
    isIsolation?: boolean;
    healthRestrictionNote?: string;
    mapX?: number;
    mapY?: number;
    mapW?: number;
    mapH?: number;
  },
) {
  requirePermission(ctx, 'settings.manage', { farmId: input.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    if (input.id) {
      await tx.client.query(
        `UPDATE buildings
         SET code = $2, name = $3, building_type = $4, compatible_species_codes = $5::jsonb, max_capacity = $6,
             is_isolation = $7, health_restriction_note = $8, map_x = $9, map_y = $10, map_w = $11, map_h = $12, updated_at = NOW()
         WHERE id = $1 AND organization_id = $13`,
        [
          input.id,
          input.code.trim().toUpperCase(),
          input.name.trim(),
          input.buildingType || (input.isIsolation ? 'isolation' : 'livestock'),
          JSON.stringify(input.compatibleSpeciesCodes),
          input.maxCapacity,
          Boolean(input.isIsolation),
          input.healthRestrictionNote || '',
          input.mapX ?? 0,
          input.mapY ?? 0,
          input.mapW ?? 1,
          input.mapH ?? 1,
          ctx.organizationId,
        ],
      );
      await recordAudit(tx, {
        organizationId: ctx.organizationId,
        farmId: input.farmId,
        actorUserId: ctx.userId,
        eventType: 'building.updated',
        entityType: 'building',
        entityId: input.id,
        newValues: input as unknown as Record<string, unknown>,
      });
      return { id: input.id, updated: true };
    }

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO buildings (
         organization_id, farm_id, code, name, building_type, compatible_species_codes,
         max_capacity, is_isolation, health_restriction_note, map_x, map_y, map_w, map_h
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId,
        input.code.trim().toUpperCase(),
        input.name.trim(),
        input.buildingType || (input.isIsolation ? 'isolation' : 'livestock'),
        JSON.stringify(input.compatibleSpeciesCodes),
        input.maxCapacity,
        Boolean(input.isIsolation),
        input.healthRestrictionNote || '',
        input.mapX ?? 0,
        input.mapY ?? 0,
        input.mapW ?? 1,
        input.mapH ?? 1,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId,
      actorUserId: ctx.userId,
      eventType: 'building.created',
      entityType: 'building',
      entityId: ins.rows[0].id,
      newValues: input as unknown as Record<string, unknown>,
    });

    return { id: ins.rows[0].id };
  });
}

export async function listSpeciesCatalog(ctx: AuthContext, opts?: { includeInactive?: boolean }) {
  return withAuthTenantTx(ctx, async (tx) => {
    const includeInactive = Boolean(opts?.includeInactive);
    const spRes = await tx.client.query<{
      id: string;
      code: string;
      name_fr: string;
      name_en: string;
      icon_key: string;
      is_custom: boolean;
      is_active: boolean;
      living_count: string;
    }>(
      `SELECT s.id, s.code, s.name_fr, s.name_en, s.icon_key, s.is_custom,
              COALESCE(s.is_active, TRUE) AS is_active,
              COALESCE((
                SELECT SUM(l.living_count)
                FROM animal_lots l
                WHERE l.organization_id = s.organization_id AND l.species_id = s.id AND l.status = 'active'
              ), 0)::text AS living_count
       FROM species s
       WHERE s.organization_id = $1
         ${includeInactive ? '' : 'AND COALESCE(s.is_active, TRUE) = TRUE'}
       ORDER BY s.is_custom ASC, s.name_fr ASC`,
      [ctx.organizationId],
    );
    const ptRes = await tx.client.query<{
      id: string;
      species_id: string;
      code: string;
      name_fr: string;
      name_en: string;
      purpose: string;
    }>(`SELECT id, species_id, code, name_fr, name_en, purpose FROM production_types WHERE organization_id = $1`, [
      ctx.organizationId,
    ]);
    const phRes = await tx.client.query<{
      id: string;
      species_id: string;
      production_type_id: string | null;
      code: string;
      name_fr: string;
      name_en: string;
      sort_order: number;
      min_age_days: number;
      target_age_days: number | null;
      target_weight_g: number | null;
      sex_filter: string;
      default_building_id: string | null;
      requires_approval: boolean;
      is_restricted: boolean;
    }>(
      `SELECT id, species_id, production_type_id, code, name_fr, name_en, sort_order,
              min_age_days, target_age_days, target_weight_g, sex_filter, default_building_id,
              requires_approval, COALESCE(is_restricted, FALSE) AS is_restricted
       FROM lifecycle_phases WHERE organization_id = $1 ORDER BY sort_order ASC`,
      [ctx.organizationId],
    );

    const canSeeRestricted =
      ctx.isOwner ||
      ctx.permissions.has('animals.update') ||
      ctx.permissions.has('health.approve') ||
      ctx.permissions.has('settings.manage');

    return spRes.rows
      .filter((sp) => includeInactive || hasScopeAccess(ctx, { speciesId: sp.id }))
      .map((sp) => ({
        ...sp,
        livingCount: Number(sp.living_count || 0),
        productionTypes: ptRes.rows.filter((pt) => pt.species_id === sp.id),
        phases: phRes.rows.filter((ph) => ph.species_id === sp.id && (canSeeRestricted || !ph.is_restricted)),
      }));
  });
}

export async function createCustomSpecies(
  ctx: AuthContext,
  input: { code: string; nameFr: string; nameEn: string; iconKey?: string },
) {
  if (!ctx.permissions.has('settings.manage') && !ctx.permissions.has('animals.create')) {
    requirePermission(ctx, 'settings.manage');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const code = input.code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const existing = await tx.client.query<{ id: string }>(
      `SELECT id FROM species WHERE organization_id = $1 AND code = $2`,
      [ctx.organizationId, code],
    );
    if (existing.rows[0]) {
      await tx.client.query(`UPDATE species SET is_active = TRUE WHERE id = $1 AND organization_id = $2`, [
        existing.rows[0].id,
        ctx.organizationId,
      ]);
      return { id: existing.rows[0].id, code, reactivated: true };
    }
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO species (organization_id, code, name_fr, name_en, icon_key, is_custom, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE, TRUE) RETURNING id`,
      [ctx.organizationId, code, input.nameFr.trim(), input.nameEn.trim(), input.iconKey || 'custom'],
    );
    await tx.client.query(
      `INSERT INTO lifecycle_phases (organization_id, species_id, code, name_fr, name_en, sort_order, min_age_days)
       VALUES ($1, $2, 'initial', 'Phase initiale', 'Initial Phase', 1, 0)`,
      [ctx.organizationId, ins.rows[0].id],
    );
    return { id: ins.rows[0].id, code };
  });
}

export async function updateSpecies(
  ctx: AuthContext,
  speciesId: string,
  input: { isActive?: boolean; nameFr?: string; nameEn?: string },
) {
  if (!ctx.permissions.has('settings.manage') && !ctx.permissions.has('animals.create')) {
    requirePermission(ctx, 'settings.manage');
  }
  return withAuthTenantTx(ctx, async (tx) => {
    const curRes = await tx.client.query<{ id: string; code: string; name_fr: string; name_en: string; is_active: boolean }>(
      `SELECT id, code, name_fr, name_en, COALESCE(is_active, TRUE) AS is_active
       FROM species WHERE id = $1 AND organization_id = $2`,
      [speciesId, ctx.organizationId],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new ApiError(404, 'SPECIES_NOT_FOUND', 'Espèce introuvable');

    if (input.isActive === false) {
      const lotCnt = await tx.client.query<{ total: string }>(
        `SELECT COALESCE(SUM(living_count), 0)::text AS total
         FROM animal_lots WHERE organization_id = $1 AND species_id = $2 AND status = 'active'`,
        [ctx.organizationId, speciesId],
      );
      if (Number(lotCnt.rows[0]?.total || 0) > 0) {
        throw new ApiError(
          400,
          'SPECIES_HAS_ACTIVE_ANIMALS',
          'Impossible de masquer cette espèce tant que des animaux vivants y sont encore enregistrés.',
        );
      }
      const activeCnt = await tx.client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM species WHERE organization_id = $1 AND COALESCE(is_active, TRUE) = TRUE AND id <> $2`,
        [ctx.organizationId, speciesId],
      );
      if (Number(activeCnt.rows[0]?.cnt || 0) === 0) {
        throw new ApiError(
          400,
          'AT_LEAST_ONE_SPECIES_REQUIRED',
          'Vous devez conserver au moins une espèce active dans votre ferme.',
        );
      }
    }

    const nextActive = input.isActive ?? cur.is_active;
    const nextFr = input.nameFr !== undefined ? input.nameFr.trim() : cur.name_fr;
    const nextEn = input.nameEn !== undefined ? input.nameEn.trim() : cur.name_en;

    await tx.client.query(
      `UPDATE species SET is_active = $2, name_fr = $3, name_en = $4 WHERE id = $1 AND organization_id = $5`,
      [speciesId, nextActive, nextFr, nextEn, ctx.organizationId],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'species.updated',
      entityType: 'species',
      entityId: speciesId,
      previousValues: { isActive: cur.is_active, nameFr: cur.name_fr, nameEn: cur.name_en },
      newValues: { isActive: nextActive, nameFr: nextFr, nameEn: nextEn },
    });

    return { id: speciesId, code: cur.code, isActive: nextActive, updated: true };
  });
}

export async function upsertLifecyclePhase(
  ctx: AuthContext,
  input: {
    id?: string;
    speciesId: string;
    productionTypeId?: string | null;
    code: string;
    nameFr: string;
    nameEn: string;
    sortOrder: number;
    minAgeDays: number;
    targetAgeDays?: number | null;
    targetWeightG?: number | null;
    sexFilter?: 'all' | 'male' | 'female';
    defaultBuildingId?: string | null;
    requiresApproval?: boolean;
    isRestricted?: boolean;
  },
) {
  requirePermission(ctx, 'settings.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    if (input.id) {
      const res = await tx.client.query(
        `UPDATE lifecycle_phases
         SET name_fr = $2, name_en = $3, sort_order = $4, min_age_days = $5, target_age_days = $6,
             target_weight_g = $7, sex_filter = $8, default_building_id = $9, requires_approval = $10,
             is_restricted = COALESCE($12, is_restricted)
         WHERE id = $1 AND organization_id = $11`,
        [
          input.id,
          input.nameFr,
          input.nameEn,
          input.sortOrder,
          input.minAgeDays,
          input.targetAgeDays ?? null,
          input.targetWeightG ?? null,
          input.sexFilter ?? 'all',
          input.defaultBuildingId ?? null,
          input.requiresApproval ?? true,
          ctx.organizationId,
          input.isRestricted ?? null,
        ],
      );
      if (res.rowCount === 0) throw new ApiError(404, 'PHASE_NOT_FOUND', 'Phase introuvable');
      return { id: input.id };
    }
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO lifecycle_phases (
         organization_id, species_id, production_type_id, code, name_fr, name_en,
         sort_order, min_age_days, target_age_days, target_weight_g, sex_filter, default_building_id, requires_approval, is_restricted
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [
        ctx.organizationId,
        input.speciesId,
        input.productionTypeId ?? null,
        input.code.trim().toLowerCase(),
        input.nameFr,
        input.nameEn,
        input.sortOrder,
        input.minAgeDays,
        input.targetAgeDays ?? null,
        input.targetWeightG ?? null,
        input.sexFilter ?? 'all',
        input.defaultBuildingId ?? null,
        input.requiresApproval ?? true,
        Boolean(input.isRestricted),
      ],
    );
    return { id: ins.rows[0].id };
  });
}
