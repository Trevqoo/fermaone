import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  createAnimalLot,
  updateAnimalLot,
  splitLotIntoSubgroup,
  createMovementRequest,
  confirmMovement,
  cancelMovement,
  correctConfirmedMovement,
  isolateAnimals,
  recoverIsolation,
  recordMortality,
  getSpeciesUniversesOverview,
  listLotWeights,
  recordLotWeight,
} from '@/domain/livestock/service';
import {
  createHealthCase,
  createHealthSchedule,
  approveHealthSchedule,
  administerTreatment,
  listHealthOverview,
} from '@/domain/health/service';
import { ApiError } from '@/lib/auth/session';
import { createOrUpdateBuilding, upsertLifecyclePhase } from '@/domain/farms/service';
import { listLots } from '@/domain/livestock/service';

describe('Phase 2 — Livestock Reconciliation, Smart Movements, Isolation, Mortality & Health', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('reconciles 100-pig split (80 growth, 15 observation, 3 isolation, 2 deaths = 98 live, zero double counting)', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      const b1 = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-POR-1' AND organization_id = $1`, [owner.organizationId]);
      const b2 = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-POR-2' AND organization_id = $1`, [owner.organizationId]);
      const bIso = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-ISO-1' AND organization_id = $1`, [owner.organizationId]);
      return {
        pigSpeciesId: sp.rows[0].id,
        bPor1Id: b1.rows[0].id,
        bPor2Id: b2.rows[0].id,
        bIsoId: bIso.rows[0].id,
      };
    });

    // Trying to place 100 new pigs into BAT-POR-1 (100/150) exceeds capacity
    await expect(
      createAnimalLot(owner, {
        farmId: harness.seed.farmAId,
        speciesId: refs.pigSpeciesId,
        buildingId: refs.bPor1Id,
        code: 'POR-OVERCAP',
        name: 'Over capacity',
        trackingMode: 'group',
        livingCount: 100,
      }),
    ).rejects.toThrowError(ApiError);

    const bTest = await createOrUpdateBuilding(owner, {
      farmId: harness.seed.farmAId,
      code: 'BAT-POR-TEST',
      name: 'Porcherie Test C',
      compatibleSpeciesCodes: ['pig'],
      maxCapacity: 150,
    });

    // Create new 100-pig lot with male/female/unknown and unknown age
    const created = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      buildingId: bTest.id,
      code: 'POR-TEST-100',
      name: 'Lot Test 100 Porcs',
      trackingMode: 'group',
      livingCount: 100,
      maleCount: 40,
      femaleCount: 50,
      unknownSexCount: 10,
      ageUnknown: true,
    });

    // Edit age later with audit
    await updateAnimalLot(owner, created.id, {
      approximateAgeDays: 45,
      ageUnknown: false,
      reason: 'Âge estimé vérifié',
    });

    // 1) Move 80 pigs to BAT-POR-2
    const mv = await createMovementRequest(owner, {
      sourceLotId: created.id,
      destinationBuildingId: refs.bPor2Id,
      plannedQty: 80,
      movementType: 'phase_transition',
    });
    const conf = await confirmMovement(owner, mv.id, {
      departedQty: 80,
      arrivedQty: 80,
      destinationSubgroupName: 'Porcs Test Croissance (80)',
    });
    expect(conf.discrepancyQty).toBe(0);

    // Remaining in POR-TEST-100 = 20. Split 15 into observation subgroup
    await splitLotIntoSubgroup(owner, created.id, {
      subgroupName: 'Observation 15',
      quantity: 15,
      destinationBuildingId: refs.bPor1Id,
    });

    // Remaining = 5. Isolate 3 into BAT-ISO-1
    const iso = await isolateAnimals(owner, created.id, {
      quantity: 3,
      isolationBuildingId: refs.bIsoId,
      reason: 'Toux légère',
    });

    // Remaining = 2. Record 2 deaths
    await recordMortality(owner, created.id, {
      quantity: 2,
      cause: 'Faiblesse post-sevrage',
    });

    // Check total living across entire family tree = 80 + 15 + 3 + 0 = 98!
    const familySum = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ total: string }>(
        `SELECT COALESCE(SUM(living_count), 0) AS total
         FROM animal_lots
         WHERE organization_id = $1 AND (id = $2 OR root_lot_id = $2)`,
        [owner.organizationId, created.id],
      );
      return Number(r.rows[0].total);
    });
    expect(familySum).toBe(98);

    // Recover the 3 isolated pigs into the 80-pig growth subgroup
    await recoverIsolation(owner, iso.isolationRecordId, {
      destinationLotId: conf.destinationLotId!,
      recoveryNotes: 'Guérison complète vérifiée',
    });

    const familyAfterRecover = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ total: string }>(
        `SELECT COALESCE(SUM(living_count), 0) AS total
         FROM animal_lots
         WHERE organization_id = $1 AND (id = $2 OR root_lot_id = $2)`,
        [owner.organizationId, created.id],
      );
      return Number(r.rows[0].total);
    });
    expect(familyAfterRecover).toBe(98);

    // Verify species universe reflects accurate non-duplicated totals
    const universes = await getSpeciesUniversesOverview(owner, harness.seed.farmAId);
    const pigU = universes.find((u) => u.code === 'pig')!;
    // Seeded POR-001 (100) + POR-002 (48) + our 98 = 246
    expect(pigU.livingCount).toBe(246);
  });

  it('blocks incompatible poultry building for pigs, prevents double individual death, and handles discrepancy + correction', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const bVol = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-VOL-1' AND organization_id = $1`, [owner.organizationId]);
      const bPor2 = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-POR-2' AND organization_id = $1`, [owner.organizationId]);
      const bov = await tx.client.query<{ id: string; lot_id: string }>(`SELECT id, lot_id FROM individual_animals WHERE tag_number = 'BOV-TAG-001' AND organization_id = $1`, [owner.organizationId]);
      return {
        bVolId: bVol.rows[0].id,
        bPor2Id: bPor2.rows[0].id,
        bovId: bov.rows[0].id,
        bovLotId: bov.rows[0].lot_id,
      };
    });

    // Reject moving pigs to poultry building
    await expect(
      createMovementRequest(owner, {
        sourceLotId: harness.seed.lotPor001Id,
        destinationBuildingId: refs.bVolId,
        plannedQty: 10,
      }),
    ).rejects.toThrowError(ApiError);

    // Prevent double death on identified animal
    await recordMortality(owner, refs.bovLotId, {
      quantity: 1,
      individualAnimalId: refs.bovId,
      cause: 'Accident',
    });
    await expect(
      recordMortality(owner, refs.bovLotId, {
        quantity: 1,
        individualAnimalId: refs.bovId,
        cause: 'Duplicate attempt',
      }),
    ).rejects.toThrowError(ApiError);

    // Plan and cancel movement
    const mvCancel = await createMovementRequest(owner, {
      sourceLotId: harness.seed.lotPor001Id,
      destinationBuildingId: refs.bPor2Id,
      plannedQty: 5,
    });
    await cancelMovement(owner, mvCancel.id, 'Annulation test');

    // Discrepancy on movement does not mark animal dead, and can be audited-corrected
    const mvDisc = await createMovementRequest(owner, {
      sourceLotId: harness.seed.lotPor001Id,
      destinationBuildingId: refs.bPor2Id,
      plannedQty: 10,
    });
    const resDisc = await confirmMovement(owner, mvDisc.id, {
      departedQty: 10,
      arrivedQty: 9,
      discrepancyReason: '1 animal égaré à rechercher dans le couloir',
      destinationSubgroupName: 'Transfert 9 porcs',
    });
    expect(resDisc.discrepancyQty).toBe(1);

    await correctConfirmedMovement(owner, mvDisc.id, 'Correction test');
  });

  it('enforces vet approval, partial treatment coverage (20/100 != completed), withdrawal period, and worker species scope', async () => {
    const vet = await harness.authAs('vet@soleildor.demo');
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);
    const poultryWorker = await harness.authAs(harness.seed.poultryWorkerEmail);

    const sched = await createHealthSchedule(vet, {
      lotId: harness.seed.lotPor001Id,
      title: 'Traitement test partiel [DÉMO]',
      actionType: 'treatment',
      plannedCount: 100,
      scheduledFor: new Date().toISOString(),
      requiresVetApproval: true,
    });

    // Cannot administer before vet approval by ordinary worker
    await expect(
      administerTreatment(pigWorker, {
        healthScheduleId: sched.id,
        lotId: harness.seed.lotPor001Id,
        treatedCount: 20,
      }),
    ).rejects.toThrowError(ApiError);

    await approveHealthSchedule(vet, sched.id);

    // Partial treatment of 20 out of 100 leaves status = partially_completed + sets withdrawal
    const adm = await administerTreatment(pigWorker, {
      healthScheduleId: sched.id,
      lotId: harness.seed.lotPor001Id,
      treatedCount: 20,
      withdrawalDays: 14,
      outcomeNote: '20 animaux traités sur 100',
    });
    expect(adm.scheduleStatusAfter).toBe('partially_completed');
    expect(adm.withdrawalUntil).not.toBeNull();

    // Poultry worker must NOT see pig health schedules!
    const poultryHealth = await listHealthOverview(poultryWorker, harness.seed.farmAId);
    expect(poultryHealth.schedules.some((s: Record<string, unknown>) => s.lot_id === harness.seed.lotPor001Id)).toBe(
      false,
    );

    // Scheduling a pig health protocol on poultry lot VOL-001 must fail with PROTOCOL_SPECIES_MISMATCH
    const pigProtoId = await withTenantTransaction(vet.organizationId, vet.userId, async (tx) => {
      const r = await tx.client.query<{ id: string }>(
        `SELECT hp.id
         FROM health_protocols hp
         JOIN species s ON s.id = hp.species_id
         WHERE hp.organization_id = $1 AND s.code = 'pig'
         LIMIT 1`,
        [vet.organizationId],
      );
      return r.rows[0].id;
    });
    await expect(
      createHealthSchedule(vet, {
        lotId: harness.seed.lotVol001Id,
        protocolId: pigProtoId,
        title: 'Protocole Porc sur Volaille Interdit',
        actionType: 'vaccination',
        scheduledFor: new Date().toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'PROTOCOL_SPECIES_MISMATCH' });
  });

  it('tracks sample lot weights, computes real ADG & FCR without fabricating data, and attaches photo evidence to health cases', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      const prod = await tx.client.query<{ id: string }>(`SELECT id FROM stock_products WHERE sku = 'ALIM-PORC-01' AND organization_id = $1`, [owner.organizationId]);
      const up = await tx.client.query<{ id: string }>(
        `INSERT INTO uploaded_files (organization_id, uploaded_by_user_id, filename, mime_type, size_bytes, storage_path, sha256)
         VALUES ($1, $2, 'preuve-test.jpg', 'image/jpeg', 1200, 'test/preuve-test.jpg', 'abc123')
         RETURNING id`,
        [owner.organizationId, owner.userId],
      );
      return {
        pigSpeciesId: sp.rows[0].id,
        pigFeedProductId: prod.rows[0].id,
        uploadedPhotoId: up.rows[0].id,
      };
    });

    const wLot = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      code: 'POR-PESEE-01',
      name: 'Lot Pesée Contrôle',
      trackingMode: 'group',
      livingCount: 20,
    });

    // 1) With only 1 weight measurement, ADG and FCR MUST remain null (insufficient data)
    const t0 = new Date(Date.now() - 10 * 86400_000);
    const t1 = new Date();
    await recordLotWeight(owner, wLot.id, {
      averageWeightG: 20000,
      sampleSize: 10,
      measuredAt: t0.toISOString(),
      notes: 'Pesée initiale',
    });

    const afterFirst = await listLotWeights(owner, wLot.id);
    expect(afterFirst.metrics.latestAverageWeightKg).toBe(20);
    expect(afterFirst.metrics.adgGramsPerDay).toBeNull();
    expect(afterFirst.metrics.fcr).toBeNull();

    // 2) Add feeding log inside window + 2nd weight 10 days later (+6000g/animal => ADG 600 g/day)
    await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      await tx.client.query(
        `INSERT INTO feeding_logs (
           organization_id, farm_id, lot_id, product_id, planned_qty, actual_qty, unit, cost_minor, currency, distributed_at, distributed_by_user_id
         ) VALUES ($1, $2, $3, $4, 300, 300, 'kg', 100000, 'XOF', $5, $6)`,
        [owner.organizationId, harness.seed.farmAId, wLot.id, refs.pigFeedProductId, new Date(t0.getTime() + 5 * 86400_000), owner.userId],
      );
    });

    await recordLotWeight(owner, wLot.id, {
      averageWeightG: 26000,
      sampleSize: 10,
      minWeightG: 24000,
      maxWeightG: 28000,
      measuredAt: t1.toISOString(),
      notes: 'Pesée J+10',
    });

    // Total gain across 20 animals = 6 kg/animal * 20 = 120 kg; Feed = 300 kg => FCR = 2.50
    const afterSecond = await listLotWeights(owner, wLot.id);
    expect(afterSecond.metrics.latestAverageWeightKg).toBe(26);
    expect(afterSecond.metrics.adgGramsPerDay).toBeGreaterThanOrEqual(599);
    expect(afterSecond.metrics.adgGramsPerDay).toBeLessThanOrEqual(601);
    expect(afterSecond.metrics.fcr).toBe(2.5);

    const lotRow = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ average_weight_g: number }>(`SELECT average_weight_g FROM animal_lots WHERE id = $1`, [wLot.id]);
      return r.rows[0];
    });
    expect(lotRow.average_weight_g).toBe(26000);

    // 3) Health case rejects missing photoFileId and persists valid photoFileId
    await expect(
      createHealthCase(owner, {
        lotId: wLot.id,
        title: 'Boiterie invalide',
        symptoms: 'Photo inexistante',
        affectedCount: 1,
        photoFileId: '00000000-0000-0000-0000-000000000999',
      }),
    ).rejects.toMatchObject({ code: 'FILE_NOT_FOUND' });

    const createdCase = await createHealthCase(owner, {
      lotId: wLot.id,
      title: 'Blessure patte arrière',
      symptoms: 'Légère boiterie observée',
      affectedCount: 2,
      photoFileId: refs.uploadedPhotoId,
    });
    const healthData = await listHealthOverview(owner, harness.seed.farmAId);
    const matchedCase = healthData.cases.find((c: Record<string, unknown>) => c.id === createdCase.id);
    expect(matchedCase?.photo_file_id).toBe(refs.uploadedPhotoId);
  });

  it('auto-selects phase from dynamic birthDate age, hides restricted stages from basic employees, and supports same-building phase transitions', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const sp = await tx.client.query<{ id: string }>(`SELECT id FROM species WHERE code = 'pig' AND organization_id = $1`, [owner.organizationId]);
      const b2 = await tx.client.query<{ id: string }>(`SELECT id FROM buildings WHERE code = 'BAT-POR-2' AND organization_id = $1`, [owner.organizationId]);
      const growthPh = await tx.client.query<{ id: string }>(`SELECT id FROM lifecycle_phases WHERE species_id = $1 AND code = 'growth'`, [sp.rows[0].id]);
      return {
        pigSpeciesId: sp.rows[0].id,
        bPor2Id: b2.rows[0].id,
        growthPhaseId: growthPh.rows[0].id,
      };
    });

    // 80 days ago -> dynamically matches 'growth' (70-120 d) automatically
    const eightyDaysAgo = new Date(Date.now() - 80 * 86400_000).toISOString().slice(0, 10);
    const autoLot = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      buildingId: refs.bPor2Id,
      code: 'POR-DYN-01',
      name: 'Lot Âge Auto',
      trackingMode: 'group',
      livingCount: 12,
      birthDate: eightyDaysAgo,
    });

    const ownerLots = await listLots(owner, { farmId: harness.seed.farmAId, speciesCode: 'pig' });
    const foundAuto = ownerLots.find((l) => l.id === autoLot.id);
    expect(foundAuto?.lifecycle_phase_id).toBe(refs.growthPhaseId);
    expect(Number(foundAuto?.current_age_days)).toBeGreaterThanOrEqual(79);

    // Same-building phase transition succeeds without false capacity error even if moving back to same building
    const mv = await createMovementRequest(owner, {
      sourceLotId: autoLot.id,
      destinationBuildingId: refs.bPor2Id,
      destinationPhaseId: refs.growthPhaseId,
      movementType: 'phase_transition',
      plannedQty: 12,
    });
    const conf = await confirmMovement(owner, mv.id, { departedQty: 12, arrivedQty: 12 });
    expect(conf.confirmed).toBe(true);

    // Create a protected/restricted stage and move a separate lot into it -> hidden from pigWorker, visible to owner!
    const secretStage = await upsertLifecyclePhase(owner, {
      speciesId: refs.pigSpeciesId,
      code: 'elite_secret',
      nameFr: 'Reproducteurs réservés',
      nameEn: 'Protected Breeders',
      sortOrder: 9,
      minAgeDays: 180,
      isRestricted: true,
    });

    const secretLot = await createAnimalLot(owner, {
      farmId: harness.seed.farmAId,
      speciesId: refs.pigSpeciesId,
      lifecyclePhaseId: secretStage.id,
      code: 'POR-SEC-01',
      name: 'Lot Confidentiel',
      trackingMode: 'group',
      livingCount: 4,
      approximateAgeDays: 220,
    });

    const ownerVisible = await listLots(owner, { farmId: harness.seed.farmAId, speciesCode: 'pig' });
    const workerVisible = await listLots(pigWorker, { farmId: harness.seed.farmAId, speciesCode: 'pig' });
    expect(ownerVisible.some((l) => l.id === secretLot.id)).toBe(true);
    expect(workerVisible.some((l) => l.id === secretLot.id)).toBe(false);
  });
});
