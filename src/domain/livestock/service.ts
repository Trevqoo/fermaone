import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';
import type { TxContext } from '@/db';
import { recordAudit } from '@/domain/identity/audit';
import { computeDynamicAgeDays, findRecommendedPhaseForAge } from '@/lib/format/age';
import { computeExpectedBirthDate } from '@/lib/format/withdrawal';
import { syncVaccinationPlanForLot } from '@/domain/health/service';
import { getRecommendedFeedProgramsForPhase, recalculateFutureFeedingTasksForLot } from '@/domain/programs/service';

function canViewRestrictedPhases(ctx: AuthContext): boolean {
  return (
    ctx.isOwner ||
    ctx.permissions.has('animals.update') ||
    ctx.permissions.has('health.approve') ||
    ctx.permissions.has('settings.manage')
  );
}

function hasExplicitLotScope(ctx: AuthContext, lotId: string): boolean {
  return ctx.scopes.some((s) => s.lotId === lotId);
}

export interface SexSplit {
  maleQty: number;
  femaleQty: number;
  unknownSexQty: number;
}

export function allocateSexSplit(
  lot: { living_count: number; male_count: number; female_count: number; unknown_sex_count: number },
  qty: number,
  requested?: Partial<SexSplit>,
): SexSplit {
  if (qty <= 0) throw new ApiError(400, 'INVALID_QUANTITY', 'La quantité doit être positive / Quantity must be positive');
  if (qty > lot.living_count) {
    throw new ApiError(
      400,
      'EXCEEDS_AVAILABLE_COUNT',
      `Quantité demandée (${qty}) supérieure aux animaux vivants (${lot.living_count})`,
    );
  }

  if (
    requested &&
    requested.maleQty !== undefined &&
    requested.femaleQty !== undefined &&
    requested.unknownSexQty !== undefined
  ) {
    const sum = requested.maleQty + requested.femaleQty + requested.unknownSexQty;
    if (sum !== qty) {
      throw new ApiError(400, 'SEX_SPLIT_MISMATCH', 'La répartition mâles/femelles/inconnus ne correspond pas au total');
    }
    if (
      requested.maleQty > lot.male_count ||
      requested.femaleQty > lot.female_count ||
      requested.unknownSexQty > lot.unknown_sex_count
    ) {
      throw new ApiError(400, 'SEX_SPLIT_EXCEEDS_LOT', 'Répartition par sexe supérieure au lot disponible');
    }
    return {
      maleQty: requested.maleQty,
      femaleQty: requested.femaleQty,
      unknownSexQty: requested.unknownSexQty,
    };
  }

  // Proportional / greedy allocation preserving exact sum and non-negative buckets
  let remaining = qty;
  const takeMale = Math.min(lot.male_count, Math.round((lot.male_count / lot.living_count) * qty));
  remaining -= takeMale;
  const takeFemale = Math.min(lot.female_count, remaining, Math.round((lot.female_count / lot.living_count) * qty));
  remaining -= takeFemale;
  const takeUnknown = Math.min(lot.unknown_sex_count, remaining);
  remaining -= takeUnknown;

  let m = takeMale;
  let f = takeFemale;
  let u = takeUnknown;
  while (remaining > 0) {
    if (m < lot.male_count) {
      m += 1;
      remaining -= 1;
    } else if (f < lot.female_count) {
      f += 1;
      remaining -= 1;
    } else if (u < lot.unknown_sex_count) {
      u += 1;
      remaining -= 1;
    } else {
      break;
    }
  }
  return { maleQty: m, femaleQty: f, unknownSexQty: u };
}

async function validateBuildingDestination(
  tx: TxContext,
  organizationId: string,
  buildingId: string,
  speciesCode: string,
  incomingQty: number,
  overrideCompatibility: boolean,
  overrideCapacity: boolean,
  canOverride: boolean,
) {
  const bRes = await tx.client.query<{
    id: string;
    farm_id: string;
    name: string;
    compatible_species_codes: string[];
    max_capacity: number;
    is_isolation: boolean;
  }>(
    `SELECT id, farm_id, name, compatible_species_codes, max_capacity, is_isolation
     FROM buildings WHERE id = $1 AND organization_id = $2`,
    [buildingId, organizationId],
  );
  const b = bRes.rows[0];
  if (!b) throw new ApiError(404, 'BUILDING_NOT_FOUND', 'Bâtiment introuvable / Building not found');

  const compat = Array.isArray(b.compatible_species_codes) ? b.compatible_species_codes : [];
  if (compat.length > 0 && !compat.includes(speciesCode)) {
    if (!(overrideCompatibility && canOverride)) {
      throw new ApiError(
        400,
        'INCOMPATIBLE_BUILDING',
        `Le bâtiment "${b.name}" n'accepte pas l'espèce "${speciesCode}" / Incompatible building species`,
      );
    }
  }

  const occRes = await tx.client.query<{ total: string }>(
    `SELECT COALESCE(SUM(living_count), 0) AS total
     FROM animal_lots WHERE building_id = $1 AND organization_id = $2 AND status = 'active'`,
    [buildingId, organizationId],
  );
  const currentOcc = Number(occRes.rows[0]?.total || 0);
  if (currentOcc + incomingQty > b.max_capacity) {
    if (!(overrideCapacity && canOverride)) {
      throw new ApiError(
        409,
        'CAPACITY_EXCEEDED',
        `Capacité dépassée pour "${b.name}" (${currentOcc + incomingQty} / ${b.max_capacity})`,
      );
    }
  }
  return b;
}

export async function getSpeciesUniversesOverview(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'animals.read', { farmId });

  return withAuthTenantTx(ctx, async (tx) => {
    const spRes = await tx.client.query<{
      id: string;
      code: string;
      name_fr: string;
      name_en: string;
      icon_key: string;
    }>(
      `SELECT id, code, name_fr, name_en, icon_key
       FROM species
       WHERE organization_id = $1 AND COALESCE(is_active, TRUE) = TRUE
       ORDER BY is_custom ASC, name_fr ASC`,
      [ctx.organizationId],
    );

    const lotsRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      lifecycle_phase_id: string | null;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
      is_isolated: boolean;
      birth_date: string | null;
      approximate_age_days: number | null;
      age_recorded_at: string | null;
      created_at: string;
      age_unknown: boolean;
      target_age_days: number | null;
      phase_is_restricted: boolean;
      health_status: string;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, l.building_id, l.lifecycle_phase_id,
              l.living_count, l.male_count, l.female_count, l.unknown_sex_count,
              l.is_isolated, l.birth_date, l.approximate_age_days, l.age_recorded_at, l.created_at,
              l.age_unknown, lp.target_age_days, COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
              l.health_status
       FROM animal_lots l
       LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
       WHERE l.organization_id = $1 AND l.status = 'active'
         ${farmId ? 'AND l.farm_id = $2' : ''}`,
      farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
    );

    const lossRes = await tx.client.query<{ species_id: string; total: string }>(
      `SELECT l.species_id, COALESCE(SUM(m.quantity), 0) AS total
       FROM mortality_events m
       JOIN animal_lots l ON l.id = m.lot_id
       WHERE m.organization_id = $1 AND m.occurred_at >= NOW() - INTERVAL '30 days'
         ${farmId ? 'AND m.farm_id = $2' : ''}
       GROUP BY l.species_id`,
      farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
    );
    const lossMap = new Map(lossRes.rows.map((r) => [r.species_id, Number(r.total)]));

    const movRes = await tx.client.query<{ species_id: string; cnt: string }>(
      `SELECT l.species_id, COUNT(*) AS cnt
       FROM animal_movements mv
       JOIN animal_lots l ON l.id = mv.source_lot_id
       WHERE mv.organization_id = $1 AND mv.status IN ('recommended', 'planned', 'in_progress')
         ${farmId ? 'AND mv.farm_id = $2' : ''}
       GROUP BY l.species_id`,
      farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
    );
    const movMap = new Map(movRes.rows.map((r) => [r.species_id, Number(r.cnt)]));

    const phasesRes = await tx.client.query<{
      id: string;
      species_id: string;
      name_fr: string;
      name_en: string;
      sort_order: number;
      is_restricted: boolean;
    }>(
      `SELECT id, species_id, name_fr, name_en, sort_order, COALESCE(is_restricted, FALSE) AS is_restricted
       FROM lifecycle_phases
       WHERE organization_id = $1
       ORDER BY sort_order ASC`,
      [ctx.organizationId],
    );

    const seeRestricted = canViewRestrictedPhases(ctx);
    return spRes.rows
      .filter((sp) => hasScopeAccess(ctx, { farmId, speciesId: sp.id }))
      .map((sp) => {
        const spLots = lotsRes.rows.filter(
          (l) =>
            l.species_id === sp.id &&
            (seeRestricted || !l.phase_is_restricted || hasExplicitLotScope(ctx, l.id)) &&
            hasScopeAccess(ctx, { farmId: l.farm_id, speciesId: l.species_id, buildingId: l.building_id, lotId: l.id }),
        );
        const living = spLots.reduce((s, l) => s + Number(l.living_count), 0);
        const males = spLots.reduce((s, l) => s + Number(l.male_count), 0);
        const females = spLots.reduce((s, l) => s + Number(l.female_count), 0);
        const unknownSex = spLots.reduce((s, l) => s + Number(l.unknown_sex_count), 0);
        const isolated = spLots.filter((l) => l.is_isolated).reduce((s, l) => s + Number(l.living_count), 0);
        const readyTransition = spLots.filter((l) => {
          if (l.is_isolated || l.phase_is_restricted || l.target_age_days === null) return false;
          const dynAge = computeDynamicAgeDays(l);
          return dynAge !== null && dynAge >= l.target_age_days;
        }).length;

        const spPhases = phasesRes.rows
          .filter((ph) => ph.species_id === sp.id && (seeRestricted || !ph.is_restricted))
          .map((ph) => ({
            phaseId: ph.id,
            nameFr: ph.name_fr,
            nameEn: ph.name_en,
            isRestricted: ph.is_restricted,
            count: spLots
              .filter((l) => !l.is_isolated && l.lifecycle_phase_id === ph.id)
              .reduce((s, l) => s + Number(l.living_count), 0),
          }));

        return {
          ...sp,
          livingCount: living,
          maleCount: males,
          femaleCount: females,
          unknownSexCount: unknownSex,
          isolatedCount: isolated,
          lotsCount: spLots.filter((l) => l.living_count > 0).length,
          readyForTransitionLots: readyTransition,
          scheduledMovements: movMap.get(sp.id) ?? 0,
          recentLosses30d: lossMap.get(sp.id) ?? 0,
          phaseBreakdown: spPhases,
        };
      });
  });
}

export async function listLots(
  ctx: AuthContext,
  filters?: { farmId?: string; speciesCode?: string; includeZero?: boolean },
) {
  requirePermission(ctx, 'animals.read', { farmId: filters?.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const params: unknown[] = [ctx.organizationId];
    let sql = `
      SELECT l.*,
             TO_CHAR(l.birth_date, 'YYYY-MM-DD') AS birth_date,
             TO_CHAR(l.target_sale_date, 'YYYY-MM-DD') AS target_sale_date,
             s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en, s.icon_key,
             pt.name_fr AS prod_type_name_fr, pt.name_en AS prod_type_name_en,
             lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en, lp.min_age_days, lp.target_age_days,
             COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
             b.name AS building_name, b.code AS building_code, b.is_isolation AS building_is_isolation,
             (SELECT COUNT(*)::int FROM health_cases hc WHERE hc.lot_id = l.id AND hc.status IN ('open', 'in_treatment', 'monitoring')) AS open_health_cases_count
      FROM animal_lots l
      JOIN species s ON s.id = l.species_id
      LEFT JOIN production_types pt ON pt.id = l.production_type_id
      LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
      LEFT JOIN buildings b ON b.id = l.building_id
      WHERE l.organization_id = $1 AND l.status = 'active'
    `;
    if (!filters?.includeZero) {
      sql += ` AND l.living_count > 0`;
    }
    if (filters?.farmId) {
      params.push(filters.farmId);
      sql += ` AND l.farm_id = $${params.length}`;
    }
    if (filters?.speciesCode) {
      params.push(filters.speciesCode);
      sql += ` AND s.code = $${params.length}`;
    }
    sql += ` ORDER BY l.is_isolated ASC, l.code ASC`;

    const res = await tx.client.query(sql, params);
    const seeRestricted = canViewRestrictedPhases(ctx);
    return res.rows
      .filter((r) => {
        if (r.phase_is_restricted && !seeRestricted && !hasExplicitLotScope(ctx, String(r.id))) {
          return false;
        }
        return hasScopeAccess(ctx, {
          farmId: r.farm_id as string,
          speciesId: r.species_id as string,
          buildingId: (r.building_id as string | null) ?? undefined,
          lotId: r.id as string,
        });
      })
      .map((r): Record<string, unknown> & {
        current_age_days: number | null;
        is_ready_for_sale: boolean;
        progress_to_target_pct: number | null;
      } => {
        const avgG = r.average_weight_g != null ? Number(r.average_weight_g) : null;
        const targetG = r.target_weight_g != null ? Number(r.target_weight_g) : null;
        const hasWithdrawal = Boolean(r.withdrawal_until && new Date(String(r.withdrawal_until)) > new Date());
        const progressPct = avgG !== null && targetG !== null && targetG > 0
          ? Math.min(100, Math.round((avgG / targetG) * 100))
          : null;
        const isReady = Boolean(
          avgG !== null &&
          targetG !== null &&
          targetG > 0 &&
          avgG >= targetG &&
          !r.is_isolated &&
          !hasWithdrawal &&
          Number(r.open_health_cases_count || 0) === 0,
        );
        return {
          ...r,
          current_age_days: computeDynamicAgeDays(r),
          is_ready_for_sale: isReady,
          progress_to_target_pct: progressPct,
        };
      });
  });
}

export async function getLotDetail(ctx: AuthContext, lotId: string) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query(
      `SELECT l.*,
              TO_CHAR(l.birth_date, 'YYYY-MM-DD') AS birth_date,
              TO_CHAR(l.target_sale_date, 'YYYY-MM-DD') AS target_sale_date,
              s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en, s.icon_key,
              lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en, lp.target_age_days,
              COALESCE(lp.is_restricted, FALSE) AS phase_is_restricted,
              b.name AS building_name, b.code AS building_code
       FROM animal_lots l
       JOIN species s ON s.id = l.species_id
       LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
       LEFT JOIN buildings b ON b.id = l.building_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const rawLot = lotRes.rows[0];
    if (!rawLot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable / Lot not found');

    requirePermission(ctx, 'animals.read', {
      farmId: rawLot.farm_id as string,
      speciesId: rawLot.species_id as string,
      buildingId: rawLot.building_id as string | null,
      lotId: rawLot.id as string,
    });

    if (rawLot.phase_is_restricted && !canViewRestrictedPhases(ctx) && !hasExplicitLotScope(ctx, String(rawLot.id))) {
      throw new ApiError(403, 'FORBIDDEN', 'Accès restreint à cette étape / Restricted lifecycle stage');
    }

    const lot: Record<string, unknown> & { current_age_days: number | null } = {
      ...rawLot,
      current_age_days: computeDynamicAgeDays(rawLot),
    };

    const rootId = (lot.root_lot_id as string | null) || (lot.id as string);
    const familyLots = (
      await tx.client.query(
        `SELECT l.id, l.code, l.name, l.living_count, l.male_count, l.female_count, l.unknown_sex_count,
                l.is_isolated, l.health_status, l.parent_lot_id, l.root_lot_id,
                b.name AS building_name, lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en
         FROM animal_lots l
         LEFT JOIN buildings b ON b.id = l.building_id
         LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
         WHERE l.organization_id = $1 AND (l.id = $2 OR l.root_lot_id = $2 OR l.parent_lot_id = $2)
         ORDER BY l.created_at ASC`,
        [ctx.organizationId, rootId],
      )
    ).rows;

    const individuals = (
      await tx.client.query(
        `SELECT * FROM individual_animals WHERE lot_id = $1 AND organization_id = $2 ORDER BY tag_number ASC`,
        [lotId, ctx.organizationId],
      )
    ).rows;

    const events = (
      await tx.client.query(
        `SELECT e.*, u.full_name AS actor_name
         FROM animal_events e
         LEFT JOIN users u ON u.id = e.actor_user_id
         WHERE e.lot_id = $1 AND e.organization_id = $2
         ORDER BY e.occurred_at DESC LIMIT 50`,
        [lotId, ctx.organizationId],
      )
    ).rows;

    const movements = (
      await tx.client.query(
        `SELECT mv.*, db.name AS destination_building_name
         FROM animal_movements mv
         LEFT JOIN buildings db ON db.id = mv.destination_building_id
         WHERE mv.organization_id = $1 AND (mv.source_lot_id = $2 OR mv.destination_lot_id = $2)
         ORDER BY mv.created_at DESC LIMIT 30`,
        [ctx.organizationId, lotId],
      )
    ).rows;

    const mortalities = (
      await tx.client.query(
        `SELECT * FROM mortality_events WHERE lot_id = $1 AND organization_id = $2 ORDER BY occurred_at DESC`,
        [lotId, ctx.organizationId],
      )
    ).rows;

    const openCasesRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM health_cases WHERE lot_id = $1 AND organization_id = $2 AND status IN ('open', 'in_treatment', 'monitoring')`,
      [lotId, ctx.organizationId],
    );
    const openHealthCasesCount = Number(openCasesRes.rows[0]?.cnt || 0);

    const reproductionEvents = (
      await tx.client.query(
        `SELECT re.*,
                TO_CHAR(re.expected_birth_date, 'YYYY-MM-DD') AS expected_birth_date,
                ia.tag_number, ia.name AS animal_name, ol.code AS offspring_lot_code, u.full_name AS actor_name
         FROM reproduction_events re
         JOIN individual_animals ia ON ia.id = re.individual_animal_id
         LEFT JOIN animal_lots ol ON ol.id = re.offspring_lot_id
         LEFT JOIN users u ON u.id = re.actor_user_id
         WHERE re.lot_id = $1 AND re.organization_id = $2
         ORDER BY re.occurred_at DESC LIMIT 50`,
        [lotId, ctx.organizationId],
      )
    ).rows;

    const recommendedStageFeedPrograms = await getRecommendedFeedProgramsForPhase(
      tx,
      ctx.organizationId,
      String(lot.species_id),
      (lot.lifecycle_phase_id as string | null) ?? null,
    );

    const enrichedLot: Record<string, unknown> & {
      current_age_days: number | null;
      open_health_cases_count: number;
    } = { ...lot, open_health_cases_count: openHealthCasesCount };

    return {
      lot: enrichedLot,
      familyLots,
      individuals,
      events,
      movements,
      mortalities,
      reproductionEvents,
      recommendedStageFeedPrograms,
    };
  });
}

export async function createAnimalLot(
  ctx: AuthContext,
  input: {
    farmId: string;
    speciesId: string;
    productionTypeId?: string | null;
    lifecyclePhaseId?: string | null;
    buildingId?: string | null;
    code?: string;
    name: string;
    trackingMode: 'group' | 'individual';
    livingCount: number;
    maleCount?: number | null;
    femaleCount?: number | null;
    unknownSexCount?: number | null;
    birthDate?: string | null;
    approximateAgeDays?: number | null;
    ageUnknown?: boolean;
    averageWeightG?: number | null;
    origin?: string;
    notes?: string;
    programTemplateId?: string | null;
  },
) {
  requirePermission(ctx, 'animals.create', { farmId: input.farmId, speciesId: input.speciesId });

  const male = input.maleCount ?? 0;
  const female = input.femaleCount ?? 0;
  let unknown = input.unknownSexCount ?? null;

  if (unknown === null) {
    const known = male + female;
    if (known > input.livingCount) {
      throw new ApiError(400, 'SEX_SUM_EXCEEDS_TOTAL', 'La somme mâles + femelles dépasse le total');
    }
    unknown = input.livingCount - known;
  } else if (male + female + unknown !== input.livingCount) {
    throw new ApiError(400, 'SEX_SUM_MISMATCH', 'mâles + femelles + inconnus doit égaler le nombre total');
  }

  return withAuthTenantTx(ctx, async (tx) => {
    const spRes = await tx.client.query<{ id: string; code: string }>(
      `SELECT id, code FROM species WHERE id = $1 AND organization_id = $2`,
      [input.speciesId, ctx.organizationId],
    );
    const sp = spRes.rows[0];
    if (!sp) throw new ApiError(404, 'SPECIES_NOT_FOUND', 'Espèce introuvable');
    // Ensure species becomes active as soon as the farmer registers a lot for it
    await tx.client.query(`UPDATE species SET is_active = TRUE WHERE id = $1 AND organization_id = $2`, [
      sp.id,
      ctx.organizationId,
    ]);

    if (input.buildingId) {
      await validateBuildingDestination(
        tx,
        ctx.organizationId,
        input.buildingId,
        sp.code,
        input.livingCount,
        false,
        false,
        false,
      );
    }

    const ageUnknown = input.ageUnknown ?? (!input.birthDate && input.approximateAgeDays == null);
    const ageRecordedAt = !ageUnknown && !input.birthDate && input.approximateAgeDays != null ? new Date() : null;
    const computedAge = computeDynamicAgeDays({
      birth_date: input.birthDate || null,
      approximate_age_days: input.approximateAgeDays ?? null,
      age_recorded_at: ageRecordedAt,
      age_unknown: ageUnknown,
    });

    let phaseId = input.lifecyclePhaseId ?? null;
    if (!phaseId) {
      const phRes = await tx.client.query<{
        id: string;
        min_age_days: number;
        target_age_days: number | null;
        is_restricted: boolean;
      }>(
        `SELECT id, min_age_days, target_age_days, COALESCE(is_restricted, FALSE) AS is_restricted
         FROM lifecycle_phases
         WHERE organization_id = $1 AND species_id = $2
         ORDER BY sort_order ASC`,
        [ctx.organizationId, sp.id],
      );
      phaseId = findRecommendedPhaseForAge(phRes.rows, computedAge)?.id ?? phRes.rows[0]?.id ?? null;
    }

    const code = (input.code?.trim() || `${sp.code.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`).toUpperCase();

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
         birth_date, approximate_age_days, age_recorded_at, age_unknown, average_weight_g, origin, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       RETURNING id`,
      [
        ctx.organizationId,
        input.farmId,
        sp.id,
        input.productionTypeId ?? null,
        phaseId,
        input.buildingId ?? null,
        code,
        input.name.trim(),
        input.trackingMode,
        input.livingCount,
        male,
        female,
        unknown,
        input.birthDate || null,
        input.approximateAgeDays ?? null,
        ageRecordedAt,
        ageUnknown,
        input.averageWeightG ?? null,
        input.origin || '',
        input.notes || '',
      ],
    );
    const lotId = ins.rows[0].id;

    await tx.client.query(
      `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
       VALUES ($1, $2, $3, 'lot_registered', $4, $5::jsonb, $6)`,
      [
        ctx.organizationId,
        input.farmId,
        lotId,
        input.livingCount,
        JSON.stringify({ male, female, unknown, ageUnknown }),
        ctx.userId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId,
      actorUserId: ctx.userId,
      eventType: 'lot.created',
      entityType: 'animal_lot',
      entityId: lotId,
      newValues: { code, name: input.name, livingCount: input.livingCount, male, female, unknown },
    });

    await syncVaccinationPlanForLot(tx, ctx.organizationId, lotId);

    return { id: lotId, code };
  });
}

export async function updateAnimalLot(
  ctx: AuthContext,
  lotId: string,
  input: {
    name?: string;
    maleCount?: number;
    femaleCount?: number;
    unknownSexCount?: number;
    approximateAgeDays?: number | null;
    ageUnknown?: boolean;
    birthDate?: string | null;
    lifecyclePhaseId?: string | null;
    averageWeightG?: number | null;
    targetWeightG?: number | null;
    targetSaleDate?: string | null;
    notes?: string;
    reason?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const ex = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
      approximate_age_days: number | null;
      age_unknown: boolean;
      name: string;
    }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [lotId, ctx.organizationId]);
    const lot = ex.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');

    requirePermission(ctx, 'animals.update', {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      buildingId: lot.building_id,
      lotId: lot.id,
    });

    if (input.lifecyclePhaseId) {
      const phCheck = await tx.client.query<{ id: string }>(
        `SELECT id FROM lifecycle_phases WHERE id = $1 AND organization_id = $2 AND species_id = $3`,
        [input.lifecyclePhaseId, ctx.organizationId, lot.species_id],
      );
      if (!phCheck.rows[0]) {
        throw new ApiError(400, 'INVALID_PHASE', 'Cette phase n’appartient pas à l’espèce du lot');
      }
    }

    const nextM = input.maleCount ?? lot.male_count;
    const nextF = input.femaleCount ?? lot.female_count;
    const nextU = input.unknownSexCount ?? lot.unknown_sex_count;
    if (nextM + nextF + nextU !== lot.living_count) {
      throw new ApiError(
        400,
        'SEX_SUM_MISMATCH',
        `La somme (${nextM + nextF + nextU}) doit égaler l'effectif vivant (${lot.living_count})`,
      );
    }

    const updateAgeRecordedAt =
      input.approximateAgeDays !== undefined || input.birthDate !== undefined || input.ageUnknown === true;
    const nextAgeRecordedAt =
      input.ageUnknown === true || (input.birthDate !== undefined && input.birthDate !== null)
        ? null
        : input.approximateAgeDays !== undefined && input.approximateAgeDays !== null
          ? new Date()
          : null;

    const normalizedTargetSaleDate =
      input.targetSaleDate === undefined || input.targetSaleDate === null || input.targetSaleDate.trim() === ''
        ? null
        : /^\d{4}-\d{2}-\d{2}$/.test(input.targetSaleDate.trim())
          ? input.targetSaleDate.trim()
          : (() => {
              throw new ApiError(400, 'INVALID_DATE', 'Format de date invalide (attendu AAAA-MM-JJ)');
            })();

    const normalizedBirthDate =
      input.birthDate === undefined || input.birthDate === null || input.birthDate.trim() === ''
        ? null
        : /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate.trim())
          ? input.birthDate.trim()
          : (() => {
              throw new ApiError(400, 'INVALID_DATE', 'Format de date de naissance invalide (attendu AAAA-MM-JJ)');
            })();

    await tx.client.query(
      `UPDATE animal_lots
       SET name = COALESCE($2, name),
           male_count = $3,
           female_count = $4,
           unknown_sex_count = $5,
           approximate_age_days = CASE WHEN $6::boolean THEN $7 ELSE approximate_age_days END,
           age_unknown = COALESCE($8, age_unknown),
           birth_date = CASE WHEN $9::boolean THEN $10::date ELSE birth_date END,
           average_weight_g = COALESCE($11, average_weight_g),
           notes = COALESCE($12, notes),
           lifecycle_phase_id = CASE WHEN $13::boolean THEN $14 ELSE lifecycle_phase_id END,
           age_recorded_at = CASE WHEN $15::boolean THEN $16 ELSE age_recorded_at END,
           target_weight_g = CASE WHEN $17::boolean THEN $18 ELSE target_weight_g END,
           target_sale_date = CASE WHEN $19::boolean THEN $20::date ELSE target_sale_date END,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [
        lotId,
        input.name ?? null,
        nextM,
        nextF,
        nextU,
        input.approximateAgeDays !== undefined,
        input.approximateAgeDays ?? null,
        input.ageUnknown ?? null,
        input.birthDate !== undefined,
        normalizedBirthDate,
        input.averageWeightG ?? null,
        input.notes ?? null,
        input.lifecyclePhaseId !== undefined,
        input.lifecyclePhaseId ?? null,
        updateAgeRecordedAt,
        nextAgeRecordedAt,
        input.targetWeightG !== undefined,
        input.targetWeightG ?? null,
        input.targetSaleDate !== undefined,
        normalizedTargetSaleDate,
      ],
    );

    if (updateAgeRecordedAt) {
      await syncVaccinationPlanForLot(tx, ctx.organizationId, lotId);
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'lot.updated',
      entityType: 'animal_lot',
      entityId: lotId,
      previousValues: {
        name: lot.name,
        male: lot.male_count,
        female: lot.female_count,
        unknown: lot.unknown_sex_count,
        approximateAgeDays: lot.approximate_age_days,
      },
      newValues: input as unknown as Record<string, unknown>,
      reason: input.reason || 'Mise à jour fiche lot',
    });

    return { updated: true };
  });
}

export async function addIndividualAnimal(
  ctx: AuthContext,
  lotId: string,
  input: {
    tagNumber: string;
    rfidCode?: string;
    name?: string;
    sex?: 'male' | 'female' | 'unknown';
    birthDate?: string | null;
    approximateAgeDays?: number | null;
    weightG?: number | null;
    origin?: string;
    reproductionNotes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{ id: string; farm_id: string; species_id: string; building_id: string | null }>(
      `SELECT id, farm_id, species_id, building_id FROM animal_lots WHERE id = $1 AND organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'animals.update', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    const tag = input.tagNumber.trim().toUpperCase();
    const qrCode = `FO-ANI-${tag}`;
    const sex = input.sex ?? 'unknown';

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO individual_animals (
         organization_id, farm_id, lot_id, tag_number, qr_code, rfid_code, name, sex,
         birth_date, approximate_age_days, age_unknown, weight_g, origin, reproduction_notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        tag,
        qrCode,
        input.rfidCode || null,
        input.name || '',
        sex,
        input.birthDate || null,
        input.approximateAgeDays ?? null,
        !input.birthDate && input.approximateAgeDays == null,
        input.weightG ?? null,
        input.origin || '',
        input.reproductionNotes || '',
      ],
    );

    const sexCol = sex === 'male' ? 'male_count' : sex === 'female' ? 'female_count' : 'unknown_sex_count';
    await tx.client.query(
      `UPDATE animal_lots SET living_count = living_count + 1, ${sexCol} = ${sexCol} + 1, version = version + 1, updated_at = NOW() WHERE id = $1`,
      [lot.id],
    );
    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, lot.id);

    return { id: ins.rows[0].id, tagNumber: tag, qrCode };
  });
}

export async function splitLotIntoSubgroup(
  ctx: AuthContext,
  sourceLotId: string,
  input: {
    subgroupName: string;
    subgroupCode?: string;
    quantity: number;
    sexSplit?: Partial<SexSplit>;
    destinationBuildingId?: string | null;
    lifecyclePhaseId?: string | null;
    approximateAgeDays?: number | null;
    reason?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const srcRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      production_type_id: string | null;
      lifecycle_phase_id: string | null;
      building_id: string | null;
      root_lot_id: string | null;
      code: string;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
      birth_date: string | null;
      approximate_age_days: number | null;
      age_recorded_at: string | null;
      age_unknown: boolean;
      average_weight_g: number | null;
      origin: string;
    }>(
      `SELECT l.*, s.code AS species_code
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [sourceLotId, ctx.organizationId],
    );
    const src = srcRes.rows[0];
    if (!src) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot source introuvable');

    requirePermission(ctx, 'animals.update', {
      farmId: src.farm_id,
      speciesId: src.species_id,
      buildingId: src.building_id,
      lotId: src.id,
    });

    const split = allocateSexSplit(src, input.quantity, input.sexSplit);
    const destBuildingId = input.destinationBuildingId ?? src.building_id;
    if (destBuildingId && destBuildingId !== src.building_id) {
      await validateBuildingDestination(
        tx,
        ctx.organizationId,
        destBuildingId,
        src.species_code,
        input.quantity,
        false,
        false,
        false,
      );
    }

    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2,
           male_count = male_count - $3,
           female_count = female_count - $4,
           unknown_sex_count = unknown_sex_count - $5,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [src.id, input.quantity, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    const rootId = src.root_lot_id || src.id;
    const subCode = (input.subgroupCode?.trim() || `${src.code}-SG-${Date.now().toString().slice(-3)}`).toUpperCase();

    const subRes = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         parent_lot_id, root_lot_id, code, name, tracking_mode,
         living_count, male_count, female_count, unknown_sex_count,
         birth_date, approximate_age_days, age_recorded_at, age_unknown, average_weight_g, origin, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'group', $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
       RETURNING id`,
      [
        ctx.organizationId,
        src.farm_id,
        src.species_id,
        src.production_type_id,
        input.lifecyclePhaseId ?? src.lifecycle_phase_id,
        destBuildingId,
        src.id,
        rootId,
        subCode,
        input.subgroupName.trim(),
        input.quantity,
        split.maleQty,
        split.femaleQty,
        split.unknownSexQty,
        input.approximateAgeDays !== undefined ? null : src.birth_date,
        input.approximateAgeDays ?? src.approximate_age_days,
        input.approximateAgeDays !== undefined ? new Date() : src.age_recorded_at,
        input.approximateAgeDays !== undefined ? false : src.age_unknown,
        src.average_weight_g,
        src.origin,
        input.reason || `Sous-groupe issu de ${src.code}`,
      ],
    );
    const subId = subRes.rows[0].id;

    await tx.client.query(
      `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
       VALUES ($1, $2, $3, 'lot_split_out', $4, $5::jsonb, $6),
              ($1, $2, $7, 'lot_split_in', $4, $5::jsonb, $6)`,
      [
        ctx.organizationId,
        src.farm_id,
        src.id,
        input.quantity,
        JSON.stringify({ sourceLotId: src.id, subgroupId: subId, subCode, split }),
        ctx.userId,
        subId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: src.farm_id,
      actorUserId: ctx.userId,
      eventType: 'lot.split',
      entityType: 'animal_lot',
      entityId: src.id,
      newValues: { subgroupId: subId, subCode, quantity: input.quantity, split },
      reason: input.reason || 'Division en sous-groupe',
    });

    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, src.id);

    return { subgroupId: subId, code: subCode };
  });
}

export async function createMovementRequest(
  ctx: AuthContext,
  input: {
    sourceLotId: string;
    destinationBuildingId?: string | null;
    destinationPhaseId?: string | null;
    destinationLotId?: string | null;
    movementType?: 'phase_transition' | 'transfer' | 'split';
    plannedQty: number;
    assignedToUserId?: string | null;
    overrideCompatibility?: boolean;
    overrideCapacity?: boolean;
    acknowledgeHealthRisk?: boolean;
    scheduledFor?: string;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      building_id: string | null;
      code: string;
      name: string;
      living_count: number;
      health_status: string;
      withdrawal_until: string | null;
      birth_date: string | null;
      approximate_age_days: number | null;
      age_recorded_at: string | null;
      created_at: string;
      age_unknown: boolean;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, s.code AS species_code, l.building_id, l.code, l.name,
              l.living_count, l.health_status, l.withdrawal_until, l.birth_date, l.approximate_age_days,
              l.age_recorded_at, l.created_at, l.age_unknown
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [input.sourceLotId, ctx.organizationId],
    );
    const src = lotRes.rows[0];
    if (!src) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot source introuvable');

    requirePermission(ctx, 'animals.move.request', {
      farmId: src.farm_id,
      speciesId: src.species_id,
      buildingId: src.building_id,
      lotId: src.id,
    });

    if (input.plannedQty <= 0 || input.plannedQty > src.living_count) {
      throw new ApiError(400, 'INVALID_MOVEMENT_QTY', `Quantité invalide (${input.plannedQty} sur ${src.living_count})`);
    }

    let resolvedDestBuildingId = input.destinationBuildingId ?? null;
    let resolvedDestPhaseId = input.destinationPhaseId ?? null;
    let ageGapWarningDays: number | null = null;

    if (input.destinationLotId) {
      if (input.destinationLotId === src.id) {
        throw new ApiError(400, 'SAME_DESTINATION_LOT', 'Impossible de fusionner un lot avec lui-même');
      }
      const dLotRes = await tx.client.query<{
        id: string;
        species_id: string;
        building_id: string | null;
        lifecycle_phase_id: string | null;
        status: string;
        is_isolated: boolean;
        birth_date: string | null;
        approximate_age_days: number | null;
        age_recorded_at: string | null;
        created_at: string;
        age_unknown: boolean;
      }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [input.destinationLotId, ctx.organizationId]);
      const dLot = dLotRes.rows[0];
      if (!dLot || dLot.status !== 'active' || dLot.is_isolated) {
        throw new ApiError(400, 'INVALID_DESTINATION_LOT', 'Le lot de destination doit être actif et hors isolement');
      }
      if (dLot.species_id !== src.species_id) {
        throw new ApiError(400, 'SPECIES_MISMATCH', 'Impossible de fusionner deux espèces différentes');
      }
      if (!resolvedDestBuildingId) resolvedDestBuildingId = dLot.building_id;
      if (!resolvedDestPhaseId) resolvedDestPhaseId = dLot.lifecycle_phase_id;

      const srcAge = computeDynamicAgeDays(src);
      const dstAge = computeDynamicAgeDays(dLot);
      if (srcAge !== null && dstAge !== null) {
        const gap = Math.abs(srcAge - dstAge);
        if (gap > 14) ageGapWarningDays = gap;
      }
    }

    if (!resolvedDestBuildingId) {
      throw new ApiError(400, 'MISSING_DESTINATION_BUILDING', 'Choisissez un bâtiment de destination');
    }

    const canOverride = ctx.isOwner || ctx.permissions.has('settings.manage');
    let destBld: { id: string; name: string; is_isolation: boolean };
    if (resolvedDestBuildingId === src.building_id) {
      const sameRes = await tx.client.query<{ id: string; name: string; is_isolation: boolean }>(
        `SELECT id, name, is_isolation FROM buildings WHERE id = $1 AND organization_id = $2`,
        [resolvedDestBuildingId, ctx.organizationId],
      );
      if (!sameRes.rows[0]) throw new ApiError(404, 'BUILDING_NOT_FOUND', 'Bâtiment introuvable');
      destBld = sameRes.rows[0];
    } else {
      destBld = await validateBuildingDestination(
        tx,
        ctx.organizationId,
        resolvedDestBuildingId,
        src.species_code,
        input.plannedQty,
        Boolean(input.overrideCompatibility),
        Boolean(input.overrideCapacity),
        canOverride,
      );
    }

    // Biosecurity check: require explicit acknowledgement before moving a lot with open health case(s) to a normal building
    const openCasesRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM health_cases
       WHERE organization_id = $1 AND lot_id = $2 AND status IN ('open', 'in_treatment', 'monitoring')`,
      [ctx.organizationId, src.id],
    );
    const openCasesCount = Number(openCasesRes.rows[0]?.cnt || 0);
    const hasActiveWithdrawal = Boolean(src.withdrawal_until && new Date(src.withdrawal_until) > new Date());
    const healthWarning = openCasesCount > 0 || hasActiveWithdrawal || ['observation', 'in_treatment', 'restricted'].includes(src.health_status);

    if (openCasesCount > 0 && !destBld.is_isolation && !input.acknowledgeHealthRisk) {
      throw new ApiError(
        409,
        'HEALTH_RISK_ACK_REQUIRED',
        'Alerte biosécurité : ce lot a un cas sanitaire ouvert. Confirmez explicitement le risque avant de le déplacer vers un bâtiment sain.',
      );
    }

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_movements (
         organization_id, farm_id, movement_type, status, source_lot_id, destination_building_id,
         destination_lot_id, destination_phase_id, planned_qty, override_compatibility, override_capacity,
         assigned_to_user_id, requested_by_user_id, notes, scheduled_for
       ) VALUES ($1, $2, $3, 'planned', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        ctx.organizationId,
        src.farm_id,
        input.movementType || 'transfer',
        src.id,
        destBld.id,
        input.destinationLotId ?? null,
        resolvedDestPhaseId,
        input.plannedQty,
        Boolean(input.overrideCompatibility),
        Boolean(input.overrideCapacity),
        input.assignedToUserId ?? null,
        ctx.userId,
        input.notes || '',
        input.scheduledFor ? new Date(input.scheduledFor) : new Date(),
      ],
    );
    const movementId = ins.rows[0].id;

    if (input.assignedToUserId) {
      await tx.client.query(
        `INSERT INTO scheduled_tasks (
           organization_id, farm_id, lot_id, building_id, movement_id, task_type, title,
           instructions_steps, planned_qty, unit, animal_count_snapshot, priority, status, due_at,
           assigned_to_user_id, requires_approval, requires_quantity, dedup_key
         ) VALUES (
           $1, $2, $3, $4, $5, 'movement', $6,
           $7::jsonb, $8, 'animaux', $9, 'high', 'todo', $10, $11, TRUE, TRUE, $12
         )`,
        [
          ctx.organizationId,
          src.farm_id,
          src.id,
          destBld.id,
          movementId,
          `Déplacer ${input.plannedQty} animaux — ${src.name} → ${destBld.name}`,
          JSON.stringify([
            `Compter les animaux au départ de ${src.code}.`,
            `Transférer vers ${destBld.name}.`,
            'Saisir le nombre réel sorti et arrivé.',
            'Confirmer le déplacement.',
          ]),
          input.plannedQty,
          src.living_count,
          input.scheduledFor ? new Date(input.scheduledFor) : new Date(),
          input.assignedToUserId,
          `movement-task-${movementId}`,
        ],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: src.farm_id,
      actorUserId: ctx.userId,
      eventType: 'movement.planned',
      entityType: 'animal_movement',
      entityId: movementId,
      newValues: { ...input, healthWarning, openCasesCount, ageGapWarningDays } as unknown as Record<string, unknown>,
    });

    return { id: movementId, healthWarning, openCasesCount, ageGapWarningDays };
  });
}

export async function confirmMovementInTx(
  tx: TxContext,
  ctx: AuthContext,
  movementId: string,
  input: {
    departedQty: number;
    arrivedQty: number;
    discrepancyReason?: string;
    sexSplit?: Partial<SexSplit>;
    destinationSubgroupName?: string;
    notes?: string;
  },
) {
    const mvRes = await tx.client.query<{
      id: string;
      farm_id: string;
      movement_type: string;
      status: string;
      source_lot_id: string;
      destination_building_id: string | null;
      destination_lot_id: string | null;
      destination_phase_id: string | null;
      planned_qty: number;
      override_compatibility: boolean;
      override_capacity: boolean;
    }>(`SELECT * FROM animal_movements WHERE id = $1 AND organization_id = $2`, [movementId, ctx.organizationId]);
    const mv = mvRes.rows[0];
    if (!mv) throw new ApiError(404, 'MOVEMENT_NOT_FOUND', 'Déplacement introuvable');
    if (mv.status === 'confirmed' || mv.status === 'cancelled') {
      throw new ApiError(409, 'MOVEMENT_ALREADY_FINALIZED', 'Ce déplacement est déjà finalisé');
    }

    const srcRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      production_type_id: string | null;
      lifecycle_phase_id: string | null;
      building_id: string | null;
      root_lot_id: string | null;
      code: string;
      name: string;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
      birth_date: string | null;
      approximate_age_days: number | null;
      age_recorded_at: string | null;
      age_unknown: boolean;
      average_weight_g: number | null;
      origin: string;
    }>(
      `SELECT l.*, s.code AS species_code
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [mv.source_lot_id, ctx.organizationId],
    );
    const src = srcRes.rows[0];
    if (!src) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot source introuvable');

    requirePermission(ctx, 'animals.move.confirm', {
      farmId: src.farm_id,
      speciesId: src.species_id,
      buildingId: src.building_id,
      lotId: src.id,
    });

    if (input.departedQty < 0 || input.arrivedQty < 0 || input.arrivedQty > input.departedQty) {
      throw new ApiError(
        400,
        'INVALID_RECONCILIATION',
        'La quantité arrivée ne peut pas dépasser la quantité partie',
      );
    }

    const discrepancyQty = input.departedQty - input.arrivedQty;
    if (discrepancyQty > 0 && !input.discrepancyReason?.trim()) {
      throw new ApiError(
        400,
        'DISCREPANCY_REASON_REQUIRED',
        'Un écart entre sortie et arrivée nécessite une explication (ne pas classer comme mort sans preuve)',
      );
    }

    const canOverride = ctx.isOwner || ctx.permissions.has('settings.manage');
    if (mv.destination_building_id && mv.destination_building_id !== src.building_id && input.arrivedQty > 0) {
      await validateBuildingDestination(
        tx,
        ctx.organizationId,
        mv.destination_building_id,
        src.species_code,
        input.arrivedQty,
        mv.override_compatibility,
        mv.override_capacity,
        canOverride,
      );
    }

    const departedSplit = allocateSexSplit(src, input.departedQty, input.sexSplit);

    // Deduct departed animals from source lot
    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2,
           male_count = male_count - $3,
           female_count = female_count - $4,
           unknown_sex_count = unknown_sex_count - $5,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [src.id, input.departedQty, departedSplit.maleQty, departedSplit.femaleQty, departedSplit.unknownSexQty],
    );

    const arrivedM = Math.min(departedSplit.maleQty, input.arrivedQty);
    let rem = input.arrivedQty - arrivedM;
    const arrivedF = Math.min(departedSplit.femaleQty, rem);
    rem -= arrivedF;
    const arrivedU = Math.min(departedSplit.unknownSexQty, rem);

    let destinationLotId = mv.destination_lot_id;
    const rootId = src.root_lot_id || src.id;
    const mergedIntoExisting = Boolean(destinationLotId && destinationLotId !== src.id);

    if (input.arrivedQty > 0) {
      if (destinationLotId) {
        await tx.client.query(
          `UPDATE animal_lots
           SET living_count = living_count + $2,
               male_count = male_count + $3,
               female_count = female_count + $4,
               unknown_sex_count = unknown_sex_count + $5,
               building_id = COALESCE($6, building_id),
               lifecycle_phase_id = COALESCE($7, lifecycle_phase_id),
               version = version + 1,
               updated_at = NOW()
           WHERE id = $1`,
          [
            destinationLotId,
            input.arrivedQty,
            arrivedM,
            arrivedF,
            arrivedU,
            mv.destination_building_id,
            mv.destination_phase_id,
          ],
        );

        // Close emptied source lot cleanly on merge & record merge events
        if (src.living_count - input.departedQty === 0 && destinationLotId !== src.id) {
          await tx.client.query(
            `UPDATE animal_lots SET status = 'closed', version = version + 1, updated_at = NOW() WHERE id = $1`,
            [src.id],
          );
        }
        await tx.client.query(
          `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
           VALUES ($1, $2, $3, 'lot_merged_out', $4, $5::jsonb, $6),
                  ($1, $2, $7, 'lot_merged_in', $4, $5::jsonb, $6)`,
          [
            ctx.organizationId,
            src.farm_id,
            src.id,
            input.arrivedQty,
            JSON.stringify({ movementId: mv.id, sourceLotId: src.id, destinationLotId, split: { arrivedM, arrivedF, arrivedU } }),
            ctx.userId,
            destinationLotId,
          ],
        );
      } else {
        const remainingInSource = src.living_count - input.departedQty;
        if (remainingInSource === 0 && discrepancyQty === 0 && !input.destinationSubgroupName) {
          await tx.client.query(
            `UPDATE animal_lots
             SET living_count = $2,
                 male_count = $3,
                 female_count = $4,
                 unknown_sex_count = $5,
                 building_id = COALESCE($6, building_id),
                 lifecycle_phase_id = COALESCE($7, lifecycle_phase_id),
                 version = version + 1,
                 updated_at = NOW()
             WHERE id = $1`,
            [
              src.id,
              input.arrivedQty,
              arrivedM,
              arrivedF,
              arrivedU,
              mv.destination_building_id,
              mv.destination_phase_id,
            ],
          );
          destinationLotId = src.id;
        } else {
          const destCode = `${src.code}-TR-${Date.now().toString().slice(-3)}`;
          const destName = input.destinationSubgroupName?.trim() || `${src.name} (Transfert)`;
          const insDest = await tx.client.query<{ id: string }>(
            `INSERT INTO animal_lots (
               organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
               parent_lot_id, root_lot_id, code, name, tracking_mode,
               living_count, male_count, female_count, unknown_sex_count,
               birth_date, approximate_age_days, age_recorded_at, age_unknown, average_weight_g, origin
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'group', $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
             RETURNING id`,
            [
              ctx.organizationId,
              src.farm_id,
              src.species_id,
              src.production_type_id,
              mv.destination_phase_id ?? src.lifecycle_phase_id,
              mv.destination_building_id,
              src.id,
              rootId,
              destCode,
              destName,
              input.arrivedQty,
              arrivedM,
              arrivedF,
              arrivedU,
              src.birth_date,
              src.approximate_age_days,
              src.age_recorded_at,
              src.age_unknown,
              src.average_weight_g,
              src.origin,
            ],
          );
          destinationLotId = insDest.rows[0].id;
        }
      }
    }

    await tx.client.query(
      `UPDATE animal_movements
       SET status = 'confirmed',
           destination_lot_id = $2,
           departed_qty = $3,
           arrived_qty = $4,
           discrepancy_qty = $5,
           discrepancy_reason = $6,
           confirmed_by_user_id = $7,
           confirmed_at = NOW(),
           notes = COALESCE($8, notes),
           updated_at = NOW()
       WHERE id = $1`,
      [
        mv.id,
        destinationLotId,
        input.departedQty,
        input.arrivedQty,
        discrepancyQty,
        input.discrepancyReason || '',
        ctx.userId,
        input.notes ?? null,
      ],
    );

    if (discrepancyQty > 0) {
      await tx.client.query(
        `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
         VALUES ($1, $2, $3, 'movement_discrepancy', $4, $5::jsonb, $6)`,
        [
          ctx.organizationId,
          src.farm_id,
          src.id,
          discrepancyQty,
          JSON.stringify({ movementId: mv.id, reason: input.discrepancyReason }),
          ctx.userId,
        ],
      );
    }

    await tx.client.query(
      `UPDATE scheduled_tasks SET status = 'approved', updated_at = NOW() WHERE movement_id = $1 AND organization_id = $2`,
      [mv.id, ctx.organizationId],
    );

    // Dynamically recalculate future per-animal feeding rations for affected lots
    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, src.id);
    if (destinationLotId && destinationLotId !== src.id) {
      await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, destinationLotId);
    }

    const recommendedFeedPrograms = mv.destination_phase_id
      ? await getRecommendedFeedProgramsForPhase(tx, ctx.organizationId, src.species_id, mv.destination_phase_id)
      : [];

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: src.farm_id,
      actorUserId: ctx.userId,
      eventType: mergedIntoExisting ? 'movement.merged' : 'movement.confirmed',
      entityType: 'animal_movement',
      entityId: mv.id,
      newValues: {
        departedQty: input.departedQty,
        arrivedQty: input.arrivedQty,
        discrepancyQty,
        destinationLotId,
        mergedIntoExisting,
      },
      reason: input.discrepancyReason || 'Déplacement confirmé et réconcilié',
    });

    return { confirmed: true, destinationLotId, discrepancyQty, mergedIntoExisting, recommendedFeedPrograms };
}

export async function confirmMovement(
  ctx: AuthContext,
  movementId: string,
  input: {
    departedQty: number;
    arrivedQty: number;
    discrepancyReason?: string;
    sexSplit?: Partial<SexSplit>;
    destinationSubgroupName?: string;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, (tx) => confirmMovementInTx(tx, ctx, movementId, input));
}

export async function cancelMovement(ctx: AuthContext, movementId: string, reason: string) {
  requirePermission(ctx, 'animals.move.request');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{ status: string; farm_id: string }>(
      `SELECT status, farm_id FROM animal_movements WHERE id = $1 AND organization_id = $2`,
      [movementId, ctx.organizationId],
    );
    const mv = res.rows[0];
    if (!mv) throw new ApiError(404, 'MOVEMENT_NOT_FOUND', 'Déplacement introuvable');
    if (mv.status === 'confirmed') {
      throw new ApiError(400, 'USE_CORRECTION', 'Un déplacement confirmé nécessite une correction auditée');
    }
    await tx.client.query(
      `UPDATE animal_movements SET status = 'cancelled', cancelled_reason = $2, updated_at = NOW() WHERE id = $1`,
      [movementId, reason],
    );
    await tx.client.query(
      `UPDATE scheduled_tasks SET status = 'cancelled', updated_at = NOW() WHERE movement_id = $1`,
      [movementId],
    );
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: mv.farm_id,
      actorUserId: ctx.userId,
      eventType: 'movement.cancelled',
      entityType: 'animal_movement',
      entityId: movementId,
      reason,
    });
    return { cancelled: true };
  });
}

export async function correctConfirmedMovement(ctx: AuthContext, movementId: string, reason: string) {
  requirePermission(ctx, 'animals.update');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{
      id: string;
      farm_id: string;
      status: string;
      source_lot_id: string;
      destination_lot_id: string | null;
      arrived_qty: number | null;
    }>(`SELECT * FROM animal_movements WHERE id = $1 AND organization_id = $2`, [movementId, ctx.organizationId]);
    const mv = res.rows[0];
    if (!mv) throw new ApiError(404, 'MOVEMENT_NOT_FOUND', 'Déplacement introuvable');
    if (mv.status !== 'confirmed' || !mv.destination_lot_id || !mv.arrived_qty) {
      throw new ApiError(400, 'NOT_REVERSIBLE', 'Seul un déplacement confirmé vers un autre lot peut être corrigé');
    }
    if (mv.destination_lot_id === mv.source_lot_id) {
      throw new ApiError(400, 'SAME_LOT', 'Déplacement sur place : modifiez le bâtiment via un nouveau transfert');
    }

    const destRes = await tx.client.query<{
      id: string;
      building_id: string | null;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
    }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [mv.destination_lot_id, ctx.organizationId]);
    const dest = destRes.rows[0];
    if (!dest || dest.living_count < mv.arrived_qty) {
      throw new ApiError(409, 'INSUFFICIENT_DEST_COUNT', 'Le lot de destination ne contient plus assez d’animaux pour annuler');
    }

    const split = allocateSexSplit(dest, mv.arrived_qty);
    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2, male_count = male_count - $3,
           female_count = female_count - $4, unknown_sex_count = unknown_sex_count - $5,
           version = version + 1, updated_at = NOW()
       WHERE id = $1`,
      [dest.id, mv.arrived_qty, split.maleQty, split.femaleQty, split.unknownSexQty],
    );
    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count + $2, male_count = male_count + $3,
           female_count = female_count + $4, unknown_sex_count = unknown_sex_count + $5,
           version = version + 1, updated_at = NOW()
       WHERE id = $1`,
      [mv.source_lot_id, mv.arrived_qty, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    const corrRes = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_movements (
         organization_id, farm_id, movement_type, status, source_lot_id, destination_lot_id,
         planned_qty, departed_qty, arrived_qty, corrected_movement_id,
         requested_by_user_id, confirmed_by_user_id, confirmed_at, notes
       ) VALUES ($1, $2, 'correction', 'confirmed', $3, $4, $5, $5, $5, $6, $7, $7, NOW(), $8) RETURNING id`,
      [ctx.organizationId, mv.farm_id, dest.id, mv.source_lot_id, mv.arrived_qty, mv.id, ctx.userId, reason],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: mv.farm_id,
      actorUserId: ctx.userId,
      eventType: 'movement.corrected',
      entityType: 'animal_movement',
      entityId: mv.id,
      newValues: { correctionMovementId: corrRes.rows[0].id, restoredQty: mv.arrived_qty },
      reason,
    });

    return { correctionId: corrRes.rows[0].id };
  });
}

export async function recordMortality(
  ctx: AuthContext,
  lotId: string,
  input: {
    quantity: number;
    sexSplit?: Partial<SexSplit>;
    individualAnimalId?: string | null;
    cause?: string;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
    }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [lotId, ctx.organizationId]);
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');

    requirePermission(ctx, 'animals.death.record', {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      buildingId: lot.building_id,
      lotId: lot.id,
    });

    let split: SexSplit;
    if (input.individualAnimalId) {
      if (input.quantity !== 1) {
        throw new ApiError(400, 'INDIVIDUAL_QTY_MUST_BE_1', 'Une mortalité individuelle concerne exactement 1 animal');
      }
      const aniRes = await tx.client.query<{ id: string; sex: string; status: string }>(
        `SELECT id, sex, status FROM individual_animals WHERE id = $1 AND lot_id = $2 AND organization_id = $3`,
        [input.individualAnimalId, lot.id, ctx.organizationId],
      );
      const ani = aniRes.rows[0];
      if (!ani) throw new ApiError(404, 'ANIMAL_NOT_FOUND', 'Animal individuel introuvable');
      if (ani.status === 'deceased') {
        throw new ApiError(409, 'ALREADY_DECEASED', 'Le décès de cet animal a déjà été enregistré');
      }
      split = {
        maleQty: ani.sex === 'male' ? 1 : 0,
        femaleQty: ani.sex === 'female' ? 1 : 0,
        unknownSexQty: ani.sex === 'unknown' ? 1 : 0,
      };
      await tx.client.query(
        `UPDATE individual_animals SET status = 'deceased', is_isolated = FALSE, version = version + 1, updated_at = NOW() WHERE id = $1`,
        [ani.id],
      );
    } else {
      split = allocateSexSplit(lot, input.quantity, input.sexSplit);
    }

    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2,
           male_count = male_count - $3,
           female_count = female_count - $4,
           unknown_sex_count = unknown_sex_count - $5,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [lot.id, input.quantity, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO mortality_events (
         organization_id, farm_id, lot_id, individual_animal_id, quantity,
         male_qty, female_qty, unknown_sex_qty, cause, notes, recorded_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        input.individualAnimalId ?? null,
        input.quantity,
        split.maleQty,
        split.femaleQty,
        split.unknownSexQty,
        input.cause || '',
        input.notes || '',
        ctx.userId,
      ],
    );

    await tx.client.query(
      `INSERT INTO animal_events (organization_id, farm_id, lot_id, individual_animal_id, event_type, quantity, payload, actor_user_id)
       VALUES ($1, $2, $3, $4, 'mortality', $5, $6::jsonb, $7)`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        input.individualAnimalId ?? null,
        input.quantity,
        JSON.stringify({ cause: input.cause || '', split }),
        ctx.userId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'mortality.recorded',
      entityType: 'animal_lot',
      entityId: lot.id,
      newValues: { quantity: input.quantity, cause: input.cause, split },
    });

    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, lot.id);

    return { id: ins.rows[0].id };
  });
}

export async function isolateAnimals(
  ctx: AuthContext,
  lotId: string,
  input: {
    quantity: number;
    isolationBuildingId: string;
    reason: string;
    symptoms?: string;
    severity?: 'low' | 'moderate' | 'high' | 'critical';
    sexSplit?: Partial<SexSplit>;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      production_type_id: string | null;
      lifecycle_phase_id: string | null;
      building_id: string | null;
      root_lot_id: string | null;
      code: string;
      name: string;
      living_count: number;
      male_count: number;
      female_count: number;
      unknown_sex_count: number;
      approximate_age_days: number | null;
      age_unknown: boolean;
      average_weight_g: number | null;
      origin: string;
    }>(
      `SELECT l.*, s.code AS species_code
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');

    requirePermission(ctx, 'health.record', {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      buildingId: lot.building_id,
      lotId: lot.id,
    });

    const bld = await validateBuildingDestination(
      tx,
      ctx.organizationId,
      input.isolationBuildingId,
      lot.species_code,
      input.quantity,
      false,
      false,
      false,
    );
    if (!bld.is_isolation) {
      throw new ApiError(400, 'NOT_ISOLATION_BUILDING', 'Le bâtiment choisi doit être configuré comme zone d’isolement');
    }

    const split = allocateSexSplit(lot, input.quantity, input.sexSplit);

    // Deduct from origin lot so total living animals never double-counts!
    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2,
           male_count = male_count - $3,
           female_count = female_count - $4,
           unknown_sex_count = unknown_sex_count - $5,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [lot.id, input.quantity, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    const rootId = lot.root_lot_id || lot.id;
    const isoCode = `${lot.code}-ISO-${Date.now().toString().slice(-3)}`;

    const isoLotRes = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         parent_lot_id, root_lot_id, code, name, tracking_mode,
         living_count, male_count, female_count, unknown_sex_count,
         is_isolated, health_status, approximate_age_days, age_unknown, average_weight_g, origin, notes
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'group',
         $11, $12, $13, $14, TRUE, 'isolated', $15, $16, $17, $18, $19
       ) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.species_id,
        lot.production_type_id,
        lot.lifecycle_phase_id,
        bld.id,
        lot.id,
        rootId,
        isoCode,
        `${lot.name} (Isolement)`,
        input.quantity,
        split.maleQty,
        split.femaleQty,
        split.unknownSexQty,
        lot.approximate_age_days,
        lot.age_unknown,
        lot.average_weight_g,
        lot.origin,
        input.reason,
      ],
    );
    const isoLotId = isoLotRes.rows[0].id;

    const caseRes = await tx.client.query<{ id: string }>(
      `INSERT INTO health_cases (
         organization_id, farm_id, lot_id, title, symptoms, severity, affected_count, status, reported_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'in_treatment', $8) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        isoLotId,
        `Isolement — ${lot.code}`,
        input.symptoms || input.reason,
        input.severity || 'moderate',
        input.quantity,
        ctx.userId,
      ],
    );

    const isoRec = await tx.client.query<{ id: string }>(
      `INSERT INTO isolation_records (
         organization_id, farm_id, origin_lot_id, isolation_lot_id, isolation_building_id, health_case_id, quantity, reason, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active') RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        isoLotId,
        bld.id,
        caseRes.rows[0].id,
        input.quantity,
        input.reason,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'animals.isolated',
      entityType: 'animal_lot',
      entityId: lot.id,
      newValues: { isolationLotId: isoLotId, isoCode, quantity: input.quantity, split, reason: input.reason },
    });

    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, lot.id);

    return { isolationRecordId: isoRec.rows[0].id, isolationLotId: isoLotId, healthCaseId: caseRes.rows[0].id };
  });
}

export async function recoverIsolation(
  ctx: AuthContext,
  isolationId: string,
  input: {
    recoveredQty?: number;
    destinationLotId?: string;
    recoveryNotes: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const recRes = await tx.client.query<{
      id: string;
      farm_id: string;
      origin_lot_id: string;
      isolation_lot_id: string;
      health_case_id: string | null;
      quantity: number;
      status: string;
    }>(`SELECT * FROM isolation_records WHERE id = $1 AND organization_id = $2`, [isolationId, ctx.organizationId]);
    const rec = recRes.rows[0];
    if (!rec) throw new ApiError(404, 'ISOLATION_NOT_FOUND', 'Dossier d’isolement introuvable');
    if (rec.status !== 'active') throw new ApiError(409, 'ALREADY_CLOSED', 'Isolement déjà clôturé');

    const isoLot = (
      await tx.client.query<{
        id: string;
        species_id: string;
        living_count: number;
        male_count: number;
        female_count: number;
        unknown_sex_count: number;
      }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [rec.isolation_lot_id, ctx.organizationId])
    ).rows[0];
    if (!isoLot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot d’isolement introuvable');

    requirePermission(ctx, 'health.record', {
      farmId: rec.farm_id,
      speciesId: isoLot.species_id,
      lotId: isoLot.id,
    });

    const qty = input.recoveredQty ?? isoLot.living_count;
    if (qty <= 0 || qty > isoLot.living_count) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'Quantité de réintégration invalide');
    }

    const targetLotId = input.destinationLotId || rec.origin_lot_id;
    const split = allocateSexSplit(isoLot, qty);

    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count - $2, male_count = male_count - $3,
           female_count = female_count - $4, unknown_sex_count = unknown_sex_count - $5,
           status = CASE WHEN living_count - $2 = 0 THEN 'closed' ELSE status END,
           version = version + 1, updated_at = NOW()
       WHERE id = $1`,
      [isoLot.id, qty, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    await tx.client.query(
      `UPDATE animal_lots
       SET living_count = living_count + $2, male_count = male_count + $3,
           female_count = female_count + $4, unknown_sex_count = unknown_sex_count + $5,
           version = version + 1, updated_at = NOW()
       WHERE id = $1`,
      [targetLotId, qty, split.maleQty, split.femaleQty, split.unknownSexQty],
    );

    await tx.client.query(
      `UPDATE isolation_records
       SET status = 'reintegrated', recovered_at = NOW(), recovery_checked_by_user_id = $2, recovery_notes = $3
       WHERE id = $1`,
      [rec.id, ctx.userId, input.recoveryNotes],
    );

    if (rec.health_case_id) {
      await tx.client.query(
        `UPDATE health_cases SET status = 'recovered', resolved_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [rec.health_case_id],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: rec.farm_id,
      actorUserId: ctx.userId,
      eventType: 'animals.reintegrated',
      entityType: 'isolation_record',
      entityId: rec.id,
      newValues: { targetLotId, qty, recoveryNotes: input.recoveryNotes },
    });

    await recalculateFutureFeedingTasksForLot(tx, ctx.organizationId, targetLotId);

    return { reintegrated: true, qty, targetLotId };
  });
}

export async function listMovements(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'animals.read', { farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT mv.*,
              sl.code AS source_lot_code, sl.name AS source_lot_name, sl.species_id,
              s.code AS species_code,
              db.name AS destination_building_name,
              dp.name_fr AS destination_phase_name_fr, dp.name_en AS destination_phase_name_en
       FROM animal_movements mv
       JOIN animal_lots sl ON sl.id = mv.source_lot_id
       JOIN species s ON s.id = sl.species_id
       LEFT JOIN buildings db ON db.id = mv.destination_building_id
       LEFT JOIN lifecycle_phases dp ON dp.id = mv.destination_phase_id
       WHERE mv.organization_id = $1 ${farmId ? 'AND mv.farm_id = $2' : ''}
       ORDER BY mv.created_at DESC LIMIT 100`,
      farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
    );
    return res.rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id as string, speciesId: r.species_id as string }),
    );
  });
}

export async function listLotWeights(ctx: AuthContext, lotId: string) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      living_count: number;
      average_weight_g: number | null;
      target_weight_g: number | null;
      target_sale_date: string | null;
      withdrawal_until: string | null;
      is_isolated: boolean;
      code: string;
      name: string;
    }>(
      `SELECT id, farm_id, species_id, building_id, living_count, average_weight_g,
              target_weight_g, TO_CHAR(target_sale_date, 'YYYY-MM-DD') AS target_sale_date,
              withdrawal_until, is_isolated, code, name
       FROM animal_lots WHERE id = $1 AND organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable / Lot not found');

    requirePermission(ctx, 'animals.read', {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      buildingId: lot.building_id,
      lotId: lot.id,
    });

    const wRes = await tx.client.query<{
      id: string;
      measured_at: string;
      sample_size: number;
      average_weight_g: number;
      min_weight_g: number | null;
      max_weight_g: number | null;
      notes: string;
      recorded_by_user_id: string | null;
      recorded_by_name: string | null;
      created_at: string;
    }>(
      `SELECT w.id, w.measured_at, w.sample_size, w.average_weight_g, w.min_weight_g, w.max_weight_g,
              w.notes, w.recorded_by_user_id, u.full_name AS recorded_by_name, w.created_at
       FROM lot_weight_logs w
       LEFT JOIN users u ON u.id = w.recorded_by_user_id
       WHERE w.lot_id = $1 AND w.organization_id = $2
       ORDER BY w.measured_at ASC, w.created_at ASC`,
      [lot.id, ctx.organizationId],
    );
    const weights = wRes.rows;

    const latestAverageWeightKg =
      weights.length > 0
        ? Number((Number(weights[weights.length - 1].average_weight_g) / 1000).toFixed(2))
        : lot.average_weight_g !== null
          ? Number((Number(lot.average_weight_g) / 1000).toFixed(2))
          : null;

    let adgGramsPerDay: number | null = null;
    if (weights.length >= 2) {
      const first = weights[0];
      const last = weights[weights.length - 1];
      const elapsedDays = (new Date(last.measured_at).getTime() - new Date(first.measured_at).getTime()) / 86400_000;
      if (elapsedDays >= 0.5) {
        adgGramsPerDay = Math.round((Number(last.average_weight_g) - Number(first.average_weight_g)) / elapsedDays);
      }
    }

    const feedRes =
      weights.length >= 2
        ? await tx.client.query<{ total_feed_kg: string }>(
            `SELECT COALESCE(SUM(actual_qty), 0) AS total_feed_kg
             FROM feeding_logs
             WHERE organization_id = $1 AND lot_id = $2 AND LOWER(unit) = 'kg'
               AND distributed_at >= $3 AND distributed_at <= $4`,
            [ctx.organizationId, lot.id, weights[0].measured_at, weights[weights.length - 1].measured_at],
          )
        : await tx.client.query<{ total_feed_kg: string }>(
            `SELECT COALESCE(SUM(actual_qty), 0) AS total_feed_kg
             FROM feeding_logs
             WHERE organization_id = $1 AND lot_id = $2 AND LOWER(unit) = 'kg'`,
            [ctx.organizationId, lot.id],
          );

    const totalFeedKg = Number(feedRes.rows[0]?.total_feed_kg || 0);

    let fcr: number | null = null;
    if (weights.length >= 2 && totalFeedKg > 0 && Number(lot.living_count) > 0) {
      const first = weights[0];
      const last = weights[weights.length - 1];
      const weightGainPerAnimalKg = (Number(last.average_weight_g) - Number(first.average_weight_g)) / 1000;
      const elapsedDays = (new Date(last.measured_at).getTime() - new Date(first.measured_at).getTime()) / 86400_000;
      if (elapsedDays >= 0.5 && weightGainPerAnimalKg > 0) {
        const totalGainKg = weightGainPerAnimalKg * Number(lot.living_count);
        fcr = Number((totalFeedKg / totalGainKg).toFixed(2));
      }
    }

    const targetWeightG = lot.target_weight_g != null ? Number(lot.target_weight_g) : null;
    const targetWeightKg = targetWeightG !== null ? Number((targetWeightG / 1000).toFixed(2)) : null;
    const latestAvgG =
      weights.length > 0
        ? Number(weights[weights.length - 1].average_weight_g)
        : lot.average_weight_g !== null
          ? Number(lot.average_weight_g)
          : null;

    const progressToTargetPct =
      latestAvgG !== null && targetWeightG !== null && targetWeightG > 0
        ? Math.min(100, Math.round((latestAvgG / targetWeightG) * 100))
        : null;

    let projectedDaysToTarget: number | null = null;
    if (latestAvgG !== null && targetWeightG !== null && adgGramsPerDay !== null && adgGramsPerDay > 0) {
      projectedDaysToTarget = latestAvgG >= targetWeightG ? 0 : Math.ceil((targetWeightG - latestAvgG) / adgGramsPerDay);
    }

    const openCasesRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM health_cases WHERE lot_id = $1 AND organization_id = $2 AND status IN ('open', 'in_treatment', 'monitoring')`,
      [lot.id, ctx.organizationId],
    );
    const hasOpenCases = Number(openCasesRes.rows[0]?.cnt || 0) > 0;
    const hasWithdrawal = Boolean(lot.withdrawal_until && new Date(lot.withdrawal_until) > new Date());
    const isReadyForSale = Boolean(
      latestAvgG !== null &&
      targetWeightG !== null &&
      targetWeightG > 0 &&
      latestAvgG >= targetWeightG &&
      !lot.is_isolated &&
      !hasWithdrawal &&
      !hasOpenCases,
    );

    let isSlowGrowth = false;
    if (
      latestAvgG !== null &&
      targetWeightG !== null &&
      latestAvgG < targetWeightG &&
      lot.target_sale_date &&
      adgGramsPerDay !== null
    ) {
      const daysUntilTargetDate = (new Date(`${lot.target_sale_date}T12:00:00`).getTime() - Date.now()) / 86400_000;
      if (daysUntilTargetDate > 1) {
        const requiredAdg = (targetWeightG - latestAvgG) / daysUntilTargetDate;
        if (requiredAdg > 0 && adgGramsPerDay < requiredAdg * 0.7) {
          isSlowGrowth = true;
        }
      }
    }

    return {
      weights,
      metrics: {
        latestAverageWeightKg,
        adgGramsPerDay,
        totalFeedKg: Number(totalFeedKg.toFixed(2)),
        fcr,
        measurementCount: weights.length,
        targetWeightKg,
        targetSaleDate: lot.target_sale_date || null,
        progressToTargetPct,
        projectedDaysToTarget,
        isReadyForSale,
        isSlowGrowth,
      },
    };
  });
}

export async function recordLotWeight(
  ctx: AuthContext,
  lotId: string,
  input: {
    averageWeightG: number;
    sampleSize?: number;
    minWeightG?: number | null;
    maxWeightG?: number | null;
    measuredAt?: string;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
    }>(
      `SELECT id, farm_id, species_id, building_id FROM animal_lots WHERE id = $1 AND organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable / Lot not found');

    const scope = {
      farmId: lot.farm_id,
      speciesId: lot.species_id,
      buildingId: lot.building_id,
      lotId: lot.id,
    };
    if (ctx.permissions.has('animals.update')) {
      requirePermission(ctx, 'animals.update', scope);
    } else {
      requirePermission(ctx, 'tasks.complete', scope);
    }

    const avgG = Math.round(input.averageWeightG);
    const sampleSize = Math.round(input.sampleSize ?? 1);
    if (avgG <= 0) throw new ApiError(400, 'INVALID_WEIGHT', 'Le poids moyen doit être positif');
    if (sampleSize < 1) throw new ApiError(400, 'INVALID_SAMPLE_SIZE', 'L’échantillon doit compter au moins 1 animal');
    if (
      input.minWeightG !== undefined &&
      input.minWeightG !== null &&
      input.maxWeightG !== undefined &&
      input.maxWeightG !== null &&
      input.minWeightG > input.maxWeightG
    ) {
      throw new ApiError(400, 'INVALID_WEIGHT_RANGE', 'Le poids minimal dépasse le poids maximal');
    }

    const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date();
    if (Number.isNaN(measuredAt.getTime())) {
      throw new ApiError(400, 'INVALID_DATE', 'Date de pesée invalide');
    }

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO lot_weight_logs (
         organization_id, farm_id, lot_id, measured_at, sample_size,
         average_weight_g, min_weight_g, max_weight_g, notes, recorded_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        measuredAt,
        sampleSize,
        avgG,
        input.minWeightG ? Math.round(input.minWeightG) : null,
        input.maxWeightG ? Math.round(input.maxWeightG) : null,
        input.notes || '',
        ctx.userId,
      ],
    );

    const latestRes = await tx.client.query<{ average_weight_g: number }>(
      `SELECT average_weight_g FROM lot_weight_logs
       WHERE lot_id = $1 AND organization_id = $2
       ORDER BY measured_at DESC, created_at DESC LIMIT 1`,
      [lot.id, ctx.organizationId],
    );
    const latestAvg = latestRes.rows[0]?.average_weight_g ?? avgG;

    await tx.client.query(
      `UPDATE animal_lots SET average_weight_g = $2, updated_at = NOW() WHERE id = $1`,
      [lot.id, latestAvg],
    );

    await tx.client.query(
      `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id, occurred_at)
       VALUES ($1, $2, $3, 'weight_recorded', $4, $5::jsonb, $6, $7)`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        sampleSize,
        JSON.stringify({
          averageWeightG: avgG,
          sampleSize,
          minWeightG: input.minWeightG ?? null,
          maxWeightG: input.maxWeightG ?? null,
        }),
        ctx.userId,
        measuredAt,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'lot.weight_recorded',
      entityType: 'animal_lot',
      entityId: lot.id,
      newValues: { weightLogId: ins.rows[0].id, averageWeightG: avgG, sampleSize },
    });

    return { id: ins.rows[0].id };
  });
}

/* -------------------------------------------------------------------------- */
/* Individual Female Reproduction & Gestation Tracking                        */
/* -------------------------------------------------------------------------- */

export async function recordMating(
  ctx: AuthContext,
  lotId: string,
  input: {
    individualAnimalId: string;
    matingDate?: string;
    expectedBirthDate?: string | null;
    assignedToUserId?: string | null;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      building_id: string | null;
      code: string;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, s.code AS species_code, l.building_id, l.code
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'animals.update', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    const aniRes = await tx.client.query<{ id: string; tag_number: string; name: string; sex: string }>(
      `SELECT id, tag_number, name, sex FROM individual_animals WHERE id = $1 AND lot_id = $2 AND organization_id = $3`,
      [input.individualAnimalId, lot.id, ctx.organizationId],
    );
    const ani = aniRes.rows[0];
    if (!ani) throw new ApiError(404, 'ANIMAL_NOT_FOUND', 'Animal individuel introuvable');
    if (ani.sex === 'male') {
      throw new ApiError(400, 'NOT_FEMALE', 'La gestation concerne une femelle reproductrice');
    }

    const occurredAt = input.matingDate ? new Date(input.matingDate) : new Date();
    const expectedBirth =
      input.expectedBirthDate || computeExpectedBirthDate(lot.species_code, occurredAt);

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO reproduction_events (
         organization_id, farm_id, lot_id, individual_animal_id, event_type,
         occurred_at, expected_birth_date, notes, actor_user_id
       ) VALUES ($1, $2, $3, $4, 'mating', $5, $6, $7, $8) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        ani.id,
        occurredAt,
        expectedBirth,
        input.notes || '',
        ctx.userId,
      ],
    );

    let reminderTaskId: string | null = null;
    if (expectedBirth) {
      const dueDate = new Date(new Date(expectedBirth).getTime() - 7 * 86400_000);
      const taskDue = dueDate.getTime() < Date.now() ? new Date() : dueDate;
      const tRes = await tx.client.query<{ id: string }>(
        `INSERT INTO scheduled_tasks (
           organization_id, farm_id, lot_id, building_id, task_type, title,
           instructions_steps, priority, status, due_at, assigned_to_user_id,
           requires_approval, requires_photo, requires_quantity, reminder_offsets_days, dedup_key
         ) VALUES (
           $1, $2, $3, $4, 'checkup', $5, $6::jsonb, 'high', 'todo', $7, $8,
           FALSE, FALSE, FALSE, '[0, 3]'::jsonb, $9
         )
         ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          ctx.organizationId,
          lot.farm_id,
          lot.id,
          lot.building_id,
          `Préparer mise bas (J-7) — ${ani.tag_number} (${expectedBirth})`,
          JSON.stringify([
            `Vérifier l’état de la femelle ${ani.tag_number} (${ani.name || lot.code}).`,
            'Préparer la loge de maternité propre et sèche.',
            'Surveiller les signes de mise bas imminente.',
          ]),
          taskDue,
          input.assignedToUserId ?? null,
          `gestation-j7-${ins.rows[0].id}`,
        ],
      );
      reminderTaskId = tRes.rows[0]?.id ?? null;
      if (reminderTaskId) {
        for (const offset of [0, 3]) {
          await tx.client.query(
            `INSERT INTO reminders (organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key)
             VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
             ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
            [
              ctx.organizationId,
              lot.farm_id,
              reminderTaskId,
              input.assignedToUserId ?? null,
              offset,
              new Date(taskDue.getTime() - offset * 86400_000),
              `rem-${reminderTaskId}-off-${offset}`,
            ],
          );
        }
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'reproduction.mating_recorded',
      entityType: 'individual_animal',
      entityId: ani.id,
      newValues: { eventId: ins.rows[0].id, expectedBirthDate: expectedBirth, reminderTaskId },
    });

    return { id: ins.rows[0].id, expectedBirthDate: expectedBirth, reminderTaskId };
  });
}

export async function recordBirth(
  ctx: AuthContext,
  lotId: string,
  input: {
    individualAnimalId: string;
    birthDate?: string;
    bornAlive: number;
    stillborn?: number;
    maleCount?: number;
    femaleCount?: number;
    buildingId?: string | null;
    offspringLotName?: string;
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      species_code: string;
      production_type_id: string | null;
      building_id: string | null;
      code: string;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, s.code AS species_code, l.production_type_id, l.building_id, l.code
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'animals.create', { farmId: lot.farm_id, speciesId: lot.species_id });

    const aniRes = await tx.client.query<{ id: string; tag_number: string; name: string }>(
      `SELECT id, tag_number, name FROM individual_animals WHERE id = $1 AND lot_id = $2 AND organization_id = $3`,
      [input.individualAnimalId, lot.id, ctx.organizationId],
    );
    const ani = aniRes.rows[0];
    if (!ani) throw new ApiError(404, 'ANIMAL_NOT_FOUND', 'Animal individuel introuvable');

    const bornAlive = Math.max(0, Math.round(input.bornAlive));
    const stillborn = Math.max(0, Math.round(input.stillborn ?? 0));
    const birthDateStr = (input.birthDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

    let offspringLotId: string | null = null;
    let offspringCode: string | null = null;

    if (bornAlive > 0) {
      const m = Math.max(0, Math.round(input.maleCount ?? 0));
      const f = Math.max(0, Math.round(input.femaleCount ?? 0));
      if (m + f > bornAlive) {
        throw new ApiError(400, 'SEX_SUM_EXCEEDS_TOTAL', 'La somme mâles + femelles dépasse le nombre de nés vivants');
      }
      const u = bornAlive - m - f;
      const targetBuilding = input.buildingId ?? lot.building_id;
      if (targetBuilding) {
        await validateBuildingDestination(tx, ctx.organizationId, targetBuilding, lot.species_code, bornAlive, false, false, false);
      }

      const phRes = await tx.client.query<{ id: string; min_age_days: number; target_age_days: number | null; is_restricted: boolean }>(
        `SELECT id, min_age_days, target_age_days, COALESCE(is_restricted, FALSE) AS is_restricted
         FROM lifecycle_phases WHERE organization_id = $1 AND species_id = $2 ORDER BY sort_order ASC`,
        [ctx.organizationId, lot.species_id],
      );
      const nurseryPhase = findRecommendedPhaseForAge(phRes.rows, 0)?.id ?? phRes.rows[0]?.id ?? null;

      offspringCode = `${lot.species_code.slice(0, 3).toUpperCase()}-N${Date.now().toString().slice(-4)}`;
      const offspringName = input.offspringLotName?.trim() || `Portée ${ani.tag_number} (${birthDateStr})`;

      const offRes = await tx.client.query<{ id: string }>(
        `INSERT INTO animal_lots (
           organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
           parent_lot_id, root_lot_id, code, name, tracking_mode,
           living_count, male_count, female_count, unknown_sex_count,
           birth_date, age_unknown, origin, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, 'group', $10, $11, $12, $13, $14, FALSE, $15, $16)
         RETURNING id`,
        [
          ctx.organizationId,
          lot.farm_id,
          lot.species_id,
          lot.production_type_id,
          nurseryPhase,
          targetBuilding,
          lot.id,
          offspringCode,
          offspringName,
          bornAlive,
          m,
          f,
          u,
          birthDateStr,
          `Naissance mère ${ani.tag_number}`,
          input.notes || '',
        ],
      );
      offspringLotId = offRes.rows[0].id;

      await tx.client.query(
        `INSERT INTO animal_events (organization_id, farm_id, lot_id, individual_animal_id, event_type, quantity, payload, actor_user_id)
         VALUES ($1, $2, $3, $4, 'birth', $5, $6::jsonb, $7)`,
        [
          ctx.organizationId,
          lot.farm_id,
          offspringLotId,
          ani.id,
          bornAlive,
          JSON.stringify({ motherTag: ani.tag_number, stillborn, male: m, female: f, unknown: u }),
          ctx.userId,
        ],
      );

      await syncVaccinationPlanForLot(tx, ctx.organizationId, offspringLotId);
    }

    const evRes = await tx.client.query<{ id: string }>(
      `INSERT INTO reproduction_events (
         organization_id, farm_id, lot_id, individual_animal_id, event_type,
         occurred_at, offspring_lot_id, born_alive, stillborn, notes, actor_user_id
       ) VALUES ($1, $2, $3, $4, 'birth', $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        ani.id,
        new Date(birthDateStr),
        offspringLotId,
        bornAlive,
        stillborn,
        input.notes || '',
        ctx.userId,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'reproduction.birth_recorded',
      entityType: 'individual_animal',
      entityId: ani.id,
      newValues: { eventId: evRes.rows[0].id, bornAlive, stillborn, offspringLotId, offspringCode },
    });

    return { id: evRes.rows[0].id, offspringLotId, offspringCode };
  });
}
