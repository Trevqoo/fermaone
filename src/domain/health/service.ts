import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';
import type { TxContext } from '@/db';
import { recordAudit } from '@/domain/identity/audit';
import { computeDynamicAgeDays } from '@/lib/format/age';

async function ensureHealthScheduleTaskAndReminders(
  tx: TxContext,
  params: {
    organizationId: string;
    farmId: string;
    lotId: string;
    buildingId: string | null;
    healthScheduleId: string;
    title: string;
    plannedCount: number;
    scheduledFor: Date;
    assignedToUserId?: string | null;
    requiresVetApproval: boolean;
    reminderOffsetsDays?: number[];
  },
) {
  const offsets = params.reminderOffsetsDays ?? [3, 1, 0];
  const dedupKey = `hs-task-${params.healthScheduleId}`;

  const existingTask = await tx.client.query<{ id: string; status: string }>(
    `SELECT id, status FROM scheduled_tasks WHERE organization_id = $1 AND dedup_key = $2`,
    [params.organizationId, dedupKey],
  );

  let taskId: string | null = existingTask.rows[0]?.id ?? null;

  if (!taskId) {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO scheduled_tasks (
         organization_id, farm_id, lot_id, building_id, health_schedule_id,
         task_type, title, instructions_steps, planned_qty, unit, animal_count_snapshot,
         priority, status, due_at, assigned_to_user_id, requires_approval,
         requires_photo, requires_quantity, reminder_offsets_days, dedup_key
        ) VALUES (
          $1, $2, $3, $4, $5, 'health', $6, $7::jsonb, $8::numeric, 'animaux', $9::int,
          'high', 'todo', $10, $11, $12, FALSE, FALSE, $13::jsonb, $14
        )
        ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
        RETURNING id`,
      [
        params.organizationId,
        params.farmId,
        params.lotId,
        params.buildingId,
        params.healthScheduleId,
        params.title,
        JSON.stringify([
          params.requiresVetApproval
            ? 'Vérifier la validation vétérinaire avant administration.'
            : 'Préparer les doses pour le lot indiqué.',
          'Contrôler l’espèce et le lot avant soin.',
          'Confirmer le nombre exact d’animaux traités.',
        ]),
        params.plannedCount,
        Math.round(params.plannedCount),
        params.scheduledFor,
        params.assignedToUserId ?? null,
        params.requiresVetApproval,
        JSON.stringify(offsets),
        dedupKey,
      ],
    );
    taskId = ins.rows[0]?.id ?? null;
  } else if (existingTask.rows[0].status === 'todo' || existingTask.rows[0].status === 'overdue') {
    await tx.client.query(
      `UPDATE scheduled_tasks
       SET due_at = $2,
           planned_qty = $3::numeric,
           animal_count_snapshot = $4::int,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [taskId, params.scheduledFor, params.plannedCount, Math.round(params.plannedCount)],
    );
  }

  if (taskId) {
    for (const offset of offsets) {
      const remindAt = new Date(params.scheduledFor.getTime() - offset * 86400_000);
      const remKey = `rem-${taskId}-off-${offset}`;
      await tx.client.query(
        `INSERT INTO reminders (
           organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
         ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO UPDATE
         SET remind_at = CASE WHEN reminders.status = 'pending' THEN EXCLUDED.remind_at ELSE reminders.remind_at END`,
        [
          params.organizationId,
          params.farmId,
          taskId,
          params.assignedToUserId ?? null,
          offset,
          remindAt,
          remKey,
        ],
      );
    }
  }

  return taskId;
}

export async function listHealthOverview(ctx: AuthContext, farmId?: string) {
  requirePermission(ctx, 'health.read', { farmId });

  return withAuthTenantTx(ctx, async (tx) => {
    const protocols = (
      await tx.client.query(
        `SELECT hp.*, s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en
         FROM health_protocols hp
         JOIN species s ON s.id = hp.species_id
         WHERE hp.organization_id = $1
         ORDER BY hp.created_at DESC`,
        [ctx.organizationId],
      )
    ).rows.filter((r) => hasScopeAccess(ctx, { farmId, speciesId: r.species_id as string }));

    const cases = (
      await tx.client.query(
        `SELECT hc.*, l.code AS lot_code, l.name AS lot_name, l.species_id, l.living_count AS lot_living_count,
                l.is_isolated AS lot_is_isolated,
                s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                u.full_name AS reported_by_name
         FROM health_cases hc
         JOIN animal_lots l ON l.id = hc.lot_id
         JOIN species s ON s.id = l.species_id
         LEFT JOIN users u ON u.id = hc.reported_by_user_id
         WHERE hc.organization_id = $1 ${farmId ? 'AND hc.farm_id = $2' : ''}
         ORDER BY hc.opened_at DESC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id as string, speciesId: r.species_id as string, lotId: r.lot_id as string }),
    );

    const schedules = (
      await tx.client.query(
        `SELECT hs.*, l.code AS lot_code, l.name AS lot_name, l.species_id, l.living_count AS lot_living_count,
                s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                hp.name_fr AS protocol_name_fr, hp.name_en AS protocol_name_en,
                hp.withdrawal_days, hp.interval_days, hp.is_demo_example
         FROM health_schedules hs
         JOIN animal_lots l ON l.id = hs.lot_id
         JOIN species s ON s.id = l.species_id
         LEFT JOIN health_protocols hp ON hp.id = hs.protocol_id
         WHERE hs.organization_id = $1 ${farmId ? 'AND hs.farm_id = $2' : ''}
         ORDER BY hs.scheduled_for ASC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id as string, speciesId: r.species_id as string, lotId: r.lot_id as string }),
    );

    const administrations = (
      await tx.client.query(
        `SELECT ta.*, l.code AS lot_code, l.name AS lot_name, l.species_id, u.full_name AS administered_by_name
         FROM treatment_administrations ta
         JOIN animal_lots l ON l.id = ta.lot_id
         LEFT JOIN users u ON u.id = ta.administered_by_user_id
         WHERE ta.organization_id = $1 ${farmId ? 'AND ta.farm_id = $2' : ''}
         ORDER BY ta.administered_at DESC LIMIT 50`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id as string, speciesId: r.species_id as string, lotId: r.lot_id as string }),
    );

    const isolations = (
      await tx.client.query(
        `SELECT ir.*, ol.code AS origin_lot_code, ol.name AS origin_lot_name, ol.species_id,
                s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                il.code AS isolation_lot_code, il.living_count AS current_isolated_count,
                b.name AS isolation_building_name
         FROM isolation_records ir
         JOIN animal_lots ol ON ol.id = ir.origin_lot_id
         JOIN species s ON s.id = ol.species_id
         JOIN animal_lots il ON il.id = ir.isolation_lot_id
         JOIN buildings b ON b.id = ir.isolation_building_id
         WHERE ir.organization_id = $1 ${farmId ? 'AND ir.farm_id = $2' : ''}
         ORDER BY ir.isolated_at DESC`,
        farmId ? [ctx.organizationId, farmId] : [ctx.organizationId],
      )
    ).rows.filter((r) =>
      hasScopeAccess(ctx, { farmId: r.farm_id as string, speciesId: r.species_id as string }),
    );

    const vaccinationPlanSteps = (
      await tx.client.query(
        `SELECT vps.*, s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                hp.name_fr AS protocol_name_fr, hp.name_en AS protocol_name_en
         FROM vaccination_plan_steps vps
         JOIN species s ON s.id = vps.species_id
         LEFT JOIN health_protocols hp ON hp.id = vps.protocol_id
         WHERE vps.organization_id = $1
         ORDER BY s.code ASC, vps.age_day ASC, vps.sort_order ASC`,
        [ctx.organizationId],
      )
    ).rows.filter((r) => hasScopeAccess(ctx, { farmId, speciesId: r.species_id as string }));

    return { protocols, cases, schedules, administrations, isolations, vaccinationPlanSteps };
  });
}

export async function createHealthProtocol(
  ctx: AuthContext,
  input: {
    speciesId: string;
    nameFr: string;
    nameEn?: string;
    protocolType: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
    productName?: string;
    dosageInstruction?: string;
    route?: string;
    intervalDays?: number | null;
    withdrawalDays?: number;
    requiresVetApproval?: boolean;
    notes?: string;
  },
) {
  requirePermission(ctx, 'health.plan', { speciesId: input.speciesId });
  return withAuthTenantTx(ctx, async (tx) => {
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO health_protocols (
         organization_id, species_id, name_fr, name_en, protocol_type,
         product_name, dosage_instruction, route, interval_days, withdrawal_days,
         requires_vet_approval, is_demo_example, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE, $12) RETURNING id`,
      [
        ctx.organizationId,
        input.speciesId,
        input.nameFr.trim(),
        (input.nameEn || input.nameFr).trim(),
        input.protocolType,
        input.productName || '',
        input.dosageInstruction || '',
        input.route || '',
        input.intervalDays ?? null,
        input.withdrawalDays ?? 0,
        input.requiresVetApproval ?? true,
        input.notes || '',
      ],
    );
    return { id: ins.rows[0].id };
  });
}

export async function createHealthCase(
  ctx: AuthContext,
  input: {
    lotId: string;
    individualAnimalId?: string | null;
    title: string;
    symptoms: string;
    severity?: 'low' | 'moderate' | 'high' | 'critical';
    affectedCount: number;
    diagnosisNote?: string;
    photoFileId?: string | null;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{ id: string; farm_id: string; species_id: string; living_count: number; is_isolated: boolean }>(
      `SELECT id, farm_id, species_id, living_count, is_isolated FROM animal_lots WHERE id = $1 AND organization_id = $2`,
      [input.lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'health.record', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    if (input.affectedCount > lot.living_count) {
      throw new ApiError(400, 'EXCEEDS_LOT_COUNT', 'Le nombre touché dépasse l’effectif vivant');
    }

    if (input.photoFileId) {
      const fRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM uploaded_files WHERE id = $1 AND organization_id = $2`,
        [input.photoFileId, ctx.organizationId],
      );
      if (!fRes.rows[0]) {
        throw new ApiError(404, 'FILE_NOT_FOUND', 'Photo introuvable');
      }
    }

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO health_cases (
         organization_id, farm_id, lot_id, individual_animal_id, title, symptoms,
         severity, affected_count, status, diagnosis_note, photo_file_id, reported_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open', $9, $10, $11) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        input.individualAnimalId ?? null,
        input.title.trim(),
        input.symptoms.trim(),
        input.severity || 'moderate',
        input.affectedCount,
        input.diagnosisNote || '',
        input.photoFileId ?? null,
        ctx.userId,
      ],
    );

    if (!lot.is_isolated) {
      await tx.client.query(
        `UPDATE animal_lots SET health_status = 'observation', updated_at = NOW() WHERE id = $1`,
        [lot.id],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'health_case.created',
      entityType: 'health_case',
      entityId: ins.rows[0].id,
      newValues: { lotId: lot.id, title: input.title, affectedCount: input.affectedCount },
    });

    return { id: ins.rows[0].id };
  });
}

export async function resolveHealthCase(
  ctx: AuthContext,
  caseId: string,
  input?: { resolutionNote?: string; outcome?: 'recovered' | 'closed_loss' },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const hcRes = await tx.client.query<{
      id: string;
      farm_id: string;
      lot_id: string;
      status: string;
      diagnosis_note: string;
      species_id: string;
      is_isolated: boolean;
      withdrawal_until: string | null;
    }>(
      `SELECT hc.id, hc.farm_id, hc.lot_id, hc.status, hc.diagnosis_note,
              l.species_id, l.is_isolated, l.withdrawal_until
       FROM health_cases hc
       JOIN animal_lots l ON l.id = hc.lot_id
       WHERE hc.id = $1 AND hc.organization_id = $2`,
      [caseId, ctx.organizationId],
    );
    const hc = hcRes.rows[0];
    if (!hc) throw new ApiError(404, 'CASE_NOT_FOUND', 'Cas sanitaire introuvable');
    requirePermission(ctx, 'health.record', { farmId: hc.farm_id, speciesId: hc.species_id, lotId: hc.lot_id });

    const nextStatus = input?.outcome === 'closed_loss' ? 'closed_loss' : 'recovered';
    const nextNote = input?.resolutionNote?.trim()
      ? [hc.diagnosis_note, input.resolutionNote.trim()].filter(Boolean).join(' — ')
      : hc.diagnosis_note;

    await tx.client.query(
      `UPDATE health_cases
       SET status = $2,
           diagnosis_note = $3,
           resolved_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [hc.id, nextStatus, nextNote],
    );

    // Reset lot health_status back to 'healthy' if not isolated, no other open/active cases, and no active withdrawal
    let lotResetToHealthy = false;
    if (!hc.is_isolated) {
      const otherOpen = await tx.client.query<{ cnt: string }>(
        `SELECT COUNT(*) AS cnt FROM health_cases
         WHERE organization_id = $1 AND lot_id = $2 AND id <> $3
           AND status IN ('open', 'in_treatment', 'monitoring')`,
        [ctx.organizationId, hc.lot_id, hc.id],
      );
      const hasActiveWithdrawal = Boolean(hc.withdrawal_until && new Date(hc.withdrawal_until) > new Date());
      if (Number(otherOpen.rows[0]?.cnt || 0) === 0 && !hasActiveWithdrawal) {
        await tx.client.query(
          `UPDATE animal_lots SET health_status = 'healthy', updated_at = NOW() WHERE id = $1`,
          [hc.lot_id],
        );
        lotResetToHealthy = true;
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: hc.farm_id,
      actorUserId: ctx.userId,
      eventType: 'health_case.resolved',
      entityType: 'health_case',
      entityId: hc.id,
      newValues: { status: nextStatus, lotResetToHealthy, resolutionNote: input?.resolutionNote || '' },
    });

    return { id: hc.id, status: nextStatus, lotResetToHealthy };
  });
}

export async function createHealthSchedule(
  ctx: AuthContext,
  input: {
    lotId: string;
    protocolId?: string | null;
    title: string;
    actionType: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
    plannedCount?: number;
    scheduledFor: string;
    requiresVetApproval?: boolean;
    assignedToUserId?: string | null;
    reminderOffsetsDays?: number[];
    notes?: string;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      code: string;
      living_count: number;
    }>(
      `SELECT id, farm_id, species_id, building_id, code, living_count FROM animal_lots WHERE id = $1 AND organization_id = $2`,
      [input.lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'health.plan', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    if (input.protocolId) {
      const pRes = await tx.client.query<{ species_id: string; name_fr: string }>(
        `SELECT species_id, name_fr FROM health_protocols WHERE id = $1 AND organization_id = $2`,
        [input.protocolId, ctx.organizationId],
      );
      const proto = pRes.rows[0];
      if (!proto) throw new ApiError(404, 'PROTOCOL_NOT_FOUND', 'Protocole sanitaire introuvable');
      if (proto.species_id !== lot.species_id) {
        throw new ApiError(
          400,
          'PROTOCOL_SPECIES_MISMATCH',
          'Ce protocole sanitaire / vaccin appartient à une autre espèce et ne peut pas être planifié sur ce lot',
        );
      }
    }

    const plannedCount = input.plannedCount ?? lot.living_count;
    if (plannedCount <= 0) throw new ApiError(400, 'INVALID_PLANNED_COUNT', 'Effectif prévu invalide');

    const requiresApproval = input.requiresVetApproval ?? true;
    const status = requiresApproval ? 'planned' : 'approved';
    const scheduledDate = new Date(input.scheduledFor);

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO health_schedules (
         organization_id, farm_id, lot_id, protocol_id, title, action_type, status,
         planned_count, treated_count, scheduled_for, requires_vet_approval, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        lot.id,
        input.protocolId ?? null,
        input.title.trim(),
        input.actionType,
        status,
        plannedCount,
        scheduledDate,
        requiresApproval,
        input.notes || '',
      ],
    );
    const scheduleId = ins.rows[0].id;

    // Automatically link a scheduled_task + J-3 / J-1 / J-0 reminders so workers & scheduler pick it up!
    const taskId = await ensureHealthScheduleTaskAndReminders(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      lotId: lot.id,
      buildingId: lot.building_id,
      healthScheduleId: scheduleId,
      title: `${input.title.trim()} — ${lot.code}`,
      plannedCount,
      scheduledFor: scheduledDate,
      assignedToUserId: input.assignedToUserId ?? null,
      requiresVetApproval: requiresApproval,
      reminderOffsetsDays: input.reminderOffsetsDays ?? [3, 1, 0],
    });

    return { id: scheduleId, status, taskId };
  });
}

export async function approveHealthSchedule(ctx: AuthContext, scheduleId: string) {
  requirePermission(ctx, 'health.approve');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{ id: string; farm_id: string; status: string }>(
      `SELECT id, farm_id, status FROM health_schedules WHERE id = $1 AND organization_id = $2`,
      [scheduleId, ctx.organizationId],
    );
    const sched = res.rows[0];
    if (!sched) throw new ApiError(404, 'SCHEDULE_NOT_FOUND', 'Programme sanitaire introuvable');
    if (sched.status === 'cancelled' || sched.status === 'completed') {
      throw new ApiError(409, 'INVALID_STATE', 'Action impossible sur un soin déjà clôturé');
    }

    await tx.client.query(
      `UPDATE health_schedules
       SET status = 'approved', approved_by_user_id = $2, approved_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [sched.id, ctx.userId],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: sched.farm_id,
      actorUserId: ctx.userId,
      eventType: 'health_schedule.approved',
      entityType: 'health_schedule',
      entityId: sched.id,
    });

    return { approved: true };
  });
}

export async function administerTreatment(
  ctx: AuthContext,
  input: {
    healthScheduleId?: string | null;
    healthCaseId?: string | null;
    lotId: string;
    individualAnimalId?: string | null;
    treatedCount: number;
    productId?: string | null;
    productName?: string;
    dosageNote?: string;
    withdrawalDays?: number;
    outcomeNote?: string;
    scheduleBooster?: boolean;
    deductStock?: boolean;
    stockLocationId?: string | null;
    stockQty?: number | null;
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
      living_count: number;
      is_isolated: boolean;
    }>(
      `SELECT l.id, l.farm_id, l.species_id, s.code AS species_code, l.building_id, l.code, l.living_count, l.is_isolated
       FROM animal_lots l JOIN species s ON s.id = l.species_id
       WHERE l.id = $1 AND l.organization_id = $2`,
      [input.lotId, ctx.organizationId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
    requirePermission(ctx, 'health.record', { farmId: lot.farm_id, speciesId: lot.species_id, lotId: lot.id });

    if (input.treatedCount <= 0 || input.treatedCount > lot.living_count) {
      throw new ApiError(
        400,
        'INVALID_TREATED_COUNT',
        `Nombre d'animaux traités invalide (${input.treatedCount} sur ${lot.living_count})`,
      );
    }

    let approvedByUserId: string | null = null;
    let scheduleStatusAfter: string | null = null;
    let withdrawalDays = input.withdrawalDays ?? 0;
    let boosterScheduleId: string | null = null;
    let boosterScheduledFor: string | null = null;
    let resolvedProductName = input.productName || '';

    if (input.healthScheduleId) {
      const schedRes = await tx.client.query<{
        id: string;
        status: string;
        title: string;
        action_type: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
        planned_count: number;
        treated_count: number;
        requires_vet_approval: boolean;
        approved_by_user_id: string | null;
        protocol_id: string | null;
      }>(`SELECT * FROM health_schedules WHERE id = $1 AND organization_id = $2`, [
        input.healthScheduleId,
        ctx.organizationId,
      ]);
      const sched = schedRes.rows[0];
      if (!sched) throw new ApiError(404, 'SCHEDULE_NOT_FOUND', 'Soin planifié introuvable');

      if (sched.requires_vet_approval && !sched.approved_by_user_id && !ctx.permissions.has('health.approve')) {
        throw new ApiError(
          403,
          'VET_APPROVAL_REQUIRED',
          'Ce soin nécessite d’abord l’approbation d’un vétérinaire / Veterinary approval required first',
        );
      }
      approvedByUserId = sched.approved_by_user_id || (ctx.permissions.has('health.approve') ? ctx.userId : null);

      let protocolIntervalDays: number | null = null;
      let protocolReqVet = sched.requires_vet_approval;
      if (sched.protocol_id) {
        const pRes = await tx.client.query<{
          withdrawal_days: number;
          interval_days: number | null;
          requires_vet_approval: boolean;
          product_name: string;
        }>(
          `SELECT withdrawal_days, interval_days, requires_vet_approval, product_name FROM health_protocols WHERE id = $1`,
          [sched.protocol_id],
        );
        const proto = pRes.rows[0];
        if (proto) {
          if (withdrawalDays === 0) withdrawalDays = proto.withdrawal_days ?? 0;
          protocolIntervalDays = proto.interval_days;
          protocolReqVet = proto.requires_vet_approval;
          if (!resolvedProductName && proto.product_name) resolvedProductName = proto.product_name;
        }
      }

      const newTreated = Math.min(sched.planned_count, Number(sched.treated_count) + input.treatedCount);
      scheduleStatusAfter = newTreated >= sched.planned_count ? 'completed' : 'partially_completed';

      await tx.client.query(
        `UPDATE health_schedules
         SET treated_count = $2,
             status = $3,
             approved_by_user_id = COALESCE(approved_by_user_id, $4),
             approved_at = COALESCE(approved_at, NOW()),
             updated_at = NOW()
         WHERE id = $1`,
        [sched.id, newTreated, scheduleStatusAfter, approvedByUserId],
      );

      if (scheduleStatusAfter === 'completed') {
        await tx.client.query(
          `UPDATE scheduled_tasks SET status = 'approved', updated_at = NOW()
           WHERE health_schedule_id = $1 AND organization_id = $2 AND status IN ('todo', 'in_progress', 'overdue')`,
          [sched.id, ctx.organizationId],
        );
      }

      // Automatic booster dose scheduling when protocol defines interval_days
      if (input.scheduleBooster && protocolIntervalDays && protocolIntervalDays > 0) {
        const nextDue = new Date(Date.now() + protocolIntervalDays * 86400_000);
        const boosterDedup = `booster-${sched.id}-${nextDue.toISOString().slice(0, 10)}`;
        const boosterTitle = sched.title.includes('(Rappel)') ? sched.title : `${sched.title} (Rappel)`;
        const bStatus = protocolReqVet ? 'planned' : 'approved';
        const bRes = await tx.client.query<{ id: string }>(
          `INSERT INTO health_schedules (
             organization_id, farm_id, lot_id, protocol_id, title, action_type, status,
             planned_count, treated_count, scheduled_for, requires_vet_approval, notes, dedup_key
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11, $12)
           ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
           RETURNING id`,
          [
            ctx.organizationId,
            lot.farm_id,
            lot.id,
            sched.protocol_id,
            boosterTitle,
            sched.action_type,
            bStatus,
            lot.living_count,
            nextDue,
            protocolReqVet,
            `Rappel automatique à J+${protocolIntervalDays}`,
            boosterDedup,
          ],
        );
        if (bRes.rows[0]) {
          boosterScheduleId = bRes.rows[0].id;
          boosterScheduledFor = nextDue.toISOString();
          await ensureHealthScheduleTaskAndReminders(tx, {
            organizationId: ctx.organizationId,
            farmId: lot.farm_id,
            lotId: lot.id,
            buildingId: lot.building_id,
            healthScheduleId: boosterScheduleId,
            title: `${boosterTitle} — ${lot.code}`,
            plannedCount: lot.living_count,
            scheduledFor: nextDue,
            requiresVetApproval: protocolReqVet,
            reminderOffsetsDays: [3, 1, 0],
          });
        }
      }
    }

    // Optional vaccine / veterinary stock deduction inside the same atomic transaction
    let stockDeductedQty: number | null = null;
    if (input.deductStock && input.productId && input.stockQty && input.stockQty > 0) {
      const prodRes = await tx.client.query<{
        id: string;
        name: string;
        category: string;
        unit: string;
        purchase_cost_minor: number;
        currency: string;
        target_species_codes: string[];
      }>(
        `SELECT id, name, category, unit, purchase_cost_minor, currency, target_species_codes
         FROM stock_products WHERE id = $1 AND organization_id = $2`,
        [input.productId, ctx.organizationId],
      );
      const prod = prodRes.rows[0];
      if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit de stock introuvable');
      if (!['vaccine', 'veterinary'].includes(prod.category)) {
        throw new ApiError(400, 'PRODUCT_CATEGORY_MISMATCH', 'Choisissez un produit de catégorie Vaccin ou Vétérinaire');
      }
      const targets = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
      if (targets.length > 0 && !targets.includes(lot.species_code)) {
        throw new ApiError(400, 'SPECIES_PRODUCT_MISMATCH', 'Ce produit de stock est destiné à une autre espèce');
      }
      if (!resolvedProductName) resolvedProductName = prod.name;

      // Pick specified location or highest available balance
      const balRes = input.stockLocationId
        ? await tx.client.query<{ id: string; stock_location_id: string; on_hand_qty: string; reserved_qty: string }>(
            `SELECT id, stock_location_id, on_hand_qty, reserved_qty FROM stock_balances
             WHERE organization_id = $1 AND product_id = $2 AND stock_location_id = $3
             ORDER BY (on_hand_qty - reserved_qty) DESC LIMIT 1`,
            [ctx.organizationId, prod.id, input.stockLocationId],
          )
        : await tx.client.query<{ id: string; stock_location_id: string; on_hand_qty: string; reserved_qty: string }>(
            `SELECT id, stock_location_id, on_hand_qty, reserved_qty FROM stock_balances
             WHERE organization_id = $1 AND product_id = $2
             ORDER BY (on_hand_qty - reserved_qty) DESC LIMIT 1`,
            [ctx.organizationId, prod.id],
          );

      const bal = balRes.rows[0];
      const avail = bal ? Number(bal.on_hand_qty) - Number(bal.reserved_qty) : 0;
      if (!bal || avail < input.stockQty) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK', `Stock insuffisant pour ${prod.name} (${avail} < ${input.stockQty})`);
      }

      await tx.client.query(
        `UPDATE stock_balances SET on_hand_qty = on_hand_qty - $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
        [bal.id, input.stockQty],
      );
      const totalCostMinor = Math.round(input.stockQty * Number(prod.purchase_cost_minor || 0));
      const movRes = await tx.client.query<{ id: string }>(
        `INSERT INTO stock_movements (
           organization_id, farm_id, product_id, from_location_id, lot_id, movement_type,
           quantity, unit, unit_cost_minor, total_cost_minor, currency, reason, actor_user_id
         ) VALUES ($1, $2, $3, $4, $5, 'issue', $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [
          ctx.organizationId,
          lot.farm_id,
          prod.id,
          bal.stock_location_id,
          lot.id,
          input.stockQty,
          prod.unit,
          prod.purchase_cost_minor,
          totalCostMinor,
          prod.currency || ctx.organizationCurrency,
          `Soin / vaccin sur lot ${lot.code}`,
          ctx.userId,
        ],
      );
      if (totalCostMinor > 0) {
        await tx.client.query(
          `INSERT INTO lot_cost_allocations (
             organization_id, farm_id, lot_id, category, amount_minor, currency, source_type, source_id, description
           ) VALUES ($1, $2, $3, 'veterinary', $4, $5, 'stock_movement', $6, $7)`,
          [
            ctx.organizationId,
            lot.farm_id,
            lot.id,
            totalCostMinor,
            prod.currency || ctx.organizationCurrency,
            movRes.rows[0].id,
            `${prod.name} (${input.stockQty} ${prod.unit})`,
          ],
        );
      }
      stockDeductedQty = input.stockQty;
    }

    const withdrawalUntil =
      withdrawalDays > 0 ? new Date(Date.now() + withdrawalDays * 24 * 60 * 60 * 1000) : null;

    const admRes = await tx.client.query<{ id: string }>(
      `INSERT INTO treatment_administrations (
         organization_id, farm_id, health_schedule_id, health_case_id, lot_id, individual_animal_id,
         treated_count, product_id, product_name, dosage_note, withdrawal_days, withdrawal_until,
         outcome_note, administered_by_user_id, approved_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
      [
        ctx.organizationId,
        lot.farm_id,
        input.healthScheduleId ?? null,
        input.healthCaseId ?? null,
        lot.id,
        input.individualAnimalId ?? null,
        input.treatedCount,
        input.productId ?? null,
        resolvedProductName,
        input.dosageNote || '',
        withdrawalDays,
        withdrawalUntil,
        input.outcomeNote || '',
        ctx.userId,
        approvedByUserId,
      ],
    );

    if (withdrawalUntil) {
      await tx.client.query(
        `UPDATE animal_lots
         SET withdrawal_until = GREATEST(COALESCE(withdrawal_until, $2::timestamptz), $2::timestamptz),
             health_status = CASE WHEN is_isolated THEN 'isolated' ELSE 'restricted' END,
             updated_at = NOW()
         WHERE id = $1`,
        [lot.id, withdrawalUntil],
      );
      if (input.individualAnimalId) {
        await tx.client.query(
          `UPDATE individual_animals SET withdrawal_until = GREATEST(COALESCE(withdrawal_until, $2::timestamptz), $2::timestamptz) WHERE id = $1`,
          [input.individualAnimalId, withdrawalUntil],
        );
      }
    }

    if (input.healthCaseId) {
      await tx.client.query(
        `UPDATE health_cases SET status = 'in_treatment', updated_at = NOW() WHERE id = $1 AND status = 'open'`,
        [input.healthCaseId],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'treatment.administered',
      entityType: 'treatment_administration',
      entityId: admRes.rows[0].id,
      newValues: {
        lotId: lot.id,
        treatedCount: input.treatedCount,
        scheduleStatusAfter,
        withdrawalDays,
        withdrawalUntil,
        boosterScheduleId,
        stockDeductedQty,
      },
    });

    return {
      id: admRes.rows[0].id,
      scheduleStatusAfter,
      withdrawalUntil,
      boosterScheduleId,
      boosterScheduledFor,
      stockDeductedQty,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Age-Milestone Vaccination Plan CRUD & Automatic Lot Synchronization        */
/* -------------------------------------------------------------------------- */

export async function listVaccinationPlanSteps(ctx: AuthContext, speciesId?: string) {
  requirePermission(ctx, 'health.read');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT vps.*, s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
              hp.name_fr AS protocol_name_fr, hp.name_en AS protocol_name_en
       FROM vaccination_plan_steps vps
       JOIN species s ON s.id = vps.species_id
       LEFT JOIN health_protocols hp ON hp.id = vps.protocol_id
       WHERE vps.organization_id = $1 ${speciesId ? 'AND vps.species_id = $2' : ''}
       ORDER BY s.code ASC, vps.age_day ASC, vps.sort_order ASC`,
      speciesId ? [ctx.organizationId, speciesId] : [ctx.organizationId],
    );
    return res.rows.filter((r) => hasScopeAccess(ctx, { speciesId: r.species_id as string }));
  });
}

export async function upsertVaccinationPlanStep(
  ctx: AuthContext,
  input: {
    id?: string;
    speciesId: string;
    protocolId?: string | null;
    nameFr: string;
    nameEn?: string;
    actionType?: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
    ageDay: number;
    requiresVetApproval?: boolean;
    withdrawalDays?: number;
    notes?: string;
    sortOrder?: number;
  },
) {
  requirePermission(ctx, 'health.plan', { speciesId: input.speciesId });
  if (input.ageDay < 0) throw new ApiError(400, 'INVALID_AGE_DAY', 'L’âge déclencheur doit être positif');

  return withAuthTenantTx(ctx, async (tx) => {
    let stepId: string;
    if (input.id) {
      const upd = await tx.client.query<{ id: string }>(
        `UPDATE vaccination_plan_steps
         SET species_id = $2,
             protocol_id = $3,
             name_fr = $4,
             name_en = $5,
             action_type = $6,
             age_day = $7,
             requires_vet_approval = $8,
             withdrawal_days = $9,
             notes = $10,
             sort_order = $11,
             is_demo_example = FALSE
         WHERE id = $1 AND organization_id = $12
         RETURNING id`,
        [
          input.id,
          input.speciesId,
          input.protocolId ?? null,
          input.nameFr.trim(),
          (input.nameEn || input.nameFr).trim(),
          input.actionType || 'vaccination',
          Math.round(input.ageDay),
          input.requiresVetApproval ?? true,
          Math.max(0, Math.round(input.withdrawalDays ?? 0)),
          input.notes || '',
          input.sortOrder ?? 1,
          ctx.organizationId,
        ],
      );
      if (!upd.rows[0]) throw new ApiError(404, 'STEP_NOT_FOUND', 'Jalon introuvable');
      stepId = upd.rows[0].id;
    } else {
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO vaccination_plan_steps (
           organization_id, species_id, protocol_id, name_fr, name_en, action_type,
           age_day, requires_vet_approval, withdrawal_days, notes, is_demo_example, sort_order
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, FALSE, $11) RETURNING id`,
        [
          ctx.organizationId,
          input.speciesId,
          input.protocolId ?? null,
          input.nameFr.trim(),
          (input.nameEn || input.nameFr).trim(),
          input.actionType || 'vaccination',
          Math.round(input.ageDay),
          input.requiresVetApproval ?? true,
          Math.max(0, Math.round(input.withdrawalDays ?? 0)),
          input.notes || '',
          input.sortOrder ?? 1,
        ],
      );
      stepId = ins.rows[0].id;
    }

    // Sync active lots of this species immediately so newly configured milestones appear right away
    const lotsRes = await tx.client.query<{ id: string }>(
      `SELECT id FROM animal_lots WHERE organization_id = $1 AND species_id = $2 AND status = 'active' AND is_isolated = FALSE AND living_count > 0`,
      [ctx.organizationId, input.speciesId],
    );
    let generatedCount = 0;
    for (const l of lotsRes.rows) {
      const r = await syncVaccinationPlanForLot(tx, ctx.organizationId, l.id);
      generatedCount += r.created + r.rescheduled;
    }

    return { id: stepId, syncedSchedulesCount: generatedCount };
  });
}

export async function deleteVaccinationPlanStep(ctx: AuthContext, stepId: string) {
  requirePermission(ctx, 'health.plan');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `DELETE FROM vaccination_plan_steps WHERE id = $1 AND organization_id = $2`,
      [stepId, ctx.organizationId],
    );
    if (res.rowCount === 0) throw new ApiError(404, 'STEP_NOT_FOUND', 'Jalon introuvable');
    return { deleted: true };
  });
}

/**
 * Computes age-milestone due dates for an active lot and generates (or reschedules when age changes)
 * deduped health_schedules + linked scheduled_tasks + J-3/J-1/J-0 reminders within a 60-day horizon.
 * Never mutates already completed or partially administered schedules.
 */
export async function syncVaccinationPlanForLot(
  tx: TxContext,
  organizationId: string,
  lotId: string,
  horizonDays = 60,
): Promise<{ created: number; rescheduled: number }> {
  const lotRes = await tx.client.query<{
    id: string;
    farm_id: string;
    species_id: string;
    building_id: string | null;
    root_lot_id: string | null;
    code: string;
    living_count: number;
    status: string;
    is_isolated: boolean;
    birth_date: string | null;
    approximate_age_days: number | null;
    age_recorded_at: string | null;
    created_at: string;
    age_unknown: boolean;
  }>(
    `SELECT id, farm_id, species_id, building_id, root_lot_id, code, living_count, status, is_isolated,
            birth_date, approximate_age_days, age_recorded_at, created_at, age_unknown
     FROM animal_lots WHERE id = $1 AND organization_id = $2`,
    [lotId, organizationId],
  );
  const lot = lotRes.rows[0];
  if (!lot || lot.status !== 'active' || lot.is_isolated || lot.living_count <= 0) {
    return { created: 0, rescheduled: 0 };
  }

  const currentAge = computeDynamicAgeDays(lot);
  if (currentAge === null) {
    return { created: 0, rescheduled: 0 };
  }

  const stepsRes = await tx.client.query<{
    id: string;
    protocol_id: string | null;
    name_fr: string;
    action_type: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
    age_day: number;
    requires_vet_approval: boolean;
    notes: string;
  }>(
    `SELECT id, protocol_id, name_fr, action_type, age_day, requires_vet_approval, notes
     FROM vaccination_plan_steps
     WHERE organization_id = $1 AND species_id = $2
     ORDER BY age_day ASC, sort_order ASC`,
    [organizationId, lot.species_id],
  );
  if (stepsRes.rows.length === 0) return { created: 0, rescheduled: 0 };

  const rootRef = lot.root_lot_id || lot.id;
  const nowMs = Date.now();
  // Anchor day-0 at 08:00 local-ish UTC offset using currentAge
  const birthMs = lot.birth_date
    ? new Date(lot.birth_date).getTime()
    : nowMs - currentAge * 86400_000;

  let created = 0;
  let rescheduled = 0;

  for (const step of stepsRes.rows) {
    const dueMs = birthMs + step.age_day * 86400_000;
    const daysFromNow = (dueMs - nowMs) / 86400_000;
    const dedupKey = `vplan-${step.id}-${rootRef}`;

    const existing = await tx.client.query<{
      id: string;
      status: string;
      treated_count: number;
      scheduled_for: string;
    }>(
      `SELECT id, status, treated_count, scheduled_for
       FROM health_schedules WHERE organization_id = $1 AND dedup_key = $2`,
      [organizationId, dedupKey],
    );

    const ex = existing.rows[0];
    if (ex) {
      // Only reschedule unadministered schedules if due date shifted by >= 12 hours
      if (
        (ex.status === 'planned' || ex.status === 'approved') &&
        Number(ex.treated_count) === 0 &&
        Math.abs(new Date(ex.scheduled_for).getTime() - dueMs) >= 12 * 3600_000 &&
        daysFromNow >= -1
      ) {
        const nextDate = new Date(dueMs);
        await tx.client.query(
          `UPDATE health_schedules SET scheduled_for = $2, planned_count = $3, updated_at = NOW() WHERE id = $1`,
          [ex.id, nextDate, lot.living_count],
        );
        await ensureHealthScheduleTaskAndReminders(tx, {
          organizationId,
          farmId: lot.farm_id,
          lotId: lot.id,
          buildingId: lot.building_id,
          healthScheduleId: ex.id,
          title: `${step.name_fr} — ${lot.code}`,
          plannedCount: lot.living_count,
          scheduledFor: nextDate,
          requiresVetApproval: step.requires_vet_approval,
          reminderOffsetsDays: [3, 1, 0],
        });
        rescheduled += 1;
      }
      continue;
    }

    // Create only if due today or within the upcoming horizon
    if (daysFromNow < -0.5 || daysFromNow > horizonDays) continue;

    const scheduledDate = new Date(Math.max(nowMs, dueMs));
    const status = step.requires_vet_approval ? 'planned' : 'approved';
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO health_schedules (
         organization_id, farm_id, lot_id, protocol_id, title, action_type, status,
         planned_count, treated_count, scheduled_for, requires_vet_approval, notes, dedup_key
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11, $12)
       ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
       RETURNING id`,
      [
        organizationId,
        lot.farm_id,
        lot.id,
        step.protocol_id,
        step.name_fr,
        step.action_type,
        status,
        lot.living_count,
        scheduledDate,
        step.requires_vet_approval,
        step.notes || `Planifié automatiquement à J+${step.age_day}`,
        dedupKey,
      ],
    );

    if (ins.rows[0]) {
      created += 1;
      await ensureHealthScheduleTaskAndReminders(tx, {
        organizationId,
        farmId: lot.farm_id,
        lotId: lot.id,
        buildingId: lot.building_id,
        healthScheduleId: ins.rows[0].id,
        title: `${step.name_fr} — ${lot.code}`,
        plannedCount: lot.living_count,
        scheduledFor: scheduledDate,
        requiresVetApproval: step.requires_vet_approval,
        reminderOffsetsDays: [3, 1, 0],
      });
    }
  }

  return { created, rescheduled };
}
