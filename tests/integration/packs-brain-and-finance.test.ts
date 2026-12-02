import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  addIndividualAnimal,
  confirmMovement,
  createAnimalLot,
  createMovementRequest,
  getLotDetail,
  listLotWeights,
  recordBirth,
  recordMating,
  recordMortality,
  updateAnimalLot,
} from '@/domain/livestock/service';
import { lookupQrCode } from '@/domain/inventory/service';
import { approveTaskSubmission, reportMaintenanceIssue, submitTask } from '@/domain/tasks/service';
import {
  administerTreatment,
  approveHealthSchedule,
  createHealthCase,
  createHealthProtocol,
  createHealthSchedule,
  resolveHealthCase,
  upsertVaccinationPlanStep,
} from '@/domain/health/service';
import { assignProgramToLot, createProgram } from '@/domain/programs/service';
import { createOrUpdateBuilding } from '@/domain/farms/service';
import { getFinancialSummary, listExpenses, recordExpense } from '@/domain/commerce/service';
import { buildReportDataset } from '@/domain/analytics/exports';
import { runSchedulerPassForOrg } from '@/domain/tasks/scheduler';
import { ApiError } from '@/lib/auth/session';

describe('Packs 1-4 — Intelligent Livestock Brain, Age Vaccines, Dynamic Rations & Finance Filtering', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('supports sex-split movements, lot merges with reconciliation, biosecurity guards, and case resolution', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      return { pigSpeciesId: sp.rows[0].id };
    });

    const b1 = await createOrUpdateBuilding(owner, {
      farmId: harness.seed.farmAId,
      code: 'BAT-P4-A',
      name: 'Porcherie Pack 4 A',
      compatibleSpeciesCodes: ['pig'],
      maxCapacity: 200,
    });
    const b2 = await createOrUpdateBuilding(owner, {
      farmId: harness.seed.farmAId,
      code: 'BAT-P4-B',
      name: 'Porcherie Pack 4 B',
      compatibleSpeciesCodes: ['pig'],
      maxCapacity: 200,
    });

    const lotA = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      buildingId: b1.id,
      code: 'P4-LOT-A',
      name: 'Lot A Mixte',
      trackingMode: 'group',
      livingCount: 30,
      maleCount: 12,
      femaleCount: 18,
      unknownSexCount: 0,
      approximateAgeDays: 40,
    });

    const lotB = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      buildingId: b2.id,
      code: 'P4-LOT-B',
      name: 'Lot B Accueil',
      trackingMode: 'group',
      livingCount: 10,
      maleCount: 4,
      femaleCount: 6,
      unknownSexCount: 0,
      approximateAgeDays: 42,
    });

    // 1. Biosecurity guard: open a health case on lotA -> normal movement must throw 409 HEALTH_RISK_ACK_REQUIRED
    const hc = await createHealthCase(owner, {
      lotId: lotA.id,
      title: 'Toux légère lot A',
      symptoms: 'Toux sèche',
      affectedCount: 2,
    });

    await expect(
      createMovementRequest(owner, {
        sourceLotId: lotA.id,
        destinationBuildingId: b2.id,
        plannedQty: 12,
        movementType: 'split',
      }),
    ).rejects.toThrowError(ApiError);

    // Explicitly acknowledging health risk allows moving only the 12 males to a new subgroup
    const mvSex = await createMovementRequest(owner, {
      sourceLotId: lotA.id,
      destinationBuildingId: b2.id,
      plannedQty: 12,
      movementType: 'split',
      acknowledgeHealthRisk: true,
    });
    expect(mvSex.healthWarning).toBe(true);

    const confSex = await confirmMovement(owner, mvSex.id, {
      departedQty: 12,
      arrivedQty: 12,
      sexSplit: { maleQty: 12, femaleQty: 0, unknownSexQty: 0 },
      destinationSubgroupName: 'P4 Mâles',
    });
    expect(confSex.destinationLotId).toBeTruthy();

    const detailAfterSexSplit = await getLotDetail(owner, lotA.id);
    expect(Number(detailAfterSexSplit.lot.living_count)).toBe(18);
    expect(Number(detailAfterSexSplit.lot.male_count)).toBe(0);
    expect(Number(detailAfterSexSplit.lot.female_count)).toBe(18);

    // 2. Resolving the health case resets lotA health_status back to 'healthy'
    const resCase = await resolveHealthCase(owner, hc.id, { resolutionNote: 'Guérison confirmée' });
    expect(resCase.status).toBe('recovered');
    expect(resCase.lotResetToHealthy).toBe(true);

    const detailHealed = await getLotDetail(owner, lotA.id);
    expect(detailHealed.lot.health_status).toBe('healthy');

    // 3. Merge all remaining 18 females of lotA into lotB -> lotB has 28 (4M + 24F) and lotA is closed
    const mvMerge = await createMovementRequest(owner, {
      sourceLotId: lotA.id,
      destinationLotId: lotB.id,
      plannedQty: 18,
      movementType: 'transfer',
    });
    const confMerge = await confirmMovement(owner, mvMerge.id, {
      departedQty: 18,
      arrivedQty: 18,
    });
    expect(confMerge.mergedIntoExisting).toBe(true);

    const mergedDetail = await getLotDetail(owner, lotB.id);
    expect(Number(mergedDetail.lot.living_count)).toBe(28);
    expect(Number(mergedDetail.lot.male_count)).toBe(4);
    expect(Number(mergedDetail.lot.female_count)).toBe(24);
  });

  it('auto-creates tasks+reminders for health schedules, syncs/reschedules age-milestone plans, and schedules boosters', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'poultry' AND organization_id = $1`, [owner.organizationId]);
      const b = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-VOL-1' AND organization_id = $1`, [owner.organizationId]);
      return { poultrySpeciesId: sp.rows[0].id, bVolId: b.rows[0].id };
    });

    // Configure an age-milestone step at J+10 for poultry
    await upsertVaccinationPlanStep(owner, {
      speciesId: refs.poultrySpeciesId,
      nameFr: 'Vaccin Test J+10',
      actionType: 'vaccination',
      ageDay: 10,
      requiresVetApproval: false,
    });

    // Create a 5-day-old poultry lot -> should auto-generate the J+10 schedule (+task + 3 reminders)
    const lot = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.poultrySpeciesId,
      buildingId: refs.bVolId,
      code: 'VOL-VPLAN-1',
      name: 'Poussins Plan Vaccinal',
      trackingMode: 'group',
      livingCount: 50,
      approximateAgeDays: 5,
    });

    const beforeResched = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const hs = await tx.client.query<{ id: string; scheduled_for: string }>(
        `SELECT id, scheduled_for FROM health_schedules WHERE lot_id = $1 AND title = 'Vaccin Test J+10'`,
        [lot.id],
      );
      const tasks = await tx.client.query<{ id: string }>(
        `SELECT id FROM scheduled_tasks WHERE health_schedule_id = $1`,
        [hs.rows[0]?.id],
      );
      const rems = await tx.client.query<{ id: string }>(
        `SELECT id FROM reminders WHERE task_id = $1`,
        [tasks.rows[0]?.id],
      );
      return { sched: hs.rows[0], taskCount: tasks.rows.length, remCount: rems.rows.length };
    });

    expect(beforeResched.sched).toBeTruthy();
    expect(beforeResched.taskCount).toBe(1);
    expect(beforeResched.remCount).toBe(3);

    // Correct lot age from 5d to 2d -> unadministered J+10 schedule must shift +3 days!
    const oldTime = new Date(beforeResched.sched.scheduled_for).getTime();
    await updateAnimalLot(owner, lot.id, { approximateAgeDays: 2, ageUnknown: false, reason: 'Correction âge' });

    const afterResched = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const hs = await tx.client.query<{ scheduled_for: string }>(
        `SELECT scheduled_for FROM health_schedules WHERE id = $1`,
        [beforeResched.sched.id],
      );
      return hs.rows[0];
    });
    const diffDays = Math.round((new Date(afterResched.scheduled_for).getTime() - oldTime) / 86400_000);
    expect(diffDays).toBe(3);

    // Manual health schedule with protocol interval_days -> administering with scheduleBooster=true creates booster!
    const proto = await createHealthProtocol(owner, {
      speciesId: refs.poultrySpeciesId,
      nameFr: 'Protocole Rappel 14j',
      protocolType: 'vaccination',
      intervalDays: 14,
      withdrawalDays: 5,
      requiresVetApproval: true,
    });
    const manualSched = await createHealthSchedule(owner, {
      lotId: lot.id,
      protocolId: proto.id,
      title: 'Vaccin Dose 1',
      actionType: 'vaccination',
      scheduledFor: new Date().toISOString(),
      requiresVetApproval: true,
    });
    expect(manualSched.taskId).toBeTruthy();
    await approveHealthSchedule(owner, manualSched.id);

    const adm = await administerTreatment(owner, {
      healthScheduleId: manualSched.id,
      lotId: lot.id,
      treatedCount: 50,
      scheduleBooster: true,
    });
    expect(adm.boosterScheduleId).toBeTruthy();
    expect(adm.withdrawalUntil).toBeTruthy();
  });

  it('dynamically recalculates future feeding rations after mortality, tracks gestation, and filters finance/reports by date', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      return { pigSpeciesId: sp.rows[0].id };
    });

    const b = await createOrUpdateBuilding(owner, {
      farmId: harness.seed.farmAId,
      code: 'BAT-P4-FEED',
      name: 'Porcherie Ration Dyn',
      compatibleSpeciesCodes: ['pig'],
      maxCapacity: 100,
    });

    const lot = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      buildingId: b.id,
      code: 'POR-DYN-20',
      name: 'Lot Ration Dynamique',
      trackingMode: 'group',
      livingCount: 20,
      maleCount: 10,
      femaleCount: 10,
      unknownSexCount: 0,
      approximateAgeDays: 60,
    });

    const prog = await createProgram(owner, {
      farmId: harness.seed.farmAId,
      category: 'feeding',
      speciesId: refs.pigSpeciesId,
      name: 'Engraissement 2kg/animal',
      rules: {
        activity: 'feeding',
        taskType: 'feeding',
        title: 'Ration 2kg',
        instructions: ['Distribuer 2 kg par animal'],
        quantityPerAnimal: 2,
        unit: 'kg',
        frequency: 'daily',
        horizonDays: 3,
      },
    });
    await assignProgramToLot(owner, prog.id, {
      lotId: lot.id,
      startDate: new Date(Date.now() + 86400_000).toISOString(),
    });

    // Record 5 deaths -> living_count drops 20 -> 15 -> future feeding tasks must drop from 40 kg to 30 kg!
    await recordMortality(owner, lot.id, { quantity: 5, cause: 'Test recalcul ration' });

    const futureQtys = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const res = await tx.client.query<{ planned_qty: string; animal_count_snapshot: number }>(
        `SELECT planned_qty, animal_count_snapshot FROM scheduled_tasks
         WHERE lot_id = $1 AND task_type = 'feeding' AND status = 'todo'`,
        [lot.id],
      );
      return res.rows;
    });
    expect(futureQtys.length).toBeGreaterThanOrEqual(2);
    expect(Number(futureQtys[0].planned_qty)).toBe(30);
    expect(futureQtys[0].animal_count_snapshot).toBe(15);

    // Mortality spike scheduler alert (>= max(3, 5%))
    const schedReport = await withTenantTransaction(owner.organizationId, owner.userId, (tx) =>
      runSchedulerPassForOrg(tx, owner.organizationId),
    );
    expect((schedReport.mortalityAlertsCreated || 0)).toBeGreaterThanOrEqual(1);

    // Individual female gestation: mating -> expectedBirthDate + birth -> offspring lot
    const sow = await addIndividualAnimal(owner, lot.id, {
      tagNumber: 'TRUIE-P4-01',
      name: 'Belle Truie',
      sex: 'female',
    });
    const mating = await recordMating(owner, lot.id, {
      individualAnimalId: sow.id,
      matingDate: '2026-01-01',
    });
    expect(mating.expectedBirthDate).toBe('2026-04-25');
    expect(mating.reminderTaskId).toBeTruthy();

    const birth = await recordBirth(owner, lot.id, {
      individualAnimalId: sow.id,
      birthDate: '2026-04-25',
      bornAlive: 9,
      stillborn: 1,
      maleCount: 4,
      femaleCount: 5,
      buildingId: b.id,
    });
    expect(birth.offspringLotId).toBeTruthy();

    // Finance period filter + expenses listing + Reports period filter
    await recordExpense(owner, {
      farmId: harness.seed.farmAId,
      category: 'utilities',
      description: 'Facture eau Pack 3',
      amountMinor: 12500,
    });
    const today = new Date().toISOString().slice(0, 10);
    const expsToday = await listExpenses(owner, { farmId: harness.seed.farmAId, from: today, to: today, category: 'utilities' });
    expect(expsToday.some((e) => String(e.description) === 'Facture eau Pack 3')).toBe(true);

    const finOld = await getFinancialSummary(owner, harness.seed.farmAId, { from: '2020-01-01', to: '2020-12-31' });
    expect(finOld.totalCostsMinor).toBe(0);

    const repPop = await buildReportDataset(owner, 'population', harness.seed.farmAId);
    expect(repPop.isSnapshot).toBe(true);
    const repFin = await buildReportDataset(owner, 'financial', harness.seed.farmAId, { from: '2020-01-01', to: '2020-12-31' });
    expect(repFin.isSnapshot).toBe(false);
  });

  it('prevents date drift/500 on targetSaleDate, resolves FO-BLD QR with scope, syncs health tasks, and isolates maintenance reports', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const worker = await harness.authAs(harness.seed.pigWorkerEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const por = await tx.client.query<{ id: string }>(
        `SELECT id FROM animal_lots WHERE code = 'POR-001' AND organization_id = $1`,
        [owner.organizationId],
      );
      return { por1Id: por.rows[0].id };
    });

    // 1. Target sale date returns exact ISO YYYY-MM-DD (no "Wed Jan 06" bug!) and accepts null cleanly
    await updateAnimalLot(owner, refs.por1Id, { targetWeightG: 100000, targetSaleDate: '2027-01-15' });
    const w1 = await listLotWeights(owner, refs.por1Id);
    expect(w1.metrics.targetSaleDate).toBe('2027-01-15');

    await updateAnimalLot(owner, refs.por1Id, { targetWeightG: 105000, targetSaleDate: null });
    const w2 = await listLotWeights(owner, refs.por1Id);
    expect(w2.metrics.targetSaleDate).toBeNull();
    expect(w2.metrics.targetWeightKg).toBe(105);

    // 2. Building Door Sheet QR prefix FO-BLD- resolves cleanly & includes active scoped lots
    const qrBld = await lookupQrCode(worker, 'FO-BLD-BAT-POR-1');
    expect(qrBld.kind).toBe('building');
    expect(Array.isArray(qrBld.lots)).toBe(true);
    expect((qrBld.lots as Array<Record<string, unknown>>).some((l) => l.code === 'POR-001')).toBe(true);

    // Pig worker must NOT be able to scan poultry lot VOL-001
    await expect(lookupQrCode(worker, 'VOL-001')).rejects.toThrow(ApiError);

    // 3. Maintenance issue from worker creates urgent maintenance task without changing lot health_status
    const beforeHealth = (await getLotDetail(owner, refs.por1Id)).lot.health_status;
    const maint = await reportMaintenanceIssue(worker, {
      lotId: refs.por1Id,
      title: 'Fuite abreuvoir',
      description: 'Joint percé sur la ligne B',
    });
    expect(maint.type).toBe('maintenance');
    const afterHealth = (await getLotDetail(owner, refs.por1Id)).lot.health_status;
    expect(afterHealth).toBe(beforeHealth);

    // 4. Approving a health-schedule-linked task synchronizes health_schedules to completed
    const hs = await createHealthSchedule(owner, {
      lotId: refs.por1Id,
      title: 'Vaccin Sync Tâche',
      actionType: 'vaccination',
      plannedCount: 20,
      scheduledFor: new Date().toISOString(),
      requiresVetApproval: false,
      assignedToUserId: worker.userId,
    });
    expect(hs.taskId).toBeTruthy();

    await submitTask(worker, hs.taskId!, { outcome: 'completed', actualQty: 20, notes: 'Effectué' });
    await approveTaskSubmission(owner, hs.taskId!, { decision: 'approve' });

    const schedAfter = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ status: string; treated_count: number }>(
        `SELECT status, treated_count FROM health_schedules WHERE id = $1`,
        [hs.id],
      );
      return r.rows[0];
    });
    expect(schedAfter.status).toBe('completed');
    expect(Number(schedAfter.treated_count)).toBe(20);
  });
});
