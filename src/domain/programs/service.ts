import { withAuthTenantTx, type AuthContext, requirePermission, ApiError } from '@/lib/auth/session';
import type { TxContext } from '@/db';
import { recordAudit } from '@/domain/identity/audit';

export interface ProgramRules {
  activity: string;
  taskType: 'feeding' | 'health' | 'movement' | 'checkup' | 'maintenance' | 'custom';
  title: string;
  instructions: string[];
  productId?: string | null;
  quantityPerAnimal?: number | null;
  unit?: string;
  frequency: 'once' | 'daily' | 'weekly';
  horizonDays?: number;
  defaultAssigneeUserId?: string | null;
  reminderOffsetsDays?: number[];
  requiresApproval?: boolean;
  requiresPhoto?: boolean;
  requiresQuantity?: boolean;
  withdrawalDays?: number;
  targetPhaseId?: string | null;
}

export async function listPrograms(ctx: AuthContext) {
  requirePermission(ctx, 'programs.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const products = (
      await tx.client.query<{
        id: string;
        name: string;
        category: string;
        target_species_codes: string[];
      }>(
        `SELECT id, name, category, target_species_codes FROM stock_products WHERE organization_id = $1 AND is_active = TRUE`,
        [ctx.organizationId],
      )
    ).rows;
    const productById = new Map(products.map((p) => [p.id, p]));

    const templates = (
      await tx.client.query(
        `SELECT pt.*, s.code AS species_code, s.name_fr AS species_name_fr, s.name_en AS species_name_en,
                pv.id AS current_version_id, pv.rules_json, pv.change_summary
         FROM program_templates pt
         JOIN species s ON s.id = pt.species_id
         LEFT JOIN program_versions pv ON pv.program_template_id = pt.id AND pv.version_number = pt.current_version
         WHERE pt.organization_id = $1
         ORDER BY pt.created_at DESC`,
        [ctx.organizationId],
      )
    ).rows.map((t) => {
      const pid = (t.rules_json as { productId?: string | null } | null)?.productId || null;
      const linked = pid ? productById.get(pid) : null;
      return {
        ...t,
        linked_product_name: linked?.name ?? null,
        linked_product_category: linked?.category ?? null,
      };
    });

    const assignments = (
      await tx.client.query(
        `SELECT lpa.*, l.code AS lot_code, l.name AS lot_name
         FROM lot_program_assignments lpa
         JOIN animal_lots l ON l.id = lpa.lot_id
         WHERE lpa.organization_id = $1`,
        [ctx.organizationId],
      )
    ).rows;

    const versions = (
      await tx.client.query(
        `SELECT id, program_template_id, version_number, change_summary, created_at
         FROM program_versions WHERE organization_id = $1 ORDER BY version_number DESC`,
        [ctx.organizationId],
      )
    ).rows;

    return { templates, assignments, versions };
  });
}

async function validateProgramProductCompatibility(
  tx: Parameters<Parameters<typeof withAuthTenantTx>[1]>[0],
  organizationId: string,
  category: string,
  speciesId: string,
  productId?: string | null,
) {
  if (!productId) return;
  const prodRes = await tx.client.query<{
    id: string;
    name: string;
    category: string;
    target_species_codes: string[];
  }>(`SELECT id, name, category, target_species_codes FROM stock_products WHERE id = $1 AND organization_id = $2`, [
    productId,
    organizationId,
  ]);
  const prod = prodRes.rows[0];
  if (!prod) {
    throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produit de stock introuvable');
  }
  if (category === 'feeding' && prod.category !== 'feed') {
    throw new ApiError(
      400,
      'PRODUCT_CATEGORY_MISMATCH',
      'Un programme d’alimentation doit utiliser un produit de catégorie Aliment',
    );
  }
  if (category === 'health' && !['vaccine', 'veterinary'].includes(prod.category)) {
    throw new ApiError(
      400,
      'PRODUCT_CATEGORY_MISMATCH',
      'Un programme de santé / vaccination doit utiliser un vaccin ou produit vétérinaire',
    );
  }

  const spRes = await tx.client.query<{ code: string; name_fr: string }>(
    `SELECT code, name_fr FROM species WHERE id = $1 AND organization_id = $2`,
    [speciesId, organizationId],
  );
  const sp = spRes.rows[0];
  const targetCodes = Array.isArray(prod.target_species_codes) ? prod.target_species_codes : [];
  if (sp && targetCodes.length > 0 && !targetCodes.includes(sp.code)) {
    throw new ApiError(
      400,
      'SPECIES_PRODUCT_MISMATCH',
      `Ce produit (${prod.name}) est réservé à une autre espèce que ${sp.name_fr}`,
    );
  }
}

export async function createProgram(
  ctx: AuthContext,
  input: {
    farmId?: string | null;
    category: 'feeding' | 'health' | 'routine';
    speciesId: string;
    productionTypeId?: string | null;
    name: string;
    description?: string;
    rules: ProgramRules;
  },
) {
  requirePermission(ctx, 'programs.manage', { farmId: input.farmId, speciesId: input.speciesId });

  return withAuthTenantTx(ctx, async (tx) => {
    await validateProgramProductCompatibility(
      tx,
      ctx.organizationId,
      input.category,
      input.speciesId,
      input.rules.productId,
    );
    const code = `PRG-${Date.now().toString().slice(-6)}`;
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO program_templates (
         organization_id, farm_id, category, species_id, production_type_id,
         code, name, description, status, current_version, created_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', 1, $9) RETURNING id`,
      [
        ctx.organizationId,
        input.farmId ?? null,
        input.category,
        input.speciesId,
        input.productionTypeId ?? null,
        code,
        input.name.trim(),
        input.description || '',
        ctx.userId,
      ],
    );
    const programId = ins.rows[0].id;

    const verRes = await tx.client.query<{ id: string }>(
      `INSERT INTO program_versions (
         organization_id, program_template_id, version_number, rules_json, change_summary, published_by_user_id
       ) VALUES ($1, $2, 1, $3::jsonb, 'Version initiale', $4) RETURNING id`,
      [ctx.organizationId, programId, JSON.stringify(input.rules), ctx.userId],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId ?? null,
      actorUserId: ctx.userId,
      eventType: 'program.created',
      entityType: 'program_template',
      entityId: programId,
      newValues: { name: input.name, category: input.category },
    });

    return { id: programId, code, versionId: verRes.rows[0].id };
  });
}

export async function duplicateProgram(ctx: AuthContext, programId: string) {
  requirePermission(ctx, 'programs.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const orig = (
      await tx.client.query<{
        farm_id: string | null;
        category: string;
        species_id: string;
        production_type_id: string | null;
        name: string;
        description: string;
        rules_json: ProgramRules;
      }>(
        `SELECT pt.*, pv.rules_json
         FROM program_templates pt
         JOIN program_versions pv ON pv.program_template_id = pt.id AND pv.version_number = pt.current_version
         WHERE pt.id = $1 AND pt.organization_id = $2`,
        [programId, ctx.organizationId],
      )
    ).rows[0];
    if (!orig) throw new ApiError(404, 'PROGRAM_NOT_FOUND', 'Programme introuvable');

    const code = `PRG-${Date.now().toString().slice(-6)}`;
    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO program_templates (
         organization_id, farm_id, category, species_id, production_type_id, code, name, description, status, current_version, created_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', 1, $9) RETURNING id`,
      [
        ctx.organizationId,
        orig.farm_id,
        orig.category,
        orig.species_id,
        orig.production_type_id,
        code,
        `${orig.name} (Copie)`,
        orig.description,
        ctx.userId,
      ],
    );
    await tx.client.query(
      `INSERT INTO program_versions (organization_id, program_template_id, version_number, rules_json, change_summary, published_by_user_id)
       VALUES ($1, $2, 1, $3::jsonb, 'Duplication', $4)`,
      [ctx.organizationId, ins.rows[0].id, JSON.stringify(orig.rules_json), ctx.userId],
    );
    return { id: ins.rows[0].id, code };
  });
}

export async function updateProgramStatus(
  ctx: AuthContext,
  programId: string,
  status: 'active' | 'paused' | 'archived',
) {
  requirePermission(ctx, 'programs.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const res = await tx.client.query(
      `UPDATE program_templates SET status = $2, updated_at = NOW() WHERE id = $1 AND organization_id = $3`,
      [programId, status, ctx.organizationId],
    );
    if (res.rowCount === 0) throw new ApiError(404, 'PROGRAM_NOT_FOUND', 'Programme introuvable');
    return { status };
  });
}

export async function assignProgramToLot(
  ctx: AuthContext,
  programId: string,
  input: {
    lotId: string;
    assignedToUserId?: string | null;
    startDate?: string;
  },
) {
  requirePermission(ctx, 'programs.manage');

  return withAuthTenantTx(ctx, async (tx) => {
    const progRes = await tx.client.query<{
      id: string;
      category: string;
      species_id: string;
      name: string;
      status: string;
      version_id: string;
      rules_json: ProgramRules;
    }>(
      `SELECT pt.id, pt.category, pt.species_id, pt.name, pt.status, pv.id AS version_id, pv.rules_json
       FROM program_templates pt
       JOIN program_versions pv ON pv.program_template_id = pt.id AND pv.version_number = pt.current_version
       WHERE pt.id = $1 AND pt.organization_id = $2`,
      [programId, ctx.organizationId],
    );
    const prog = progRes.rows[0];
    if (!prog) throw new ApiError(404, 'PROGRAM_NOT_FOUND', 'Programme introuvable');
    if (prog.status !== 'active') throw new ApiError(400, 'PROGRAM_NOT_ACTIVE', 'Le programme est en pause ou archivé');

    const lotRes = await tx.client.query<{
      id: string;
      farm_id: string;
      species_id: string;
      building_id: string | null;
      root_lot_id: string | null;
      code: string;
      name: string;
      living_count: number;
    }>(`SELECT * FROM animal_lots WHERE id = $1 AND organization_id = $2`, [input.lotId, ctx.organizationId]);
    const lot = lotRes.rows[0];
    if (!lot) throw new ApiError(404, 'LOT_NOT_FOUND', 'Lot introuvable');

    // CRITICAL INVARIANT: Never allow cross-species program assignment (e.g., poultry program on pigs!)
    if (prog.species_id !== lot.species_id) {
      throw new ApiError(
        400,
        'SPECIES_MISMATCH',
        'Ce programme correspond à une autre espèce animale et ne peut pas être appliqué à ce lot',
      );
    }

    // Check overlapping assignments of same category
    const overlapRes = await tx.client.query<{ name: string }>(
      `SELECT pt.name FROM lot_program_assignments lpa
       JOIN program_templates pt ON pt.id = lpa.program_template_id
       WHERE lpa.lot_id = $1 AND lpa.status = 'active' AND pt.category = $2 AND pt.id <> $3`,
      [lot.id, prog.category, prog.id],
    );
    const overlapWarnings = overlapRes.rows.map((r) => `Programme déjà actif sur ce lot : ${r.name}`);

    await tx.client.query(
      `INSERT INTO lot_program_assignments (
         organization_id, farm_id, lot_id, program_template_id, program_version_id, assigned_to_user_id, status
       ) VALUES ($1, $2, $3, $4, $5, $6, 'active')
       ON CONFLICT (lot_id, program_template_id) DO UPDATE
       SET program_version_id = EXCLUDED.program_version_id,
           assigned_to_user_id = COALESCE(EXCLUDED.assigned_to_user_id, lot_program_assignments.assigned_to_user_id),
           status = 'active'`,
      [ctx.organizationId, lot.farm_id, lot.id, prog.id, prog.version_id, input.assignedToUserId ?? null],
    );

    const rules = prog.rules_json;
    const assignee = input.assignedToUserId ?? rules.defaultAssigneeUserId ?? null;
    const startAt = input.startDate ? new Date(input.startDate) : new Date();
    const horizonDays = rules.horizonDays ?? (rules.frequency === 'daily' ? 3 : rules.frequency === 'weekly' ? 14 : 1);
    const stepDays = rules.frequency === 'daily' ? 1 : rules.frequency === 'weekly' ? 7 : horizonDays;

    const plannedQty =
      rules.quantityPerAnimal && rules.quantityPerAnimal > 0
        ? Number((rules.quantityPerAnimal * lot.living_count).toFixed(3))
        : null;

    let createdTasks = 0;
    const rootRef = lot.root_lot_id || lot.id;

    if (prog.category === 'feeding' && rules.quantityPerAnimal) {
      await tx.client.query(
        `INSERT INTO feeding_plans (
           organization_id, farm_id, lot_id, program_version_id, feed_name, product_id,
           quantity_per_unit, unit, calculation_basis, instructions, responsible_user_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'per_animal', $9, $10)`,
        [
          ctx.organizationId,
          lot.farm_id,
          lot.id,
          prog.version_id,
          rules.title || prog.name,
          rules.productId ?? null,
          rules.quantityPerAnimal,
          rules.unit || 'kg',
          (rules.instructions || []).join(' '),
          assignee,
        ],
      );
    }

    const totalIterations = rules.frequency === 'once' ? 1 : Math.max(1, Math.ceil(horizonDays / stepDays));
    for (let i = 0; i < totalIterations; i++) {
      const dayOffset = i * stepDays;
      const dueAt = new Date(startAt.getTime() + dayOffset * 86400_000);
      const dayKey = dueAt.toISOString().slice(0, 10);
      // For health/vaccination programs, dedup by root_lot_id so subgroup splitting never duplicates vaccinations
      const dedupTarget = rules.taskType === 'health' ? rootRef : lot.id;
      const dedupKey = `prog-${prog.id}-${dedupTarget}-${dayKey}`;

      let healthSchedId: string | null = null;
      if (rules.taskType === 'health') {
        const hsDedup = `hs-${prog.id}-${rootRef}-${dayKey}`;
        const hsRes = await tx.client.query<{ id: string }>(
          `INSERT INTO health_schedules (
             organization_id, farm_id, lot_id, program_version_id, title, action_type, status,
             planned_count, treated_count, scheduled_for, requires_vet_approval, dedup_key
           ) VALUES ($1, $2, $3, $4, $5, 'vaccination', $6, $7, 0, $8, $9, $10)
           ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
           RETURNING id`,
          [
            ctx.organizationId,
            lot.farm_id,
            lot.id,
            prog.version_id,
            `${rules.title} — ${lot.code}`,
            rules.requiresApproval === false ? 'approved' : 'planned',
            lot.living_count,
            dueAt,
            rules.requiresApproval ?? true,
            hsDedup,
          ],
        );
        healthSchedId = hsRes.rows[0]?.id ?? null;
      }

      const taskRes = await tx.client.query<{ id: string }>(
        `INSERT INTO scheduled_tasks (
           organization_id, farm_id, lot_id, building_id, program_version_id, health_schedule_id, product_id,
           task_type, title, instructions_steps, planned_qty, unit, animal_count_snapshot,
           priority, status, due_at, assigned_to_user_id, requires_approval, requires_photo, requires_quantity,
           reminder_offsets_days, dedup_key
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, 'normal', 'todo', $14, $15, $16, $17, $18, $19::jsonb, $20
         )
         ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          ctx.organizationId,
          lot.farm_id,
          lot.id,
          lot.building_id,
          prog.version_id,
          healthSchedId,
          rules.productId ?? null,
          rules.taskType || (prog.category === 'feeding' ? 'feeding' : prog.category === 'health' ? 'health' : 'checkup'),
          `${rules.title || prog.name} — ${lot.name}`,
          JSON.stringify(rules.instructions || []),
          plannedQty,
          rules.unit || '',
          lot.living_count,
          dueAt,
          assignee,
          rules.requiresApproval ?? true,
          rules.requiresPhoto ?? false,
          rules.requiresQuantity ?? prog.category === 'feeding',
          JSON.stringify(rules.reminderOffsetsDays ?? [0, 1]),
          dedupKey,
        ],
      );

      if (taskRes.rows[0]) {
        createdTasks += 1;
        const offsets = rules.reminderOffsetsDays ?? [0];
        for (const offset of offsets) {
          const remindAt = new Date(dueAt.getTime() - offset * 86400_000);
          await tx.client.query(
            `INSERT INTO reminders (
               organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key
             ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
             ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
            [
              ctx.organizationId,
              lot.farm_id,
              taskRes.rows[0].id,
              assignee,
              offset,
              remindAt,
              `rem-${taskRes.rows[0].id}-off-${offset}`,
            ],
          );
        }
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: lot.farm_id,
      actorUserId: ctx.userId,
      eventType: 'program.assigned',
      entityType: 'lot_program_assignment',
      entityId: `${prog.id}:${lot.id}`,
      newValues: { createdTasks, overlapWarnings },
    });

    return { assigned: true, createdTasks, overlapWarnings };
  });
}

export async function previewProgramVersionImpact(ctx: AuthContext, programId: string) {
  requirePermission(ctx, 'programs.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const futureRes = await tx.client.query<{ id: string; title: string; due_at: string; lot_id: string }>(
      `SELECT st.id, st.title, st.due_at, st.lot_id
       FROM scheduled_tasks st
       JOIN program_versions pv ON pv.id = st.program_version_id
       WHERE pv.program_template_id = $1 AND st.organization_id = $2
         AND st.status IN ('todo', 'overdue') AND st.due_at >= NOW() - INTERVAL '1 day'`,
      [programId, ctx.organizationId],
    );
    const preservedRes = await tx.client.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt
       FROM scheduled_tasks st
       JOIN program_versions pv ON pv.id = st.program_version_id
       WHERE pv.program_template_id = $1 AND st.organization_id = $2
         AND st.status IN ('submitted', 'partially_completed', 'approved')`,
      [programId, ctx.organizationId],
    );

    return {
      futureTasksToUpdate: futureRes.rows,
      futureTasksCount: futureRes.rows.length,
      preservedCompletedCount: Number(preservedRes.rows[0]?.cnt || 0),
    };
  });
}

export async function publishProgramVersion(
  ctx: AuthContext,
  programId: string,
  input: { rules: ProgramRules; changeSummary: string },
) {
  requirePermission(ctx, 'programs.manage');
  return withAuthTenantTx(ctx, async (tx) => {
    const ptRes = await tx.client.query<{
      id: string;
      farm_id: string | null;
      category: string;
      species_id: string;
      name: string;
      current_version: number;
    }>(
      `SELECT id, farm_id, category, species_id, name, current_version FROM program_templates WHERE id = $1 AND organization_id = $2`,
      [programId, ctx.organizationId],
    );
    const pt = ptRes.rows[0];
    if (!pt) throw new ApiError(404, 'PROGRAM_NOT_FOUND', 'Programme introuvable');

    await validateProgramProductCompatibility(
      tx,
      ctx.organizationId,
      pt.category,
      pt.species_id,
      input.rules.productId,
    );

    const nextVer = pt.current_version + 1;
    const verRes = await tx.client.query<{ id: string }>(
      `INSERT INTO program_versions (
         organization_id, program_template_id, version_number, rules_json, change_summary, published_by_user_id
       ) VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING id`,
      [ctx.organizationId, pt.id, nextVer, JSON.stringify(input.rules), input.changeSummary, ctx.userId],
    );
    const newVersionId = verRes.rows[0].id;

    await tx.client.query(
      `UPDATE program_templates SET current_version = $2, updated_at = NOW() WHERE id = $1`,
      [pt.id, nextVer],
    );
    await tx.client.query(
      `UPDATE lot_program_assignments SET program_version_id = $2 WHERE program_template_id = $1 AND status = 'active'`,
      [pt.id, newVersionId],
    );

    // Recalculate ONLY future uncompleted tasks (never overwrite completed history!)
    const updatedTasksRes = await tx.client.query<{ id: string; assigned_to_user_id: string | null; farm_id: string }>(
      `UPDATE scheduled_tasks st
       SET program_version_id = $2,
           instructions_steps = $3::jsonb,
           reminder_offsets_days = $4::jsonb,
           planned_qty = CASE
             WHEN $5::numeric IS NOT NULL AND st.animal_count_snapshot IS NOT NULL
             THEN ROUND(($5::numeric * st.animal_count_snapshot), 3)
             ELSE st.planned_qty
           END,
           version = st.version + 1,
           updated_at = NOW()
       FROM program_versions old_pv
       WHERE st.program_version_id = old_pv.id
         AND old_pv.program_template_id = $1
         AND st.organization_id = $6
         AND st.status IN ('todo', 'overdue')
         AND st.due_at >= NOW() - INTERVAL '1 day'
       RETURNING st.id, st.assigned_to_user_id, st.farm_id`,
      [
        pt.id,
        newVersionId,
        JSON.stringify(input.rules.instructions || []),
        JSON.stringify(input.rules.reminderOffsetsDays ?? [0, 1]),
        input.rules.quantityPerAnimal ?? null,
        ctx.organizationId,
      ],
    );

    // Notify affected employees when instructions change
    const notifiedUsers = new Set<string>();
    for (const t of updatedTasksRes.rows) {
      if (t.assigned_to_user_id && !notifiedUsers.has(t.assigned_to_user_id)) {
        notifiedUsers.add(t.assigned_to_user_id);
        await tx.client.query(
          `INSERT INTO notifications (
             organization_id, farm_id, recipient_user_id, category, priority,
             title_fr, title_en, message_fr, message_en, deep_link, dedup_key
           ) VALUES ($1, $2, $3, 'program', 'normal', $4, $5, $6, $7, '/worker/tasks', $8)
           ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
          [
            ctx.organizationId,
            t.farm_id,
            t.assigned_to_user_id,
            'Consignes mises à jour',
            'Program instructions updated',
            `${pt.name} (v${nextVer}) : vos tâches futures ont été mises à jour.`,
            `${pt.name} (v${nextVer}): your upcoming tasks have been updated.`,
            `prg-upd-${newVersionId}-${t.assigned_to_user_id}`,
          ],
        );
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: pt.farm_id,
      actorUserId: ctx.userId,
      eventType: 'program.version_published',
      entityType: 'program_template',
      entityId: pt.id,
      newValues: { version: nextVer, updatedFutureTasks: updatedTasksRes.rows.length, changeSummary: input.changeSummary },
    });

    return {
      versionNumber: nextVer,
      versionId: newVersionId,
      updatedFutureTasksCount: updatedTasksRes.rows.length,
    };
  });
}

/**
 * Dynamically recomputes planned_qty and animal_count_snapshot for all FUTURE uncompleted
 * feeding tasks generated from per-animal feeding programs whenever a lot's living_count changes
 * (mortality, isolation, split, movement confirmation, or live-animal sale).
 * Never mutates completed, submitted, or approved tasks.
 */
export async function recalculateFutureFeedingTasksForLot(
  tx: TxContext,
  organizationId: string,
  lotId: string,
): Promise<number> {
  const lotRes = await tx.client.query<{ living_count: number }>(
    `SELECT living_count FROM animal_lots WHERE id = $1 AND organization_id = $2`,
    [lotId, organizationId],
  );
  const lot = lotRes.rows[0];
  if (!lot) return 0;

  const newLiving = Math.max(0, Number(lot.living_count));
  const upd = await tx.client.query<{ id: string }>(
    `UPDATE scheduled_tasks st
     SET animal_count_snapshot = $3::int,
         planned_qty = ROUND(((pv.rules_json->>'quantityPerAnimal')::numeric * $4::numeric), 3),
         version = st.version + 1,
         updated_at = NOW()
     FROM program_versions pv
     WHERE st.program_version_id = pv.id
       AND st.organization_id = $1
       AND st.lot_id = $2
       AND st.task_type = 'feeding'
       AND st.status IN ('todo', 'overdue')
       AND st.due_at >= NOW() - INTERVAL '2 hours'
       AND (pv.rules_json->>'quantityPerAnimal') IS NOT NULL
       AND (pv.rules_json->>'quantityPerAnimal') ~ '^[0-9]+(\\.[0-9]+)?$'
     RETURNING st.id`,
    [organizationId, lotId, Math.round(newLiving), newLiving],
  );
  return upd.rows.length;
}

export async function getRecommendedFeedProgramsForPhase(
  tx: TxContext,
  organizationId: string,
  speciesId: string,
  phaseId: string | null,
) {
  if (!phaseId) return [];
  const res = await tx.client.query<{
    id: string;
    name: string;
    code: string;
    rules_json: ProgramRules;
  }>(
    `SELECT pt.id, pt.name, pt.code, pv.rules_json
     FROM program_templates pt
     JOIN program_versions pv ON pv.program_template_id = pt.id AND pv.version_number = pt.current_version
     WHERE pt.organization_id = $1
       AND pt.species_id = $2
       AND pt.category = 'feeding'
       AND pt.status = 'active'
       AND (pv.rules_json->>'targetPhaseId') = $3
     ORDER BY pt.created_at DESC`,
    [organizationId, speciesId, phaseId],
  );
  return res.rows;
}
