import { withAuthTenantTx, type AuthContext, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';
import type { TxContext } from '@/db';
import { recordAudit } from '@/domain/identity/audit';
import { recordFeedingLog } from '@/domain/feeding/service';
import { confirmMovementInTx } from '@/domain/livestock/service';

async function syncHealthScheduleFromApprovedTask(
  tx: TxContext,
  ctx: AuthContext,
  healthScheduleId: string,
  reportedQty: number | null,
  notes?: string,
) {
  const sRes = await tx.client.query<{
    id: string;
    farm_id: string;
    lot_id: string;
    protocol_id: string | null;
    status: string;
    planned_count: number;
    treated_count: number;
    requires_vet_approval: boolean;
    approved_by_user_id: string | null;
  }>(
    `SELECT id, farm_id, lot_id, protocol_id, status, planned_count, treated_count,
            requires_vet_approval, approved_by_user_id
     FROM health_schedules
     WHERE id = $1 AND organization_id = $2`,
    [healthScheduleId, ctx.organizationId],
  );
  const sched = sRes.rows[0];
  if (!sched || sched.status === 'completed' || sched.status === 'cancelled') return;

  // Respect veterinary approval requirement if schedule wasn't approved yet and actor lacks health.approve
  if (sched.requires_vet_approval && !sched.approved_by_user_id && !ctx.permissions.has('health.approve')) {
    return;
  }

  const remaining = Math.max(0, Number(sched.planned_count) - Number(sched.treated_count));
  const delta = reportedQty && reportedQty > 0 ? Math.min(remaining || Number(sched.planned_count), Math.round(reportedQty)) : remaining;
  if (delta <= 0) return;

  let withdrawalDays = 0;
  let productName = '';
  if (sched.protocol_id) {
    const pRes = await tx.client.query<{ withdrawal_days: number; product_name: string }>(
      `SELECT withdrawal_days, product_name FROM health_protocols WHERE id = $1`,
      [sched.protocol_id],
    );
    if (pRes.rows[0]) {
      withdrawalDays = Number(pRes.rows[0].withdrawal_days || 0);
      productName = pRes.rows[0].product_name || '';
    }
  }

  const newTreated = Math.min(Number(sched.planned_count), Number(sched.treated_count) + delta);
  const nextStatus = newTreated >= Number(sched.planned_count) ? 'completed' : 'partially_completed';
  const approvedBy = sched.approved_by_user_id || (ctx.permissions.has('health.approve') ? ctx.userId : null);

  await tx.client.query(
    `UPDATE health_schedules
     SET treated_count = $2,
         status = $3,
         approved_by_user_id = COALESCE(approved_by_user_id, $4),
         approved_at = COALESCE(approved_at, NOW()),
         updated_at = NOW()
     WHERE id = $1`,
    [sched.id, newTreated, nextStatus, approvedBy],
  );

  const withdrawalUntil = withdrawalDays > 0 ? new Date(Date.now() + withdrawalDays * 86400_000) : null;
  await tx.client.query(
    `INSERT INTO treatment_administrations (
       organization_id, farm_id, health_schedule_id, lot_id, treated_count,
       product_name, withdrawal_days, withdrawal_until, outcome_note,
       administered_by_user_id, approved_by_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      ctx.organizationId,
      sched.farm_id,
      sched.id,
      sched.lot_id,
      delta,
      productName,
      withdrawalDays,
      withdrawalUntil,
      notes || 'Validé depuis la tâche liée',
      ctx.userId,
      approvedBy,
    ],
  );

  if (withdrawalUntil) {
    await tx.client.query(
      `UPDATE animal_lots
       SET withdrawal_until = GREATEST(COALESCE(withdrawal_until, $2), $2),
           health_status = CASE WHEN is_isolated THEN health_status ELSE 'restricted' END,
           updated_at = NOW()
       WHERE id = $1`,
      [sched.lot_id, withdrawalUntil],
    );
  }
}

export async function listTasks(
  ctx: AuthContext,
  filters?: { farmId?: string; status?: string; assignedToMe?: boolean },
) {
  requirePermission(ctx, 'tasks.complete', { farmId: filters?.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    const params: unknown[] = [ctx.organizationId];
    let sql = `
      SELECT st.*,
             l.code AS lot_code, l.name AS lot_name, l.species_id, s.code AS species_code,
             s.name_fr AS species_name_fr, s.name_en AS species_name_en, s.icon_key,
             b.name AS building_name,
             u.full_name AS assigned_to_name,
             sp.name AS product_name, sp.category AS product_category,
             (
               SELECT json_build_object(
                 'id', ts.id, 'outcome', ts.outcome, 'actual_qty', ts.actual_qty,
                 'notes', ts.notes, 'approval_status', ts.approval_status,
                 'submitted_at', ts.submitted_at, 'rejection_reason', ts.rejection_reason,
                 'evidence_file_ids', ts.evidence_file_ids
               )
               FROM task_submissions ts
               WHERE ts.task_id = st.id
               ORDER BY ts.submitted_at DESC LIMIT 1
             ) AS latest_submission
      FROM scheduled_tasks st
      LEFT JOIN animal_lots l ON l.id = st.lot_id
      LEFT JOIN species s ON s.id = l.species_id
      LEFT JOIN buildings b ON b.id = st.building_id
      LEFT JOIN users u ON u.id = st.assigned_to_user_id
      LEFT JOIN stock_products sp ON sp.id = st.product_id
      WHERE st.organization_id = $1
    `;
    if (filters?.farmId) {
      params.push(filters.farmId);
      sql += ` AND st.farm_id = $${params.length}`;
    }
    if (filters?.status) {
      params.push(filters.status);
      sql += ` AND st.status = $${params.length}`;
    }
    sql += ` ORDER BY CASE WHEN st.priority = 'urgent' THEN 0 WHEN st.priority = 'high' THEN 1 ELSE 2 END, st.due_at ASC LIMIT 200`;

    const res = await tx.client.query(sql, params);
    return res.rows.filter((r) => {
      if (filters?.assignedToMe && r.assigned_to_user_id && r.assigned_to_user_id !== ctx.userId) {
        return false;
      }
      if (ctx.roleCode === 'employee' && r.assigned_to_user_id && r.assigned_to_user_id !== ctx.userId) {
        return false;
      }
      return hasScopeAccess(ctx, {
        farmId: r.farm_id as string,
        speciesId: (r.species_id as string | null) ?? undefined,
        buildingId: (r.building_id as string | null) ?? undefined,
        lotId: (r.lot_id as string | null) ?? undefined,
      });
    });
  });
}

async function notifyTaskAssignee(
  tx: TxContext,
  ctx: AuthContext,
  params: {
    taskId: string;
    farmId: string;
    assigneeUserId: string;
    taskType: string;
    title: string;
    lotCode?: string | null;
    plannedQty?: number | null;
    unit?: string;
    priority?: string;
    isReassign?: boolean;
  },
) {
  if (!params.assigneeUserId || params.assigneeUserId === ctx.userId) return;
  const roleRes = await tx.client.query<{ role_code: string }>(
    `SELECT r.code AS role_code
     FROM memberships m
     JOIN roles r ON r.id = m.role_id
     WHERE m.organization_id = $1 AND m.user_id = $2 AND m.status = 'active'
     LIMIT 1`,
    [ctx.organizationId, params.assigneeUserId],
  );
  const roleCode = roleRes.rows[0]?.role_code || 'employee';
  const deepLink = roleCode === 'employee' ? '/worker/tasks' : '/tasks';
  const notifCat =
    params.taskType === 'feeding' || params.taskType === 'health' || params.taskType === 'movement'
      ? params.taskType
      : 'task';
  const suffix = [
    params.lotCode ? `(${params.lotCode})` : null,
    params.plannedQty != null ? `${params.plannedQty} ${params.unit || ''}`.trim() : null,
  ]
    .filter(Boolean)
    .join(' • ');
  const titleFr = params.isReassign ? 'Tâche assignée à votre nom' : 'Nouvelle tâche assignée';
  const titleEn = params.isReassign ? 'Task assigned to you' : 'New task assigned';
  const msgFr = `${params.title}${suffix ? ` — ${suffix}` : ''} (envoyée par ${ctx.fullName}).`;
  const msgEn = `${params.title}${suffix ? ` — ${suffix}` : ''} (assigned by ${ctx.fullName}).`;

  await tx.client.query(
    `INSERT INTO notifications (
       organization_id, farm_id, recipient_user_id, category, priority,
       title_fr, title_en, message_fr, message_en, deep_link, dedup_key
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
    [
      ctx.organizationId,
      params.farmId,
      params.assigneeUserId,
      notifCat,
      params.priority === 'urgent' ? 'urgent' : 'normal',
      titleFr,
      titleEn,
      msgFr,
      msgEn,
      deepLink,
      `task-assign-${params.taskId}-${params.assigneeUserId}-${Date.now()}`,
    ],
  );
}

export async function createManualTask(
  ctx: AuthContext,
  input: {
    farmId: string;
    lotId?: string | null;
    buildingId?: string | null;
    productId?: string | null;
    taskType: 'feeding' | 'health' | 'movement' | 'checkup' | 'stock' | 'maintenance' | 'custom';
    title: string;
    instructionsSteps?: string[];
    plannedQty?: number | null;
    unit?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    dueAt: string;
    assignedToUserId?: string | null;
    assignedToUserIds?: string[];
    requiresApproval?: boolean;
    requiresPhoto?: boolean;
    requiresQuantity?: boolean;
    reminderOffsetsDays?: number[];
  },
) {
  requirePermission(ctx, 'tasks.assign', { farmId: input.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    let animalCountSnapshot: number | null = null;
    let lotSpeciesCode: string | null = null;
    let lotSpeciesNameFr: string | null = null;
    let lotCode: string | null = null;
    let resolvedBuildingId: string | null = input.buildingId ?? null;

    if (input.lotId) {
      const lr = await tx.client.query<{
        code: string;
        living_count: number;
        building_id: string | null;
        species_code: string;
        species_name_fr: string;
      }>(
        `SELECT l.code, l.living_count, l.building_id, s.code AS species_code, s.name_fr AS species_name_fr
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         WHERE l.id = $1 AND l.organization_id = $2`,
        [input.lotId, ctx.organizationId],
      );
      if (!lr.rows[0]) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
      lotCode = lr.rows[0].code;
      animalCountSnapshot = lr.rows[0].living_count;
      lotSpeciesCode = lr.rows[0].species_code;
      lotSpeciesNameFr = lr.rows[0].species_name_fr;
      if (!resolvedBuildingId && lr.rows[0].building_id) {
        resolvedBuildingId = lr.rows[0].building_id;
      }
    }

    if (input.productId) {
      const pRes = await tx.client.query<{
        name: string;
        category: string;
        target_species_codes: string[];
      }>(`SELECT name, category, target_species_codes FROM stock_products WHERE id = $1 AND organization_id = $2`, [
        input.productId,
        ctx.organizationId,
      ]);
      const prod = pRes.rows[0];
      if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');
      if (input.taskType === 'feeding' && prod.category !== 'feed') {
        throw new ApiError(
          400,
          'PRODUCT_CATEGORY_MISMATCH',
          'Une tâche d’alimentation doit utiliser un produit de catégorie Aliment',
        );
      }
      if (input.taskType === 'health' && !['vaccine', 'veterinary'].includes(prod.category)) {
        throw new ApiError(
          400,
          'PRODUCT_CATEGORY_MISMATCH',
          'Une tâche de santé / vaccination doit utiliser un vaccin ou produit vétérinaire',
        );
      }
      const targetCodes = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
      if (lotSpeciesCode && targetCodes.length > 0 && !targetCodes.includes(lotSpeciesCode)) {
        throw new ApiError(
          400,
          'SPECIES_PRODUCT_MISMATCH',
          `Ce produit (${prod.name}) correspond à une autre espèce que ${lotSpeciesNameFr || lotSpeciesCode}`,
        );
      }
    }

    const explicitIds = Array.isArray(input.assignedToUserIds)
      ? Array.from(new Set(input.assignedToUserIds.filter(Boolean)))
      : [];
    const targetAssignees: Array<string | null> =
      explicitIds.length > 0 ? explicitIds : [input.assignedToUserId ?? null];

    for (const uid of targetAssignees) {
      if (!uid) continue;
      const mRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM memberships WHERE organization_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`,
        [ctx.organizationId, uid],
      );
      if (!mRes.rows[0]) {
        throw new ApiError(400, 'ASSIGNEE_NOT_FOUND', 'Employé introuvable ou inactif dans cette organisation');
      }
    }

    const createdIds: string[] = [];
    const offsets = input.reminderOffsetsDays ?? [0, 1];
    const dueDate = new Date(input.dueAt);

    for (const assigneeId of targetAssignees) {
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO scheduled_tasks (
           organization_id, farm_id, lot_id, building_id, product_id, task_type, title,
           instructions_steps, planned_qty, unit, animal_count_snapshot, priority, status,
           due_at, assigned_to_user_id, requires_approval, requires_photo, requires_quantity, reminder_offsets_days
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, 'todo', $13, $14, $15, $16, $17, $18::jsonb)
         RETURNING id`,
        [
          ctx.organizationId,
          input.farmId,
          input.lotId ?? null,
          resolvedBuildingId,
          input.productId ?? null,
          input.taskType,
          input.title.trim(),
          JSON.stringify(input.instructionsSteps || []),
          input.plannedQty ?? null,
          input.unit || '',
          animalCountSnapshot,
          input.priority || 'normal',
          dueDate,
          assigneeId,
          input.requiresApproval ?? true,
          input.requiresPhoto ?? false,
          input.requiresQuantity ?? false,
          JSON.stringify(offsets),
        ],
      );
      const taskId = ins.rows[0].id;
      createdIds.push(taskId);

      for (const offset of offsets) {
        await tx.client.query(
          `INSERT INTO reminders (organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
           ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
          [
            ctx.organizationId,
            input.farmId,
            taskId,
            assigneeId,
            offset,
            new Date(dueDate.getTime() - offset * 86400_000),
            `rem-${taskId}-off-${offset}`,
          ],
        );
      }

      if (assigneeId) {
        await notifyTaskAssignee(tx, ctx, {
          taskId,
          farmId: input.farmId,
          assigneeUserId: assigneeId,
          taskType: input.taskType,
          title: input.title.trim(),
          lotCode,
          plannedQty: input.plannedQty ?? null,
          unit: input.unit || '',
          priority: input.priority || 'normal',
          isReassign: false,
        });
      }

      await recordAudit(tx, {
        organizationId: ctx.organizationId,
        farmId: input.farmId,
        actorUserId: ctx.userId,
        eventType: 'task.created',
        entityType: 'scheduled_task',
        entityId: taskId,
        newValues: { title: input.title.trim(), taskType: input.taskType, assignedToUserId: assigneeId },
      });
    }

    return { id: createdIds[0], ids: createdIds, count: createdIds.length };
  });
}

export async function updateTask(
  ctx: AuthContext,
  taskId: string,
  input: {
    title?: string;
    taskType?: 'feeding' | 'health' | 'movement' | 'checkup' | 'stock' | 'maintenance' | 'custom';
    lotId?: string | null;
    buildingId?: string | null;
    productId?: string | null;
    plannedQty?: number | null;
    unit?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    dueAt?: string;
    assignedToUserId?: string | null;
    instructionsSteps?: string[];
    requiresApproval?: boolean;
    requiresPhoto?: boolean;
    requiresQuantity?: boolean;
    reminderOffsetsDays?: number[];
  },
) {
  requirePermission(ctx, 'tasks.assign');
  return withAuthTenantTx(ctx, async (tx) => {
    const existingRes = await tx.client.query<{
      id: string;
      farm_id: string;
      lot_id: string | null;
      building_id: string | null;
      product_id: string | null;
      task_type: string;
      title: string;
      instructions_steps: unknown;
      planned_qty: string | null;
      unit: string;
      animal_count_snapshot: number | null;
      priority: string;
      status: string;
      due_at: Date;
      assigned_to_user_id: string | null;
      requires_approval: boolean;
      requires_photo: boolean;
      requires_quantity: boolean;
      reminder_offsets_days: unknown;
    }>(`SELECT * FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`, [taskId, ctx.organizationId]);
    const current = existingRes.rows[0];
    if (!current) throw new ApiError(404, 'TASK_NOT_FOUND', 'Tâche introuvable');
    requirePermission(ctx, 'tasks.assign', { farmId: current.farm_id });

    if (current.status === 'approved' || current.status === 'cancelled') {
      throw new ApiError(
        400,
        'TASK_LOCKED',
        'Une tâche déjà approuvée ou annulée ne peut plus être modifiée.',
      );
    }

    const nextTaskType = input.taskType ?? current.task_type;
    const nextTitle = input.title !== undefined ? input.title.trim() : current.title;
    if (nextTitle.length < 2) {
      throw new ApiError(400, 'INVALID_TITLE', 'Le titre de la tâche doit contenir au moins 2 caractères.');
    }

    const nextLotId = input.lotId !== undefined ? input.lotId : current.lot_id;
    let nextBuildingId = input.buildingId !== undefined ? input.buildingId : current.building_id;
    const nextProductId = input.productId !== undefined ? input.productId : current.product_id;
    const nextPlannedQty =
      input.plannedQty !== undefined
        ? input.plannedQty
        : current.planned_qty !== null
          ? Number(current.planned_qty)
          : null;
    const nextUnit = input.unit !== undefined ? input.unit : current.unit;
    const nextPriority = input.priority ?? current.priority;
    const nextDueDate = input.dueAt !== undefined ? new Date(input.dueAt) : new Date(current.due_at);
    const nextAssigneeId =
      input.assignedToUserId !== undefined ? input.assignedToUserId : current.assigned_to_user_id;
    const nextInstructions =
      input.instructionsSteps !== undefined
        ? input.instructionsSteps
        : Array.isArray(current.instructions_steps)
          ? (current.instructions_steps as string[])
          : [];
    const nextRequiresApproval = input.requiresApproval ?? current.requires_approval;
    const nextRequiresPhoto = input.requiresPhoto ?? current.requires_photo;
    const nextRequiresQuantity = input.requiresQuantity ?? current.requires_quantity;
    const nextOffsets =
      input.reminderOffsetsDays !== undefined
        ? input.reminderOffsetsDays
        : Array.isArray(current.reminder_offsets_days)
          ? (current.reminder_offsets_days as number[])
          : [0, 1];

    let animalCountSnapshot = current.animal_count_snapshot;
    let lotSpeciesCode: string | null = null;
    let lotSpeciesNameFr: string | null = null;
    let lotCode: string | null = null;

    if (nextLotId) {
      const lr = await tx.client.query<{
        code: string;
        living_count: number;
        building_id: string | null;
        species_code: string;
        species_name_fr: string;
      }>(
        `SELECT l.code, l.living_count, l.building_id, s.code AS species_code, s.name_fr AS species_name_fr
         FROM animal_lots l
         JOIN species s ON s.id = l.species_id
         WHERE l.id = $1 AND l.organization_id = $2`,
        [nextLotId, ctx.organizationId],
      );
      if (!lr.rows[0]) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');
      lotCode = lr.rows[0].code;
      animalCountSnapshot = lr.rows[0].living_count;
      lotSpeciesCode = lr.rows[0].species_code;
      lotSpeciesNameFr = lr.rows[0].species_name_fr;
      if (input.lotId !== undefined && input.buildingId === undefined && lr.rows[0].building_id) {
        nextBuildingId = lr.rows[0].building_id;
      }
    } else if (input.lotId === null) {
      animalCountSnapshot = null;
    }

    if (nextProductId) {
      const pRes = await tx.client.query<{
        name: string;
        category: string;
        target_species_codes: string[];
      }>(`SELECT name, category, target_species_codes FROM stock_products WHERE id = $1 AND organization_id = $2`, [
        nextProductId,
        ctx.organizationId,
      ]);
      const prod = pRes.rows[0];
      if (!prod) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable');
      if (nextTaskType === 'feeding' && prod.category !== 'feed') {
        throw new ApiError(
          400,
          'PRODUCT_CATEGORY_MISMATCH',
          'Une tâche d’alimentation doit utiliser un produit de catégorie Aliment',
        );
      }
      if (nextTaskType === 'health' && !['vaccine', 'veterinary'].includes(prod.category)) {
        throw new ApiError(
          400,
          'PRODUCT_CATEGORY_MISMATCH',
          'Une tâche de santé / vaccination doit utiliser un vaccin ou produit vétérinaire',
        );
      }
      const targetCodes = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
      if (lotSpeciesCode && targetCodes.length > 0 && !targetCodes.includes(lotSpeciesCode)) {
        throw new ApiError(
          400,
          'SPECIES_PRODUCT_MISMATCH',
          `Ce produit (${prod.name}) correspond à une autre espèce que ${lotSpeciesNameFr || lotSpeciesCode}`,
        );
      }
    }

    if (nextAssigneeId) {
      const mRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM memberships WHERE organization_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`,
        [ctx.organizationId, nextAssigneeId],
      );
      if (!mRes.rows[0]) {
        throw new ApiError(400, 'ASSIGNEE_NOT_FOUND', 'Employé introuvable ou inactif dans cette organisation');
      }
    }

    // If an overdue task is rescheduled into the future, restore status to 'todo'
    const nextStatus =
      current.status === 'overdue' && nextDueDate.getTime() > Date.now() ? 'todo' : current.status;

    await tx.client.query(
      `UPDATE scheduled_tasks
       SET task_type = $2,
           title = $3,
           lot_id = $4,
           building_id = $5,
           product_id = $6,
           planned_qty = $7,
           unit = $8,
           animal_count_snapshot = $9,
           priority = $10,
           status = $11,
           due_at = $12,
           assigned_to_user_id = $13,
           instructions_steps = $14::jsonb,
           requires_approval = $15,
           requires_photo = $16,
           requires_quantity = $17,
           reminder_offsets_days = $18::jsonb,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1 AND organization_id = $19`,
      [
        current.id,
        nextTaskType,
        nextTitle,
        nextLotId,
        nextBuildingId,
        nextProductId,
        nextPlannedQty,
        nextUnit,
        animalCountSnapshot,
        nextPriority,
        nextStatus,
        nextDueDate,
        nextAssigneeId,
        JSON.stringify(nextInstructions),
        nextRequiresApproval,
        nextRequiresPhoto,
        nextRequiresQuantity,
        JSON.stringify(nextOffsets),
        ctx.organizationId,
      ],
    );

    // Refresh pending reminders to match new schedule / assignee
    await tx.client.query(
      `DELETE FROM reminders WHERE task_id = $1 AND organization_id = $2 AND status = 'pending'`,
      [current.id, ctx.organizationId],
    );
    for (const offset of nextOffsets) {
      await tx.client.query(
        `INSERT INTO reminders (organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
         ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          ctx.organizationId,
          current.farm_id,
          current.id,
          nextAssigneeId,
          offset,
          new Date(nextDueDate.getTime() - offset * 86400_000),
          `rem-${current.id}-off-${offset}-${Date.now()}`,
        ],
      );
    }

    const assigneeChanged = nextAssigneeId !== current.assigned_to_user_id;
    if (assigneeChanged && nextAssigneeId) {
      await notifyTaskAssignee(tx, ctx, {
        taskId: current.id,
        farmId: current.farm_id,
        assigneeUserId: nextAssigneeId,
        taskType: nextTaskType,
        title: nextTitle,
        lotCode,
        plannedQty: nextPlannedQty,
        unit: nextUnit,
        priority: nextPriority,
        isReassign: true,
      });
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: current.farm_id,
      actorUserId: ctx.userId,
      eventType: assigneeChanged ? 'task.reassigned' : 'task.updated',
      entityType: 'scheduled_task',
      entityId: current.id,
      previousValues: {
        title: current.title,
        assignedToUserId: current.assigned_to_user_id,
        dueAt: current.due_at,
        priority: current.priority,
      },
      newValues: {
        title: nextTitle,
        assignedToUserId: nextAssigneeId,
        dueAt: nextDueDate,
        priority: nextPriority,
      },
    });

    return { id: current.id, updated: true, assignedToUserId: nextAssigneeId, status: nextStatus };
  });
}

export async function deleteOrCancelTask(ctx: AuthContext, taskId: string) {
  requirePermission(ctx, 'tasks.assign');
  return withAuthTenantTx(ctx, async (tx) => {
    const tRes = await tx.client.query<{ id: string; farm_id: string; status: string; title: string }>(
      `SELECT id, farm_id, status, title FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`,
      [taskId, ctx.organizationId],
    );
    const task = tRes.rows[0];
    if (!task) throw new ApiError(404, 'TASK_NOT_FOUND', 'Tâche introuvable');
    requirePermission(ctx, 'tasks.assign', { farmId: task.farm_id });

    if (task.status === 'approved') {
      throw new ApiError(
        400,
        'TASK_COMPLETED_IMMUTABLE',
        'Une tâche déjà approuvée est conservée dans l’historique d’audit.',
      );
    }

    const subRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM task_submissions WHERE task_id = $1`,
      [task.id],
    );
    const hasSubmissions = Number(subRes.rows[0]?.cnt || 0) > 0;

    await tx.client.query(
      `DELETE FROM reminders WHERE task_id = $1 AND organization_id = $2 AND status = 'pending'`,
      [task.id, ctx.organizationId],
    );

    if (hasSubmissions) {
      await tx.client.query(
        `UPDATE scheduled_tasks SET status = 'cancelled', version = version + 1, updated_at = NOW() WHERE id = $1`,
        [task.id],
      );
      await recordAudit(tx, {
        organizationId: ctx.organizationId,
        farmId: task.farm_id,
        actorUserId: ctx.userId,
        eventType: 'task.cancelled',
        entityType: 'scheduled_task',
        entityId: task.id,
        previousValues: { status: task.status, title: task.title },
        newValues: { status: 'cancelled' },
      });
      return { id: task.id, action: 'cancelled' as const };
    }

    await tx.client.query(`DELETE FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`, [
      task.id,
      ctx.organizationId,
    ]);
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: task.farm_id,
      actorUserId: ctx.userId,
      eventType: 'task.deleted',
      entityType: 'scheduled_task',
      entityId: task.id,
      previousValues: { status: task.status, title: task.title },
    });
    return { id: task.id, action: 'deleted' as const };
  });
}

export async function startTask(ctx: AuthContext, taskId: string) {
  requirePermission(ctx, 'tasks.complete');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query<{ id: string; farm_id: string; status: string }>(
      `SELECT id, farm_id, status FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`,
      [taskId, ctx.organizationId],
    );
    const t = res.rows[0];
    if (!t) throw new ApiError(404, 'TASK_NOT_FOUND', 'Tâche introuvable');
    requirePermission(ctx, 'tasks.complete', { farmId: t.farm_id });
    await tx.client.query(
      `UPDATE scheduled_tasks SET status = 'in_progress', started_at = COALESCE(started_at, NOW()), updated_at = NOW() WHERE id = $1`,
      [t.id],
    );
    return { status: 'in_progress' };
  });
}

export async function submitTask(
  ctx: AuthContext,
  taskId: string,
  input: {
    outcome: 'completed' | 'partially_completed' | 'blocked';
    actualQty?: number | null;
    departedQty?: number | null;
    arrivedQty?: number | null;
    discrepancyReason?: string;
    notes?: string;
    evidenceFileIds?: string[];
    isOfflineSynced?: boolean;
    expectedVersion?: number;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    const tRes = await tx.client.query<{
      id: string;
      farm_id: string;
      lot_id: string | null;
      building_id: string | null;
      movement_id: string | null;
      health_schedule_id: string | null;
      product_id: string | null;
      task_type: string;
      title: string;
      planned_qty: string | null;
      unit: string;
      status: string;
      requires_approval: boolean;
      version: number;
    }>(`SELECT * FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`, [taskId, ctx.organizationId]);
    const task = tRes.rows[0];
    if (!task) throw new ApiError(404, 'TASK_NOT_FOUND', 'Tâche introuvable');

    requirePermission(ctx, 'tasks.complete', {
      farmId: task.farm_id,
      buildingId: task.building_id,
      lotId: task.lot_id,
    });

    if (input.expectedVersion !== undefined && task.version !== input.expectedVersion) {
      throw new ApiError(409, 'VERSION_CONFLICT', 'La tâche a été modifiée entre-temps sur le serveur');
    }

    const fileIds = input.evidenceFileIds || [];
    if (fileIds.length > 0) {
      const fCheck = await tx.client.query<{ cnt: string }>(
        `SELECT COUNT(DISTINCT id)::text AS cnt FROM uploaded_files WHERE organization_id = $1 AND id = ANY($2::uuid[])`,
        [ctx.organizationId, fileIds],
      );
      const uniqueIds = new Set(fileIds);
      if (Number(fCheck.rows[0]?.cnt || 0) !== uniqueIds.size) {
        throw new ApiError(404, 'FILE_NOT_FOUND', 'Photo justificative introuvable');
      }
    }

    const repDeparted =
      input.departedQty !== undefined && input.departedQty !== null
        ? Math.max(0, Math.round(input.departedQty))
        : input.actualQty !== undefined && input.actualQty !== null && task.task_type === 'movement'
          ? Math.max(0, Math.round(input.actualQty))
          : null;
    const repArrived =
      input.arrivedQty !== undefined && input.arrivedQty !== null
        ? Math.max(0, Math.round(input.arrivedQty))
        : repDeparted;
    const repReason = (input.discrepancyReason || '').trim();

    if (
      task.task_type === 'movement' &&
      task.movement_id &&
      input.outcome !== 'blocked' &&
      repDeparted !== null &&
      repArrived !== null
    ) {
      if (repArrived > repDeparted) {
        throw new ApiError(400, 'INVALID_RECONCILIATION', 'La quantité arrivée ne peut pas dépasser la quantité sortie');
      }
      if (repDeparted - repArrived > 0 && !repReason) {
        throw new ApiError(400, 'DISCREPANCY_REASON_REQUIRED', 'Un écart entre sortie et arrivée nécessite une explication');
      }
    }

    // Separate employee submission from supervisor approval
    let nextStatus: string;
    let approvalStatus: 'pending' | 'approved' = 'pending';

    if (input.outcome === 'blocked') {
      nextStatus = 'blocked';
    } else if (input.outcome === 'partially_completed') {
      nextStatus = 'partially_completed';
    } else if (task.requires_approval || (task.movement_id && !ctx.permissions.has('animals.move.confirm'))) {
      nextStatus = 'submitted';
    } else {
      nextStatus = 'approved';
      approvalStatus = 'approved';
    }

    const subRes = await tx.client.query<{ id: string }>(
      `INSERT INTO task_submissions (
         organization_id, task_id, submitted_by_user_id, outcome, actual_qty, unit,
         notes, evidence_file_ids, is_offline_synced, approval_status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10) RETURNING id`,
      [
        ctx.organizationId,
        task.id,
        ctx.userId,
        input.outcome,
        input.actualQty ?? repArrived ?? null,
        task.unit || '',
        input.notes || repReason || '',
        JSON.stringify(input.evidenceFileIds || []),
        Boolean(input.isOfflineSynced),
        approvalStatus,
      ],
    );

    await tx.client.query(
      `UPDATE scheduled_tasks
       SET status = $2,
           reported_departed_qty = COALESCE($3, reported_departed_qty),
           reported_arrived_qty = COALESCE($4, reported_arrived_qty),
           reported_discrepancy_reason = CASE WHEN $5 <> '' THEN $5 ELSE reported_discrepancy_reason END,
           version = version + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [task.id, nextStatus, repDeparted, repArrived, repReason],
    );

    // Handle linked movement reconciliation cleanly without double-applying
    if (task.movement_id && input.outcome !== 'blocked') {
      const mvRow = (
        await tx.client.query<{ id: string; status: string; planned_qty: number }>(
          `SELECT id, status, planned_qty FROM animal_movements WHERE id = $1 AND organization_id = $2`,
          [task.movement_id, ctx.organizationId],
        )
      ).rows[0];
      if (mvRow && mvRow.status !== 'confirmed' && mvRow.status !== 'cancelled') {
        if (nextStatus === 'approved' && ctx.permissions.has('animals.move.confirm')) {
          const dep = repDeparted ?? mvRow.planned_qty;
          const arr = repArrived ?? dep;
          await confirmMovementInTx(tx, ctx, mvRow.id, {
            departedQty: dep,
            arrivedQty: arr,
            discrepancyReason: repReason || undefined,
            notes: input.notes || undefined,
          });
        } else if (mvRow.status === 'planned' || mvRow.status === 'recommended') {
          await tx.client.query(
            `UPDATE animal_movements SET status = 'in_progress', updated_at = NOW() WHERE id = $1`,
            [mvRow.id],
          );
        }
      }
    }

    if (nextStatus === 'approved' && task.health_schedule_id && input.outcome !== 'blocked') {
      await syncHealthScheduleFromApprovedTask(
        tx,
        ctx,
        task.health_schedule_id,
        input.actualQty ?? (task.planned_qty ? Number(task.planned_qty) : null),
        input.notes,
      );
    }

    // Notify supervisors / owners
    const mgrs = await tx.client.query<{ user_id: string }>(
      `SELECT m.user_id FROM memberships m
       JOIN roles r ON r.id = m.role_id
       JOIN role_permissions rp ON rp.role_id = r.id
       WHERE m.organization_id = $1 AND m.status = 'active' AND rp.permission_key = 'tasks.approve'
         AND m.user_id <> $2`,
      [ctx.organizationId, ctx.userId],
    );
    for (const mgr of mgrs.rows) {
      await tx.client.query(
        `INSERT INTO notifications (
           organization_id, farm_id, recipient_user_id, category, priority,
           title_fr, title_en, message_fr, message_en, deep_link, dedup_key
         ) VALUES ($1, $2, $3, 'task', $4, $5, $6, $7, $8, '/tasks', $9)
         ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          ctx.organizationId,
          task.farm_id,
          mgr.user_id,
          input.outcome === 'blocked' ? 'urgent' : 'normal',
          input.outcome === 'blocked' ? 'Tâche bloquée signalée' : 'Travail envoyé pour vérification',
          input.outcome === 'blocked' ? 'Blocked task reported' : 'Work submitted for approval',
          `${task.title} : ${input.outcome === 'blocked' ? 'bloqué' : input.outcome === 'partially_completed' ? 'fait en partie' : 'à vérifier'}.`,
          `${task.title}: ${input.outcome}.`,
          `task-sub-${subRes.rows[0].id}-${mgr.user_id}`,
        ],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: task.farm_id,
      actorUserId: ctx.userId,
      eventType: 'task.submitted',
      entityType: 'scheduled_task',
      entityId: task.id,
      newValues: { outcome: input.outcome, nextStatus, actualQty: input.actualQty },
    });

    // If this is a feeding task with actualQty & lotId (and not blocked), also log feed consumption
    if (
      task.task_type === 'feeding' &&
      input.outcome !== 'blocked' &&
      task.lot_id &&
      input.actualQty !== undefined &&
      input.actualQty !== null
    ) {
      return {
        submissionId: subRes.rows[0].id,
        status: nextStatus,
        requiresFeedingSync: true,
        task,
      };
    }

    return { submissionId: subRes.rows[0].id, status: nextStatus, requiresFeedingSync: false, task };
  }).then(async (res) => {
    if (res.requiresFeedingSync && res.task.lot_id && input.actualQty !== undefined && input.actualQty !== null) {
      await recordFeedingLog(ctx, {
        lotId: res.task.lot_id,
        taskId: res.task.id,
        productId: res.task.product_id,
        plannedQty: Number(res.task.planned_qty || 0),
        actualQty: input.actualQty,
        unit: res.task.unit || 'kg',
        notes: input.notes,
        allowShortageDefer: true,
      });
    }
    return { submissionId: res.submissionId, status: res.status };
  });
}

export async function approveTaskSubmission(
  ctx: AuthContext,
  taskId: string,
  input: { decision: 'approve' | 'reject'; reason?: string },
) {
  requirePermission(ctx, 'tasks.approve');
  return withAuthTenantTx(ctx, async (tx) => {
    const tRes = await tx.client.query<{
      id: string;
      farm_id: string;
      status: string;
      movement_id: string | null;
      health_schedule_id: string | null;
      planned_qty: string | null;
      reported_departed_qty: number | null;
      reported_arrived_qty: number | null;
      reported_discrepancy_reason: string;
    }>(
      `SELECT id, farm_id, status, movement_id, health_schedule_id, planned_qty,
              reported_departed_qty, reported_arrived_qty, reported_discrepancy_reason
       FROM scheduled_tasks WHERE id = $1 AND organization_id = $2`,
      [taskId, ctx.organizationId],
    );
    const task = tRes.rows[0];
    if (!task) throw new ApiError(404, 'TASK_NOT_FOUND', 'Tâche introuvable');
    requirePermission(ctx, 'tasks.approve', { farmId: task.farm_id });

    const nextTaskStatus = input.decision === 'approve' ? 'approved' : 'todo';
    const nextApprovalStatus = input.decision === 'approve' ? 'approved' : 'revision_requested';

    await tx.client.query(
      `UPDATE scheduled_tasks SET status = $2, version = version + 1, updated_at = NOW() WHERE id = $1`,
      [task.id, nextTaskStatus],
    );

    await tx.client.query(
      `UPDATE task_submissions
       SET approval_status = $2, approved_by_user_id = $3, approved_at = NOW(), rejection_reason = $4
       WHERE id = (SELECT id FROM task_submissions WHERE task_id = $1 ORDER BY submitted_at DESC LIMIT 1)`,
      [task.id, nextApprovalStatus, ctx.userId, input.reason || ''],
    );

    // If approving a movement task whose movement is still pending, execute official movement reconciliation now
    if (input.decision === 'approve' && task.movement_id && ctx.permissions.has('animals.move.confirm')) {
      const mvRow = (
        await tx.client.query<{ id: string; status: string; planned_qty: number }>(
          `SELECT id, status, planned_qty FROM animal_movements WHERE id = $1 AND organization_id = $2`,
          [task.movement_id, ctx.organizationId],
        )
      ).rows[0];
      if (mvRow && mvRow.status !== 'confirmed' && mvRow.status !== 'cancelled') {
        const dep = task.reported_departed_qty ?? Number(task.planned_qty || mvRow.planned_qty);
        const arr = task.reported_arrived_qty ?? dep;
        await confirmMovementInTx(tx, ctx, mvRow.id, {
          departedQty: dep,
          arrivedQty: arr,
          discrepancyReason: task.reported_discrepancy_reason || undefined,
          notes: input.reason || undefined,
        });
      }
    }

    // If approving a health task linked to a health_schedule, synchronize treated_count & status automatically
    if (input.decision === 'approve' && task.health_schedule_id) {
      const subRow = (
        await tx.client.query<{ actual_qty: string | null; notes: string }>(
          `SELECT actual_qty, notes FROM task_submissions WHERE task_id = $1 ORDER BY submitted_at DESC LIMIT 1`,
          [task.id],
        )
      ).rows[0];
      const qtyToApply = subRow?.actual_qty != null ? Number(subRow.actual_qty) : task.planned_qty ? Number(task.planned_qty) : null;
      await syncHealthScheduleFromApprovedTask(tx, ctx, task.health_schedule_id, qtyToApply, subRow?.notes || input.reason);
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: task.farm_id,
      actorUserId: ctx.userId,
      eventType: input.decision === 'approve' ? 'task.approved' : 'task.revision_requested',
      entityType: 'scheduled_task',
      entityId: task.id,
      reason: input.reason || '',
    });

    return { status: nextTaskStatus };
  });
}

export async function listNotifications(ctx: AuthContext, unreadOnly = false) {
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `SELECT * FROM notifications
       WHERE organization_id = $1 AND recipient_user_id = $2
         ${unreadOnly ? 'AND read_at IS NULL' : ''}
       ORDER BY created_at DESC LIMIT 100`,
      [ctx.organizationId, ctx.userId],
    );
    const unreadRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM notifications WHERE organization_id = $1 AND recipient_user_id = $2 AND read_at IS NULL`,
      [ctx.organizationId, ctx.userId],
    );
    return {
      notifications: res.rows,
      unreadCount: Number(unreadRes.rows[0]?.cnt || 0),
    };
  });
}

export async function markNotificationsRead(ctx: AuthContext, ids: string[] | 'all') {
  return withAuthTenantTx(ctx, async (tx) => {
    if (ids === 'all') {
      await tx.client.query(
        `UPDATE notifications SET read_at = NOW() WHERE organization_id = $1 AND recipient_user_id = $2 AND read_at IS NULL`,
        [ctx.organizationId, ctx.userId],
      );
    } else if (ids.length > 0) {
      await tx.client.query(
        `UPDATE notifications SET read_at = NOW() WHERE organization_id = $1 AND recipient_user_id = $2 AND id = ANY($3::uuid[])`,
        [ctx.organizationId, ctx.userId, ids],
      );
    }
    return { updated: true };
  });
}

export async function getOrUpdateNotificationPreferences(
  ctx: AuthContext,
  patch?: {
    inAppEnabled?: boolean;
    pushEnabled?: boolean;
    overdueAlerts?: boolean;
    healthAlerts?: boolean;
    stockAlerts?: boolean;
    financeAlerts?: boolean;
  },
) {
  return withAuthTenantTx(ctx, async (tx) => {
    await tx.client.query(
      `INSERT INTO notification_preferences (organization_id, user_id)
       VALUES ($1, $2) ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [ctx.organizationId, ctx.userId],
    );
    if (patch) {
      await tx.client.query(
        `UPDATE notification_preferences
         SET in_app_enabled = COALESCE($3, in_app_enabled),
             push_enabled = COALESCE($4, push_enabled),
             overdue_alerts = COALESCE($5, overdue_alerts),
             health_alerts = COALESCE($6, health_alerts),
             stock_alerts = COALESCE($7, stock_alerts),
             finance_alerts = COALESCE($8, finance_alerts),
             updated_at = NOW()
         WHERE organization_id = $1 AND user_id = $2`,
        [
          ctx.organizationId,
          ctx.userId,
          patch.inAppEnabled ?? null,
          patch.pushEnabled ?? null,
          patch.overdueAlerts ?? null,
          patch.healthAlerts ?? null,
          patch.stockAlerts ?? null,
          patch.financeAlerts ?? null,
        ],
      );
    }
    const res = await tx.client.query(
      `SELECT * FROM notification_preferences WHERE organization_id = $1 AND user_id = $2`,
      [ctx.organizationId, ctx.userId],
    );
    return res.rows[0];
  });
}

/**
 * Allows any field worker (tasks.complete) to report a facility/equipment defect
 * (leaking drinker, damaged pen/fence, lighting) as a high-priority maintenance task + manager alert
 * WITHOUT erroneously placing healthy animals into medical observation status.
 */
export async function reportMaintenanceIssue(
  ctx: AuthContext,
  input: {
    farmId?: string;
    lotId?: string | null;
    buildingId?: string | null;
    title: string;
    description: string;
    photoFileId?: string | null;
  },
) {
  requirePermission(ctx, 'tasks.complete', { farmId: input.farmId });
  return withAuthTenantTx(ctx, async (tx) => {
    let farmId = input.farmId || ctx.activeFarmId || null;
    let buildingId = input.buildingId ?? null;
    let lotCode = '';

    if (input.lotId) {
      const lr = await tx.client.query<{ id: string; farm_id: string; building_id: string | null; code: string }>(
        `SELECT id, farm_id, building_id, code FROM animal_lots WHERE id = $1 AND organization_id = $2`,
        [input.lotId, ctx.organizationId],
      );
      if (lr.rows[0]) {
        farmId = lr.rows[0].farm_id;
        buildingId = buildingId ?? lr.rows[0].building_id;
        lotCode = lr.rows[0].code;
      }
    }

    if (!farmId) {
      const fr = await tx.client.query<{ id: string }>(
        `SELECT id FROM farms WHERE organization_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [ctx.organizationId],
      );
      farmId = fr.rows[0]?.id ?? null;
    }
    if (!farmId) throw new ApiError(400, 'FARM_REQUIRED', 'Ferme introuvable');

    if (input.photoFileId) {
      const fCheck = await tx.client.query<{ id: string }>(
        `SELECT id FROM uploaded_files WHERE id = $1 AND organization_id = $2`,
        [input.photoFileId, ctx.organizationId],
      );
      if (!fCheck.rows[0]) throw new ApiError(404, 'FILE_NOT_FOUND', 'Photo introuvable');
    }

    const steps = [input.description.trim()];
    if (input.photoFileId) {
      steps.push(`Photo jointe : /api/uploads/${input.photoFileId}`);
    }

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO scheduled_tasks (
         organization_id, farm_id, lot_id, building_id, task_type, title,
         instructions_steps, priority, status, due_at, requires_approval,
         requires_photo, requires_quantity, reminder_offsets_days
       ) VALUES ($1, $2, $3, $4, 'maintenance', $5, $6::jsonb, 'urgent', 'todo', NOW(), FALSE, FALSE, FALSE, '[0]'::jsonb)
       RETURNING id`,
      [
        ctx.organizationId,
        farmId,
        input.lotId ?? null,
        buildingId,
        `Maintenance : ${input.title.trim()}${lotCode ? ` (${lotCode})` : ''}`,
        JSON.stringify(steps),
      ],
    );
    const taskId = ins.rows[0].id;

    // Notify supervisors & managers immediately
    const mgrs = await tx.client.query<{ user_id: string }>(
      `SELECT m.user_id FROM memberships m
       JOIN roles r ON r.id = m.role_id
       JOIN role_permissions rp ON rp.role_id = r.id
       WHERE m.organization_id = $1 AND m.status = 'active' AND rp.permission_key = 'tasks.assign'`,
      [ctx.organizationId],
    );
    for (const mgr of mgrs.rows) {
      await tx.client.query(
        `INSERT INTO notifications (
           organization_id, farm_id, recipient_user_id, category, priority,
           title_fr, title_en, message_fr, message_en, deep_link, dedup_key
         ) VALUES ($1, $2, $3, 'task', 'urgent', $4, $5, $6, $7, '/tasks', $8)
         ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [
          ctx.organizationId,
          farmId,
          mgr.user_id,
          `Incident matériel signalé${lotCode ? ` (${lotCode})` : ''}`,
          `Equipment issue reported${lotCode ? ` (${lotCode})` : ''}`,
          `${ctx.fullName} signale : ${input.title.trim()} — ${input.description.trim()}`,
          `${ctx.fullName} reported: ${input.title.trim()} — ${input.description.trim()}`,
          `maint-rep-${taskId}-${mgr.user_id}`,
        ],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId,
      actorUserId: ctx.userId,
      eventType: 'maintenance.reported',
      entityType: 'scheduled_task',
      entityId: taskId,
      newValues: { title: input.title, lotId: input.lotId, buildingId, photoFileId: input.photoFileId },
    });

    return { id: taskId, type: 'maintenance' as const };
  });
}
