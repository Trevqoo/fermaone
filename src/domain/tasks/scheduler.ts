import type { TxContext } from '@/db';
import { withSystemTransaction, withTenantTransaction } from '@/db';
import { syncVaccinationPlanForLot } from '@/domain/health/service';

export interface SchedulerPassReport {
  recommendationsCreated: number;
  remindersDispatched: number;
  overdueEscalated: number;
  vaccinationSchedulesSynced?: number;
  mortalityAlertsCreated?: number;
}

export async function runSchedulerPassForOrg(tx: TxContext, organizationId: string): Promise<SchedulerPassReport> {
  let recommendationsCreated = 0;
  let remindersDispatched = 0;
  let overdueEscalated = 0;
  let vaccinationSchedulesSynced = 0;
  let mortalityAlertsCreated = 0;

  // 0. Sync age-milestone vaccination plans for active non-isolated lots
  const activeLotsForVax = await tx.client.query<{ id: string }>(
    `SELECT id FROM animal_lots
     WHERE organization_id = $1 AND status = 'active' AND is_isolated = FALSE AND living_count > 0`,
    [organizationId],
  );
  for (const l of activeLotsForVax.rows) {
    const syncRes = await syncVaccinationPlanForLot(tx, organizationId, l.id);
    vaccinationSchedulesSynced += syncRes.created + syncRes.rescheduled;
  }

  // 1. Evaluate lifecycle transition recommendations (NEVER silently moves animals!)
  const readyLots = await tx.client.query<{
    lot_id: string;
    farm_id: string;
    code: string;
    name: string;
    living_count: number;
    approximate_age_days: number;
    current_sort_order: number;
    target_age_days: number;
    species_id: string;
  }>(
    `SELECT sub.*
     FROM (
       SELECT l.id AS lot_id, l.farm_id, l.code, l.name, l.living_count,
              CASE
                WHEN l.age_unknown THEN NULL
                WHEN l.birth_date IS NOT NULL THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - l.birth_date::timestamptz)) / 86400))::int
                WHEN l.approximate_age_days IS NOT NULL THEN GREATEST(0, l.approximate_age_days + GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - COALESCE(l.age_recorded_at, l.created_at))) / 86400))::int)
                ELSE NULL
              END AS approximate_age_days,
              lp.sort_order AS current_sort_order, lp.target_age_days, l.species_id
       FROM animal_lots l
       JOIN lifecycle_phases lp ON lp.id = l.lifecycle_phase_id
       WHERE l.organization_id = $1
         AND l.status = 'active'
         AND l.is_isolated = FALSE
         AND COALESCE(lp.is_restricted, FALSE) = FALSE
         AND l.living_count > 0
         AND lp.target_age_days IS NOT NULL
     ) sub
     WHERE sub.approximate_age_days IS NOT NULL AND sub.approximate_age_days >= sub.target_age_days`,
    [organizationId],
  );

  const managers = await tx.client.query<{ user_id: string }>(
    `SELECT DISTINCT m.user_id
     FROM memberships m
     JOIN role_permissions rp ON rp.role_id = m.role_id
     WHERE m.organization_id = $1 AND m.status = 'active' AND rp.permission_key = 'tasks.approve'`,
    [organizationId],
  );

  for (const lot of readyLots.rows) {
    const nextPhase = (
      await tx.client.query<{ id: string; name_fr: string; name_en: string; default_building_id: string | null }>(
        `SELECT id, name_fr, name_en, default_building_id
         FROM lifecycle_phases
         WHERE organization_id = $1 AND species_id = $2 AND sort_order > $3
           AND COALESCE(is_restricted, FALSE) = FALSE
         ORDER BY sort_order ASC LIMIT 1`,
        [organizationId, lot.species_id, lot.current_sort_order],
      )
    ).rows[0];
    if (!nextPhase) continue;

    const existingMov = await tx.client.query<{ id: string }>(
      `SELECT id FROM animal_movements
       WHERE organization_id = $1 AND source_lot_id = $2 AND destination_phase_id = $3
         AND status IN ('recommended', 'planned', 'in_progress')`,
      [organizationId, lot.lot_id, nextPhase.id],
    );
    if (existingMov.rows.length > 0) continue;

    await tx.client.query(
      `INSERT INTO animal_movements (
         organization_id, farm_id, movement_type, status, source_lot_id,
         destination_building_id, destination_phase_id, planned_qty, notes
       ) VALUES ($1, $2, 'phase_transition', 'recommended', $3, $4, $5, $6, $7)`,
      [
        organizationId,
        lot.farm_id,
        lot.lot_id,
        nextPhase.default_building_id,
        nextPhase.id,
        lot.living_count,
        `Transition recommandée vers ${nextPhase.name_fr} (${lot.approximate_age_days} j >= ${lot.target_age_days} j)`,
      ],
    );
    recommendationsCreated += 1;

    for (const mgr of managers.rows) {
      await tx.client.query(
        `INSERT INTO notifications (
           organization_id, farm_id, recipient_user_id, category, priority,
           title_fr, title_en, message_fr, message_en, deep_link, dedup_key
         ) VALUES ($1, $2, $3, 'movement', 'normal', $4, $5, $6, $7, $8, $9)
         ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          organizationId,
          lot.farm_id,
          mgr.user_id,
          'Changement de phase recommandé',
          'Growth phase transition recommended',
          `${lot.code} (${lot.living_count} animaux) approche de la phase ${nextPhase.name_fr}. Préparez le déplacement.`,
          `${lot.code} (${lot.living_count} animals) reached ${nextPhase.name_en}. Prepare movement.`,
          `/animals/lots/${lot.lot_id}`,
          `phase-rec-${lot.lot_id}-${nextPhase.id}`,
        ],
      );
    }
  }

  // 2. Dispatch due reminders cleanly with deduplication keys & separated categories (nourriture, vaccins/santé, mouvements)
  const dueReminders = await tx.client.query<{
    id: string;
    farm_id: string;
    task_id: string;
    recipient_user_id: string | null;
    offset_days: number;
    task_title: string;
    task_type: string;
    planned_qty: string | null;
    unit: string | null;
    lot_code: string | null;
    species_name_fr: string | null;
    species_name_en: string | null;
  }>(
    `SELECT r.id, r.farm_id, r.task_id, r.recipient_user_id, r.offset_days,
            st.title AS task_title, st.task_type, st.planned_qty, st.unit,
            l.code AS lot_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en
     FROM reminders r
     JOIN scheduled_tasks st ON st.id = r.task_id
     LEFT JOIN animal_lots l ON l.id = st.lot_id
     LEFT JOIN species s ON s.id = l.species_id
     WHERE r.organization_id = $1 AND r.status = 'pending' AND r.remind_at <= NOW()
       AND st.status IN ('todo', 'in_progress', 'overdue')`,
    [organizationId],
  );

  for (const rem of dueReminders.rows) {
    const targetUser = rem.recipient_user_id || managers.rows[0]?.user_id;
    const categoryMap: Record<string, { category: string; titleFr: string; titleEn: string }> = {
      feeding: { category: 'feeding', titleFr: 'Rappel nourriture', titleEn: 'Feeding reminder' },
      health: { category: 'health', titleFr: 'Rappel vaccin / soin', titleEn: 'Vaccine / health reminder' },
      movement: { category: 'movement', titleFr: 'Rappel déplacement', titleEn: 'Movement reminder' },
    };
    const remMeta = categoryMap[rem.task_type] ?? {
      category: 'reminder',
      titleFr: 'Rappel de tâche',
      titleEn: 'Task reminder',
    };
    const prefixFr = [rem.species_name_fr, rem.lot_code].filter(Boolean).join(' • ');
    const prefixEn = [rem.species_name_en, rem.lot_code].filter(Boolean).join(' • ');
    const qtySuffix = rem.planned_qty ? ` — ${rem.planned_qty} ${rem.unit || ''}`.trimEnd() : '';

    if (targetUser) {
      await tx.client.query(
        `INSERT INTO notifications (
           organization_id, farm_id, recipient_user_id, category, priority,
           title_fr, title_en, message_fr, message_en, deep_link, dedup_key
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '/worker/tasks', $10)
         ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          organizationId,
          rem.farm_id,
          targetUser,
          remMeta.category,
          rem.offset_days === 0 ? 'high' : 'normal',
          remMeta.titleFr,
          remMeta.titleEn,
          `${prefixFr ? `[${prefixFr}] ` : ''}${rem.task_title}${qtySuffix} (J-${rem.offset_days}).`,
          `${prefixEn ? `[${prefixEn}] ` : ''}${rem.task_title}${qtySuffix} (D-${rem.offset_days}).`,
          `rem-notif-${rem.id}`,
        ],
      );
    }
    await tx.client.query(`UPDATE reminders SET status = 'sent', sent_at = NOW() WHERE id = $1`, [rem.id]);
    remindersDispatched += 1;
  }

  // 3. Mark overdue tasks and escalate to managers
  const overdueTasks = await tx.client.query<{ id: string; farm_id: string; title: string; lot_code: string | null }>(
    `UPDATE scheduled_tasks st
     SET status = 'overdue', version = version + 1, updated_at = NOW()
     FROM (
       SELECT st2.id, l.code AS lot_code
       FROM scheduled_tasks st2
       LEFT JOIN animal_lots l ON l.id = st2.lot_id
       WHERE st2.organization_id = $1
         AND st2.status IN ('todo', 'in_progress')
         AND st2.due_at < NOW() - INTERVAL '1 hour'
     ) sub
     WHERE st.id = sub.id
     RETURNING st.id, st.farm_id, st.title, sub.lot_code`,
    [organizationId],
  );

  for (const ot of overdueTasks.rows) {
    overdueEscalated += 1;
    for (const mgr of managers.rows) {
      await tx.client.query(
        `INSERT INTO notifications (
           organization_id, farm_id, recipient_user_id, category, priority,
           title_fr, title_en, message_fr, message_en, deep_link, dedup_key
         ) VALUES ($1, $2, $3, 'overdue', 'urgent', $4, $5, $6, $7, '/tasks', $8)
         ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          organizationId,
          ot.farm_id,
          mgr.user_id,
          'Tâche en retard',
          'Overdue task alert',
          `${ot.lot_code ? ot.lot_code + ' : ' : ''}${ot.title} n'a pas encore été confirmée.`,
          `${ot.lot_code ? ot.lot_code + ': ' : ''}${ot.title} is overdue and needs attention.`,
          `overdue-esc-${ot.id}-${mgr.user_id}`,
        ],
      );
    }
  }

  // 4. Mortality spike alert (7-day rolling mortality >= max(3, 5% of lot size))
  const spikeRes = await tx.client.query<{
    lot_id: string;
    farm_id: string;
    code: string;
    name: string;
    living_count: number;
    deaths_7d: string;
  }>(
    `SELECT l.id AS lot_id, l.farm_id, l.code, l.name, l.living_count,
            COALESCE(SUM(m.quantity), 0) AS deaths_7d
     FROM animal_lots l
     JOIN mortality_events m ON m.lot_id = l.id
     WHERE l.organization_id = $1
       AND m.organization_id = $1
       AND m.occurred_at >= NOW() - INTERVAL '7 days'
     GROUP BY l.id, l.farm_id, l.code, l.name, l.living_count`,
    [organizationId],
  );

  if (spikeRes.rows.length > 0) {
    const healthLeads = await tx.client.query<{ user_id: string }>(
      `SELECT DISTINCT m.user_id
       FROM memberships m
       JOIN role_permissions rp ON rp.role_id = m.role_id
       WHERE m.organization_id = $1 AND m.status = 'active'
         AND rp.permission_key IN ('health.approve', 'tasks.approve')`,
      [organizationId],
    );
    const dayKey = new Date().toISOString().slice(0, 10);
    for (const row of spikeRes.rows) {
      const deaths = Number(row.deaths_7d || 0);
      const base = Number(row.living_count || 0) + deaths;
      const threshold = Math.max(3, Math.ceil(base * 0.05));
      if (deaths >= threshold) {
        const pct = base > 0 ? Math.round((deaths / base) * 100) : 100;
        for (const lead of healthLeads.rows) {
          const ins = await tx.client.query<{ id: string }>(
            `INSERT INTO notifications (
               organization_id, farm_id, recipient_user_id, category, priority,
               title_fr, title_en, message_fr, message_en, deep_link, dedup_key
             ) VALUES ($1, $2, $3, 'health', 'urgent', $4, $5, $6, $7, $8, $9)
             ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
             RETURNING id`,
            [
              organizationId,
              row.farm_id,
              lead.user_id,
              'Alerte pic de mortalité',
              'Mortality spike alert',
              `${row.code} (${row.name}) : ${deaths} pertes sur 7 jours (${pct}%). Contrôle vétérinaire recommandé.`,
              `${row.code} (${row.name}): ${deaths} losses in 7 days (${pct}%). Veterinary review recommended.`,
              `/animals/lots/${row.lot_id}`,
              `mort-spike-${row.lot_id}-${dayKey}`,
            ],
          );
          if (ins.rows[0]) mortalityAlertsCreated += 1;
        }
      }
    }
  }

  return {
    recommendationsCreated,
    remindersDispatched,
    overdueEscalated,
    vaccinationSchedulesSynced,
    mortalityAlertsCreated,
  };
}

export async function runSchedulerForAllOrganizations(): Promise<SchedulerPassReport> {
  const orgIds = await withSystemTransaction(async (tx) => {
    const r = await tx.client.query<{ id: string }>(`SELECT id FROM organizations`);
    return r.rows.map((x) => x.id);
  });

  const totals: SchedulerPassReport = { recommendationsCreated: 0, remindersDispatched: 0, overdueEscalated: 0 };
  for (const orgId of orgIds) {
    const rep = await withTenantTransaction(orgId, null, (tx) => runSchedulerPassForOrg(tx, orgId));
    totals.recommendationsCreated += rep.recommendationsCreated;
    totals.remindersDispatched += rep.remindersDispatched;
    totals.overdueEscalated += rep.overdueEscalated;
  }
  return totals;
}
