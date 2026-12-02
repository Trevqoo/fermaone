import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  createProgram,
  assignProgramToLot,
  previewProgramVersionImpact,
  publishProgramVersion,
} from '@/domain/programs/service';
import {
  createManualTask,
  updateTask,
  deleteOrCancelTask,
  submitTask,
  approveTaskSubmission,
  listTasks,
  listNotifications,
  getOrUpdateNotificationPreferences,
} from '@/domain/tasks/service';
import { runSchedulerPassForOrg } from '@/domain/tasks/scheduler';
import { splitLotIntoSubgroup } from '@/domain/livestock/service';
import { recordFeedingLog } from '@/domain/feeding/service';
import { ApiError } from '@/lib/auth/session';

describe('Phase 3 — Smart Programs, Feeding Cost Allocation, Unified Tasks, Approvals & Scheduler', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('generates tasks, blocks cross-species assignment, prevents duplicate vaccinations after lot split, and preserves historical completed tasks on program edit', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const pigSp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      const poultrySp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'poultry' AND organization_id = $1`, [owner.organizationId]);
      const prod = await tx.client.query<{ id: string }>(`SELECT id FROM stock_products WHERE sku = 'ALIM-PORC-01' AND organization_id = $1`, [owner.organizationId]);
      return {
        pigSpeciesId: pigSp.rows[0].id,
        poultrySpeciesId: poultrySp.rows[0].id,
        pigFeedProductId: prod.rows[0].id,
      };
    });

    // 1) Poultry program rejected for pig lot POR-001
    const poultryProg = await createProgram(owner, {
      farmId: harness.seed.farmAId,
      category: 'feeding',
      speciesId: refs.poultrySpeciesId,
      name: 'Ration Volailles Test',
      rules: {
        activity: 'feeding',
        taskType: 'feeding',
        title: 'Donner aliment volaille',
        instructions: ['Distribuer aliment poulet'],
        frequency: 'daily',
        horizonDays: 2,
      },
    });
    await expect(
      assignProgramToLot(owner, poultryProg.id, { lotId: harness.seed.lotPor001Id }),
    ).rejects.toThrowError(ApiError);

    // 2) Pig feeding program assigned to POR-001 generates 4 daily tasks
    const pigProg = await createProgram(owner, {
      farmId: harness.seed.farmAId,
      category: 'feeding',
      speciesId: refs.pigSpeciesId,
      name: 'Alimentation Soir Porcs Test',
      rules: {
        activity: 'feeding',
        taskType: 'feeding',
        title: 'Donner ration soir',
        instructions: ['Vérifier ration', 'Distribuer'],
        productId: refs.pigFeedProductId,
        quantityPerAnimal: 0.8,
        unit: 'kg',
        frequency: 'daily',
        horizonDays: 4,
        defaultAssigneeUserId: pigWorker.userId,
        requiresApproval: true,
        requiresQuantity: true,
      },
    });
    const assignRes = await assignProgramToLot(owner, pigProg.id, {
      lotId: harness.seed.lotPor001Id,
      assignedToUserId: pigWorker.userId,
      startDate: new Date(Date.now() + 86400_000).toISOString(),
    });
    expect(assignRes.createdTasks).toBe(4);

    // Worker completes the first task -> status becomes 'submitted', NOT approved, and allocates feed cost
    const workerTasks = await listTasks(pigWorker, { assignedToMe: true });
    const firstProgTask = workerTasks.find((t) => String(t.title).includes('Donner ration soir'))!;
    const subRes = await submitTask(pigWorker, String(firstProgTask.id), {
      outcome: 'completed',
      actualQty: 80,
      notes: 'Distribué sans problème',
    });
    expect(subRes.status).toBe('submitted');

    // Supervisor approves
    const appRes = await approveTaskSubmission(owner, String(firstProgTask.id), { decision: 'approve' });
    expect(appRes.status).toBe('approved');

    // Preview & publish v2 of program -> recalculates 3 future todo tasks while keeping 1 approved historical task intact!
    const preview = await previewProgramVersionImpact(owner, pigProg.id);
    expect(preview.futureTasksCount).toBe(3);
    expect(preview.preservedCompletedCount).toBe(1);

    const pub = await publishProgramVersion(owner, pigProg.id, {
      changeSummary: 'Augmentation ration',
      rules: {
        activity: 'feeding',
        taskType: 'feeding',
        title: 'Donner ration soir',
        instructions: ['Vérifier ration v2', 'Nettoyer auges', 'Distribuer'],
        productId: refs.pigFeedProductId,
        quantityPerAnimal: 0.9,
        unit: 'kg',
        frequency: 'daily',
        horizonDays: 4,
      },
    });
    expect(pub.versionNumber).toBe(2);
    expect(pub.updatedFutureTasksCount).toBe(3);

    // 3) Vaccination deduplication across lot split
    const vaccProg = await createProgram(owner, {
      farmId: harness.seed.farmAId,
      category: 'health',
      speciesId: refs.pigSpeciesId,
      name: 'Vaccination unique [DÉMO]',
      rules: {
        activity: 'health',
        taskType: 'health',
        title: 'Vaccin exemple unique',
        instructions: ['Contrôler avant injection'],
        frequency: 'once',
        requiresApproval: true,
      },
    });
    const fixedDate = new Date(Date.now() + 5 * 86400_000).toISOString();
    const v1 = await assignProgramToLot(owner, vaccProg.id, { lotId: harness.seed.lotPor001Id, startDate: fixedDate });
    expect(v1.createdTasks).toBe(1);

    const sub = await splitLotIntoSubgroup(owner, harness.seed.lotPor001Id, {
      subgroupName: 'Sous-groupe Vaccin Test',
      quantity: 10,
    });
    const v2 = await assignProgramToLot(owner, vaccProg.id, { lotId: sub.subgroupId, startDate: fixedDate });
    expect(v2.createdTasks).toBe(0); // Deduplicated via root_lot_id!
  });

  it('supports partial/blocked tasks, stock shortage deferral without negative stock, and scheduler overdue escalation', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const prod = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ id: string }>(`SELECT id FROM stock_products WHERE sku = 'ALIM-PORC-01' AND organization_id = $1`, [owner.organizationId]);
      return r.rows[0].id;
    });

    // Request huge feed qty exceeding stock -> throws INSUFFICIENT_STOCK unless shortage deferred
    await expect(
      recordFeedingLog(pigWorker, {
        lotId: harness.seed.lotPor001Id,
        productId: prod,
        plannedQty: 999999,
        actualQty: 999999,
      }),
    ).rejects.toThrowError(ApiError);

    const deferred = await recordFeedingLog(pigWorker, {
      lotId: harness.seed.lotPor001Id,
      productId: prod,
      plannedQty: 999999,
      actualQty: 999999,
      allowShortageDefer: true,
    });
    expect(deferred.status).toBe('shortage_deferred');

    // Create a past-due task and partial task
    const pastTask = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'checkup',
      title: 'Contrôle en retard test',
      dueAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
      assignedToUserId: pigWorker.userId,
    });

    const partialTask = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'checkup',
      title: 'Nettoyage partiel test',
      dueAt: new Date(Date.now() + 3600_000).toISOString(),
      assignedToUserId: pigWorker.userId,
    });
    const partSub = await submitTask(pigWorker, partialTask.id, {
      outcome: 'partially_completed',
      notes: 'Moitié nettoyée, manque eau',
    });
    expect(partSub.status).toBe('partially_completed');

    // Scheduler pass marks past-due task overdue and escalates to owner
    const report = await withTenantTransaction(owner.organizationId, owner.userId, (tx) =>
      runSchedulerPassForOrg(tx, owner.organizationId),
    );
    expect(report.overdueEscalated).toBeGreaterThanOrEqual(1);

    const ownerNotifs = await listNotifications(owner, true);
    expect(
      ownerNotifs.notifications.some((n) => String(n.message_fr).includes('Contrôle en retard test')),
    ).toBe(true);

    // Running scheduler again does NOT duplicate escalation notification
    await withTenantTransaction(owner.organizationId, owner.userId, (tx) =>
      runSchedulerPassForOrg(tx, owner.organizationId),
    );
    const ownerNotifs2 = await listNotifications(owner, true);
    const matching = ownerNotifs2.notifications.filter((n) => String(n.message_fr).includes('Contrôle en retard test'));
    expect(matching).toHaveLength(1);
    void pastTask;
  });

  it('prevents mixing feed vs vaccines across programs/feeding logs and separates reminder notification categories', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const pigSp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      const poultryFeed = await tx.client.query<{ id: string }>(`SELECT id FROM stock_products WHERE sku = 'ALIM-VOL-01' AND organization_id = $1`, [owner.organizationId]);
      const vaccineProd = await tx.client.query<{ id: string }>(`SELECT id FROM stock_products WHERE sku = 'VAC-DEMO-01' AND organization_id = $1`, [owner.organizationId]);
      return {
        pigSpeciesId: pigSp.rows[0].id,
        poultryFeedId: poultryFeed.rows[0].id,
        vaccineProdId: vaccineProd.rows[0].id,
      };
    });

    // 1) Linking a vaccine to a feeding program must fail with PRODUCT_CATEGORY_MISMATCH
    await expect(
      createProgram(owner, {
        farmId: harness.seed.farmAId,
        category: 'feeding',
        speciesId: refs.pigSpeciesId,
        name: 'Programme Invalide Vaccin',
        rules: {
          activity: 'feeding',
          taskType: 'feeding',
          title: 'Test vaccin en ration',
          instructions: ['Interdit'],
          productId: refs.vaccineProdId,
          frequency: 'daily',
        },
      }),
    ).rejects.toMatchObject({ code: 'PRODUCT_CATEGORY_MISMATCH' });

    // 2) Linking poultry feed to a pig program must fail with SPECIES_PRODUCT_MISMATCH
    await expect(
      createProgram(owner, {
        farmId: harness.seed.farmAId,
        category: 'feeding',
        speciesId: refs.pigSpeciesId,
        name: 'Programme Porc avec Aliment Poulet',
        rules: {
          activity: 'feeding',
          taskType: 'feeding',
          title: 'Aliment volaille sur porcs',
          instructions: ['Interdit'],
          productId: refs.poultryFeedId,
          frequency: 'daily',
        },
      }),
    ).rejects.toMatchObject({ code: 'SPECIES_PRODUCT_MISMATCH' });

    // 3) Direct feeding log rejects poultry feed or vaccines on pig lot POR-001
    await expect(
      recordFeedingLog(pigWorker, {
        lotId: harness.seed.lotPor001Id,
        productId: refs.poultryFeedId,
        plannedQty: 10,
        actualQty: 10,
      }),
    ).rejects.toMatchObject({ code: 'SPECIES_PRODUCT_MISMATCH' });

    await expect(
      recordFeedingLog(pigWorker, {
        lotId: harness.seed.lotPor001Id,
        productId: refs.vaccineProdId,
        plannedQty: 2,
        actualQty: 2,
      }),
    ).rejects.toMatchObject({ code: 'PRODUCT_CATEGORY_MISMATCH' });

    // 4) Scheduler classifies feeding reminders as 'feeding' and health reminders as 'health'
    await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'feeding',
      title: 'Rappel Ration Distinct',
      dueAt: new Date(Date.now() + 600_000).toISOString(),
      assignedToUserId: pigWorker.userId,
      reminderOffsetsDays: [1],
    });
    await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'health',
      title: 'Rappel Vaccin Distinct',
      dueAt: new Date(Date.now() + 600_000).toISOString(),
      assignedToUserId: pigWorker.userId,
      reminderOffsetsDays: [1],
    });

    await withTenantTransaction(owner.organizationId, owner.userId, (tx) =>
      runSchedulerPassForOrg(tx, owner.organizationId),
    );

    const workerNotifs = await listNotifications(pigWorker, false);
    expect(
      workerNotifs.notifications.some(
        (n) => n.category === 'feeding' && String(n.message_fr).includes('Rappel Ration Distinct'),
      ),
    ).toBe(true);
    expect(
      workerNotifs.notifications.some(
        (n) => n.category === 'health' && String(n.message_fr).includes('Rappel Vaccin Distinct'),
      ),
    ).toBe(true);

    // 5) Notification preferences persist per user cleanly
    const initialPrefs = await getOrUpdateNotificationPreferences(pigWorker);
    expect(initialPrefs.health_alerts).toBe(true);
    const updatedPrefs = await getOrUpdateNotificationPreferences(pigWorker, {
      healthAlerts: false,
      pushEnabled: true,
    });
    expect(updatedPrefs.health_alerts).toBe(false);
    expect(updatedPrefs.push_enabled).toBe(true);
  });

  it('supports editing, reassigning with instant employee notification, multi-employee creation, and safe deletion', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);
    const vetUser = await harness.authAs('vet@soleildor.demo');

    // 1) Create manual task assigned to pigWorker -> auto-inherits building and sends instant notification
    const created = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'checkup',
      title: 'Pesée hebdomadaire Porcs A',
      priority: 'normal',
      plannedQty: 15,
      unit: 'animaux',
      dueAt: new Date(Date.now() + 7200_000).toISOString(),
      assignedToUserId: pigWorker.userId,
      instructionsSteps: ['Peser 15 porcs', 'Noter le poids moyen'],
      reminderOffsetsDays: [0, 1],
    });
    expect(created.count).toBe(1);

    const pigNotifs = await listNotifications(pigWorker, false);
    expect(
      pigNotifs.notifications.some((n) => String(n.message_fr).includes('Pesée hebdomadaire Porcs A')),
    ).toBe(true);

    // 2) Edit & reassign task to vetUser -> vetUser gets notification and sees updated title/priority
    const upd = await updateTask(owner, created.id, {
      title: 'Contrôle vétérinaire urgent Porcs A',
      priority: 'urgent',
      assignedToUserId: vetUser.userId,
      instructionsSteps: ['Vérifier température', 'Valider carnet'],
      reminderOffsetsDays: [0, 3],
    });
    expect(upd.updated).toBe(true);
    expect(upd.assignedToUserId).toBe(vetUser.userId);

    const vetNotifs = await listNotifications(vetUser, false);
    expect(
      vetNotifs.notifications.some((n) => String(n.message_fr).includes('Contrôle vétérinaire urgent Porcs A')),
    ).toBe(true);

    const pigTasksAfterReassign = await listTasks(pigWorker, { assignedToMe: true });
    expect(pigTasksAfterReassign.some((t) => t.id === created.id)).toBe(false);

    // 3) Multi-employee creation spawns one tracked task per selected employee
    const multi = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      taskType: 'maintenance',
      title: 'Inspection clôtures secteur nord',
      dueAt: new Date(Date.now() + 86400_000).toISOString(),
      assignedToUserIds: [pigWorker.userId, vetUser.userId],
    });
    expect(multi.count).toBe(2);
    expect(multi.ids).toHaveLength(2);

    // 4) Unsubmitted task can be deleted cleanly
    const delRes = await deleteOrCancelTask(owner, created.id);
    expect(delRes.action).toBe('deleted');

    // 5) Approved historical task cannot be edited or deleted
    const doneTask = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'checkup',
      title: 'Tâche audit protégée',
      dueAt: new Date(Date.now() + 3600_000).toISOString(),
      assignedToUserId: pigWorker.userId,
      requiresApproval: false,
    });
    const subRes = await submitTask(pigWorker, doneTask.id, { outcome: 'completed', notes: 'OK' });
    expect(subRes.status).toBe('approved');
    await expect(updateTask(owner, doneTask.id, { title: 'Modif interdite' })).rejects.toMatchObject({
      code: 'TASK_LOCKED',
    });
    await expect(deleteOrCancelTask(owner, doneTask.id)).rejects.toMatchObject({
      code: 'TASK_COMPLETED_IMMUTABLE',
    });
  });
});
