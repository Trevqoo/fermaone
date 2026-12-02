import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess } from '@/lib/auth/session';
import { getFinancialSummary } from '@/domain/commerce/service';
import { computeDynamicAgeDays } from '@/lib/format/age';

export interface DashboardFilters {
  farmId?: string;
  speciesCode?: string;
  lotId?: string;
  buildingId?: string;
  from?: string;
  to?: string;
}

export async function getDashboardAnalytics(ctx: AuthContext, filters: DashboardFilters = {}) {
  requirePermission(ctx, 'animals.read', { farmId: filters.farmId });

  const data = await withAuthTenantTx(ctx, async (tx) => {
    const params: unknown[] = [ctx.organizationId];
    let lotWhere = `l.organization_id = $1 AND l.status = 'active'`;
    if (filters.farmId) {
      params.push(filters.farmId);
      lotWhere += ` AND l.farm_id = $${params.length}`;
    }
    if (filters.speciesCode) {
      params.push(filters.speciesCode);
      lotWhere += ` AND s.code = $${params.length}`;
    }
    if (filters.lotId) {
      params.push(filters.lotId);
      lotWhere += ` AND l.id = $${params.length}`;
    }
    if (filters.buildingId) {
      params.push(filters.buildingId);
      lotWhere += ` AND l.building_id = $${params.length}`;
    }

    const lots = (
      await tx.client.query<{
        id: string;
        code: string;
        name: string;
        farm_id: string;
        species_id: string;
        species_code: string;
        species_name_fr: string;
        species_name_en: string;
        building_id: string | null;
        building_name: string | null;
        phase_name_fr: string | null;
        phase_name_en: string | null;
        target_age_days: number | null;
        birth_date: string | null;
        approximate_age_days: number | null;
        age_recorded_at: string | null;
        created_at: string;
        age_unknown: boolean;
        average_weight_g: number | null;
        target_weight_g: number | null;
        withdrawal_until: string | null;
        living_count: number;
        male_count: number;
        female_count: number;
        unknown_sex_count: number;
        is_isolated: boolean;
      }>(
        `SELECT l.id, l.code, l.name, l.farm_id, l.species_id, s.code AS species_code,
                s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                l.building_id, b.name AS building_name,
                lp.name_fr AS phase_name_fr, lp.name_en AS phase_name_en, lp.target_age_days,
                TO_CHAR(l.birth_date, 'YYYY-MM-DD') AS birth_date,
                l.approximate_age_days, l.age_recorded_at, l.created_at, l.age_unknown,
                l.average_weight_g, l.target_weight_g, l.withdrawal_until,
                l.living_count, l.male_count, l.female_count, l.unknown_sex_count, l.is_isolated
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         LEFT JOIN buildings b ON b.id = l.building_id
         LEFT JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
         WHERE ${lotWhere}`,
        params,
      )
    ).rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id, speciesId: r.species_id, buildingId: r.building_id, lotId: r.id }),
    );

    const totalLiving = lots.reduce((s, l) => s + Number(l.living_count), 0);
    const totalMales = lots.reduce((s, l) => s + Number(l.male_count), 0);
    const totalFemales = lots.reduce((s, l) => s + Number(l.female_count), 0);
    const totalUnknownSex = lots.reduce((s, l) => s + Number(l.unknown_sex_count), 0);
    const isolatedAnimals = lots.filter((l) => l.is_isolated).reduce((s, l) => s + Number(l.living_count), 0);

    const mortRes = await tx.client.query<{ total: string }>(
      `SELECT COALESCE(SUM(quantity), 0) AS total FROM mortality_events
       WHERE organization_id = $1 ${filters.farmId ? 'AND farm_id = $2' : ''}`,
      filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
    );
    const totalMortality = Number(mortRes.rows[0].total);
    const survivalDenominator = totalLiving + totalMortality;
    const survivalRatePct =
      survivalDenominator > 0 ? Number(((totalLiving / survivalDenominator) * 100).toFixed(1)) : null;

    const tasksRes = await tx.client.query<{ status: string; cnt: string }>(
      `SELECT status, COUNT(*) AS cnt FROM scheduled_tasks
       WHERE organization_id = $1 ${filters.farmId ? 'AND farm_id = $2' : ''}
       GROUP BY status`,
      filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
    );
    const taskCounts = Object.fromEntries(tasksRes.rows.map((r) => [r.status, Number(r.cnt)]));
    const totalTasks = Object.values(taskCounts).reduce((a, b) => a + b, 0);
    const approvedOrSubmitted = (taskCounts.approved ?? 0) + (taskCounts.submitted ?? 0);
    const taskCompletionRatePct =
      totalTasks > 0 ? Number(((approvedOrSubmitted / totalTasks) * 100).toFixed(1)) : null;

    const lowStockRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM (
         SELECT p.id, p.min_threshold, COALESCE(SUM(sb.on_hand_qty - sb.reserved_qty), 0) AS avail
         FROM stock_products p
         LEFT JOIN stock_balances sb ON sb.product_id = p.id
         WHERE p.organization_id = $1 AND p.is_active = TRUE
         GROUP BY p.id
         HAVING COALESCE(SUM(sb.on_hand_qty - sb.reserved_qty), 0) <= p.min_threshold
       ) sub`,
      [ctx.organizationId],
    );

    const bySpeciesMap = new Map<string, { code: string; nameFr: string; nameEn: string; count: number }>();
    const byBuildingMap = new Map<string, number>();
    const byPhaseMap = new Map<string, number>();

    for (const l of lots) {
      const curSp = bySpeciesMap.get(l.species_code) || {
        code: l.species_code,
        nameFr: l.species_name_fr,
        nameEn: l.species_name_en,
        count: 0,
      };
      curSp.count += Number(l.living_count);
      bySpeciesMap.set(l.species_code, curSp);

      const bKey = l.building_name || (ctx.locale === 'fr' ? 'Non assigné' : 'Unassigned');
      byBuildingMap.set(bKey, (byBuildingMap.get(bKey) || 0) + Number(l.living_count));

      const pKey = (ctx.locale === 'fr' ? l.phase_name_fr : l.phase_name_en) || '-';
      byPhaseMap.set(pKey, (byPhaseMap.get(pKey) || 0) + Number(l.living_count));
    }

    const goals = (
      await tx.client.query(
        `SELECT * FROM kpi_goals WHERE organization_id = $1 ${filters.farmId ? 'AND (farm_id IS NULL OR farm_id = $2)' : ''} ORDER BY created_at DESC`,
        filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
      )
    ).rows.map((g) => {
      let actualValue: number | null = null;
      if (g.metric_key === 'survival_rate') actualValue = survivalRatePct;
      else if (g.metric_key === 'task_completion_rate') actualValue = taskCompletionRatePct;
      else if (g.metric_key === 'living_animals') actualValue = totalLiving;
      return {
        ...g,
        targetValue: Number(g.target_value),
        actualValue,
      };
    });

    const recentAlerts = (
      await tx.client.query(
        `SELECT * FROM notifications WHERE organization_id = $1 AND recipient_user_id = $2 ORDER BY created_at DESC LIMIT 6`,
        [ctx.organizationId, ctx.userId],
      )
    ).rows;

    // 1. Onboarding checklist booleans computed strictly from real DB state
    const checklistRes = await tx.client.query<{
      buildings_cnt: string;
      programs_cnt: string;
      vax_cnt: string;
      members_cnt: string;
      weights_cnt: string;
      orders_cnt: string;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM buildings WHERE organization_id = $1) AS buildings_cnt,
         (SELECT COUNT(*) FROM program_templates WHERE organization_id = $1 AND status = 'active') AS programs_cnt,
         (SELECT COUNT(*) FROM vaccination_plan_steps WHERE organization_id = $1) AS vax_cnt,
         (SELECT COUNT(*) FROM memberships WHERE organization_id = $1 AND status = 'active') AS members_cnt,
         (SELECT COUNT(*) FROM lot_weight_logs WHERE organization_id = $1) AS weights_cnt,
         (SELECT COUNT(*) FROM sales_orders WHERE organization_id = $1 AND stage <> 'cancelled') AS orders_cnt`,
      [ctx.organizationId],
    );
    const ck = checklistRes.rows[0];
    const onboardingChecklist = {
      hasBuildings: Number(ck?.buildings_cnt || 0) > 0,
      hasLots: lots.some((l) => Number(l.living_count) > 0),
      hasProgramsOrVaccines: Number(ck?.programs_cnt || 0) > 0 || Number(ck?.vax_cnt || 0) > 0,
      hasTeamMembers: Number(ck?.members_cnt || 0) > 1,
      hasWeightsOrSales: Number(ck?.weights_cnt || 0) > 0 || Number(ck?.orders_cnt || 0) > 0,
    };

    // 2. Morning Action Center — actionable items unified across Tasks, Health, Lots & Stock
    const tasksToApprove = ctx.permissions.has('tasks.approve')
      ? (
          await tx.client.query<{
            id: string;
            title: string;
            status: string;
            lot_code: string | null;
            assigned_to_name: string | null;
            updated_at: string;
          }>(
            `SELECT st.id, st.title, st.status, l.code AS lot_code, u.full_name AS assigned_to_name, st.updated_at
             FROM scheduled_tasks st
             LEFT JOIN animal_lots l ON l.id = st.lot_id
             LEFT JOIN users u ON u.id = st.assigned_to_user_id
             WHERE st.organization_id = $1
               ${filters.farmId ? 'AND st.farm_id = $2' : ''}
               AND st.status IN ('submitted', 'partially_completed')
             ORDER BY st.updated_at DESC LIMIT 5`,
            filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
          )
        ).rows
      : [];

    const healthSchedulesDue = ctx.permissions.has('health.read')
      ? (
          await tx.client.query<{
            id: string;
            title: string;
            status: string;
            action_type: string;
            lot_code: string;
            species_code: string;
            scheduled_for: string;
            requires_vet_approval: boolean;
            approved_by_user_id: string | null;
          }>(
            `SELECT hs.id, hs.title, hs.status, hs.action_type, l.code AS lot_code, s.code AS species_code,
                    hs.scheduled_for, hs.requires_vet_approval, hs.approved_by_user_id
             FROM health_schedules hs
             JOIN animal_lots l ON l.id = hs.lot_id
             JOIN species s ON s.id = l.species_id
             WHERE hs.organization_id = $1
               ${filters.farmId ? 'AND hs.farm_id = $2' : ''}
               AND hs.status IN ('planned', 'approved', 'due', 'partially_completed')
               AND hs.scheduled_for <= NOW() + INTERVAL '5 days'
             ORDER BY hs.scheduled_for ASC LIMIT 5`,
            filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
          )
        ).rows
      : [];

    const lotsAttention = lots
      .filter((l) => l.living_count > 0 && !l.is_isolated)
      .map((l) => {
        const dynAge = computeDynamicAgeDays(l);
        const readyStage = l.target_age_days !== null && dynAge !== null && dynAge >= l.target_age_days;
        const hasWd = Boolean(l.withdrawal_until && new Date(l.withdrawal_until) > new Date());
        const readySale = Boolean(
          l.average_weight_g != null &&
          l.target_weight_g != null &&
          Number(l.target_weight_g) > 0 &&
          Number(l.average_weight_g) >= Number(l.target_weight_g) &&
          !hasWd,
        );
        if (!readyStage && !readySale) return null;
        return {
          id: l.id,
          code: l.code,
          name: l.name,
          speciesCode: l.species_code,
          livingCount: Number(l.living_count),
          reason: readySale ? ('ready_sale' as const) : ('ready_stage' as const),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 5);

    const lowStockItems = ctx.permissions.has('stock.read')
      ? (
          await tx.client.query<{ id: string; name: string; unit: string; avail: string; min_threshold: string }>(
            `SELECT p.id, p.name, p.unit,
                    COALESCE(SUM(sb.on_hand_qty - sb.reserved_qty), 0) AS avail,
                    p.min_threshold
             FROM stock_products p
             LEFT JOIN stock_balances sb ON sb.product_id = p.id
             WHERE p.organization_id = $1 AND p.is_active = TRUE
             GROUP BY p.id
             HAVING COALESCE(SUM(sb.on_hand_qty - sb.reserved_qty), 0) <= p.min_threshold
             ORDER BY COALESCE(SUM(sb.on_hand_qty - sb.reserved_qty), 0) ASC LIMIT 5`,
            [ctx.organizationId],
          )
        ).rows.map((r) => ({
          id: r.id,
          name: r.name,
          unit: r.unit,
          availableQty: Number(r.avail),
          minThreshold: Number(r.min_threshold),
        }))
      : [];

    // 3. Live Farm Activity Feed (latest 8 concrete operations across lots, tasks & health)
    const activityRes = await tx.client.query<{
      id: string;
      kind: string;
      event_type: string;
      subject: string;
      actor_name: string | null;
      occurred_at: string;
      href: string;
    }>(
      `SELECT * FROM (
         SELECT ae.id::text AS id, 'livestock' AS kind, ae.event_type,
                COALESCE(l.code || ' — ' || l.name, 'Lot') AS subject,
                u.full_name AS actor_name, ae.occurred_at,
                '/animals/lots/' || ae.lot_id::text AS href
         FROM animal_events ae
         LEFT JOIN animal_lots l ON l.id = ae.lot_id
         LEFT JOIN users u ON u.id = ae.actor_user_id
         WHERE ae.organization_id = $1 ${filters.farmId ? 'AND ae.farm_id = $2' : ''}
         UNION ALL
         SELECT ts.id::text AS id, 'task' AS kind, 'task_' || ts.outcome AS event_type,
                st.title AS subject,
                u.full_name AS actor_name, ts.submitted_at AS occurred_at,
                '/tasks' AS href
         FROM task_submissions ts
         JOIN scheduled_tasks st ON st.id = ts.task_id
         LEFT JOIN users u ON u.id = ts.submitted_by_user_id
         WHERE ts.organization_id = $1 ${filters.farmId ? 'AND st.farm_id = $2' : ''}
         UNION ALL
         SELECT hc.id::text AS id, 'health' AS kind, 'health_case_' || hc.status AS event_type,
                hc.title || ' (' || l.code || ')' AS subject,
                u.full_name AS actor_name, hc.opened_at AS occurred_at,
                '/health' AS href
         FROM health_cases hc
         JOIN animal_lots l ON l.id = hc.lot_id
         LEFT JOIN users u ON u.id = hc.reported_by_user_id
         WHERE hc.organization_id = $1 ${filters.farmId ? 'AND hc.farm_id = $2' : ''}
       ) feed
       ORDER BY occurred_at DESC
       LIMIT 8`,
      filters.farmId ? [ctx.organizationId, filters.farmId] : [ctx.organizationId],
    );

    return {
      kpis: {
        totalLiving,
        totalMales,
        totalFemales,
        totalUnknownSex,
        isolatedAnimals,
        activeLotsCount: lots.filter((l) => l.living_count > 0).length,
        totalMortality,
        survivalRatePct,
        survivalFormula: 'living / (living + mortality)',
        taskCompletionRatePct,
        taskCompletionFormula: '(approved + submitted) / total_tasks',
        overdueTasksCount: taskCounts.overdue ?? 0,
        pendingApprovalCount: (taskCounts.submitted ?? 0) + (taskCounts.partially_completed ?? 0),
        lowStockCount: Number(lowStockRes.rows[0]?.cnt || 0),
      },
      charts: {
        populationBySpecies: Array.from(bySpeciesMap.values()),
        populationByBuilding: Array.from(byBuildingMap.entries()).map(([name, count]) => ({ name, count })),
        populationByPhase: Array.from(byPhaseMap.entries()).map(([name, count]) => ({ name, count })),
        taskStatusBreakdown: Object.entries(taskCounts).map(([status, count]) => ({ status, count })),
      },
      goals,
      recentAlerts,
      onboardingChecklist,
      morningActions: {
        tasksToApprove,
        healthSchedulesDue,
        lotsAttention,
        lowStockItems,
      },
      recentActivity: activityRes.rows,
    };
  });

  const financial = ctx.permissions.has('finance.read') ? await getFinancialSummary(ctx, filters.farmId) : null;
  return { ...data, financial };
}

export async function createGoal(
  ctx: AuthContext,
  input: {
    farmId?: string | null;
    speciesId?: string | null;
    metricKey: string;
    title: string;
    targetValue: number;
    unit: string;
    periodStart: string;
    periodEnd: string;
  },
) {
  requirePermission(ctx, 'settings.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO kpi_goals (
         organization_id, farm_id, species_id, metric_key, title, target_value, unit, period_start, period_end, created_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId ?? null,
        input.speciesId ?? null,
        input.metricKey,
        input.title.trim(),
        input.targetValue,
        input.unit,
        input.periodStart,
        input.periodEnd,
        ctx.userId,
      ],
    );
    return { id: ins.rows[0].id };
  });
}

export async function updateGoal(
  ctx: AuthContext,
  goalId: string,
  input: {
    metricKey?: string;
    title?: string;
    targetValue?: number;
    unit?: string;
  },
) {
  requirePermission(ctx, 'settings.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const curRes = await tx.client.query<{ id: string; metric_key: string; title: string; target_value: string; unit: string }>(
      `SELECT id, metric_key, title, target_value, unit FROM kpi_goals WHERE id = $1 AND organization_id = $2`,
      [goalId, ctx.organizationId],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new Error('GOAL_NOT_FOUND');

    await tx.client.query(
      `UPDATE kpi_goals SET metric_key = $2, title = $3, target_value = $4, unit = $5 WHERE id = $1 AND organization_id = $6`,
      [
        goalId,
        input.metricKey ?? cur.metric_key,
        input.title !== undefined ? input.title.trim() : cur.title,
        input.targetValue ?? Number(cur.target_value),
        input.unit ?? cur.unit,
        ctx.organizationId,
      ],
    );
    return { id: goalId, updated: true };
  });
}

export async function deleteGoal(ctx: AuthContext, goalId: string) {
  requirePermission(ctx, 'settings.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    await tx.client.query(`DELETE FROM kpi_goals WHERE id = $1 AND organization_id = $2`, [goalId, ctx.organizationId]);
    return { id: goalId, deleted: true };
  });
}
