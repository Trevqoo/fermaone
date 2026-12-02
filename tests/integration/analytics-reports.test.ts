import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { getDashboardAnalytics, createGoal, updateGoal, deleteGoal } from '@/domain/analytics/service';
import { createCustomSpecies, listSpeciesCatalog, updateSpecies } from '@/domain/farms/service';
import { getSpeciesUniversesOverview } from '@/domain/livestock/service';
import { updateProduct } from '@/domain/inventory/service';
import { createCustomer, updateCustomer, recordExpense, updateExpense, deleteExpense } from '@/domain/commerce/service';
import { exportReportFile, REPORT_TYPES } from '@/domain/analytics/exports';
import { loginWithEmailPassword, registerOrganizationAndOwner } from '@/domain/identity/service';
import { completeGuidedOnboarding } from '@/domain/onboarding/service';
import { listVaccinationPlanSteps } from '@/domain/health/service';
import { resolveAuthFromToken, ApiError } from '@/lib/auth/session';

describe('Phase 6 — Analytics Dashboard, Missing-Data Safeguards & 11 Permissioned Exports', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness?.cleanup();
  });

  it('computes accurate KPIs for Owner, hides finance from employees, and returns null (insufficient data) on empty orgs', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const ownerDash = await getDashboardAnalytics(owner, { farmId: harness.seed.farmAId });
    expect(ownerDash.kpis.totalLiving).toBe(492); // 100 + 48 + 200 + 120 + 24
    expect(ownerDash.kpis.survivalRatePct).toBe(100);
    expect(ownerDash.financial).not.toBeNull();
    expect(ownerDash.onboardingChecklist.hasBuildings).toBe(true);
    expect(ownerDash.onboardingChecklist.hasLots).toBe(true);
    expect(ownerDash.onboardingChecklist.hasTeamMembers).toBe(true);
    expect(Array.isArray(ownerDash.recentActivity)).toBe(true);
    expect(Array.isArray(ownerDash.morningActions.tasksToApprove)).toBe(true);

    const workerDash = await getDashboardAnalytics(pigWorker, { farmId: harness.seed.farmAId });
    expect(workerDash.financial).toBeNull();
    // Scoped pig worker only sees pig species in living animals (100 + 48 = 148)
    expect(workerDash.kpis.totalLiving).toBe(148);

    // Brand new empty organization -> survivalRatePct & taskCompletionRatePct must be null, never fabricated 0%
    const emptyOrg = await registerOrganizationAndOwner({
      email: 'empty@ferma.test',
      password: 'Password123!',
      fullName: 'Test Empty',
      organizationName: 'Ferme Vide Test',
      farmName: 'Site 1',
      country: 'CI',
      currency: 'XOF',
      language: 'fr',
      timezone: 'Africa/Abidjan',
    });
    const emptyCtx = (await resolveAuthFromToken(emptyOrg.token))!;
    const emptyDash = await getDashboardAnalytics(emptyCtx);
    expect(emptyDash.kpis.totalLiving).toBe(0);
    expect(emptyDash.kpis.survivalRatePct).toBeNull();
    expect(emptyDash.kpis.taskCompletionRatePct).toBeNull();
    expect(emptyDash.onboardingChecklist.hasLots).toBe(false);
    expect(emptyDash.onboardingChecklist.hasTeamMembers).toBe(false);
  });

  it('exports all 11 report types in PDF, XLSX, and CSV for Owner and blocks financial reports for non-finance staff', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const stockMgr = await harness.authAs('stock@soleildor.demo');

    for (const rType of REPORT_TYPES) {
      const pdf = await exportReportFile(owner, rType, 'pdf', harness.seed.farmAId);
      expect(pdf.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');

      const xlsx = await exportReportFile(owner, rType, 'xlsx', harness.seed.farmAId);
      expect(xlsx.buffer.byteLength).toBeGreaterThan(1000);

      const csv = await exportReportFile(owner, rType, 'csv', harness.seed.farmAId);
      expect(csv.buffer.toString('utf8').startsWith('\uFEFF')).toBe(true);
    }

    // Stock manager CAN export stock report, CANNOT export financial or profitability reports
    const stockExport = await exportReportFile(stockMgr, 'stock', 'csv', harness.seed.farmAId);
    expect(stockExport.buffer.byteLength).toBeGreaterThan(20);

    await expect(exportReportFile(stockMgr, 'financial', 'pdf', harness.seed.farmAId)).rejects.toThrowError(ApiError);
    await expect(exportReportFile(stockMgr, 'profitability', 'xlsx', harness.seed.farmAId)).rejects.toThrowError(
      ApiError,
    );
  });

  it('provisions a complete multi-species professional universe during guided onboarding with zero demo pollution', async () => {
    const reg = await registerOrganizationAndOwner({
      email: 'launch.client@ferma.test',
      password: 'LaunchPassword2026!',
      fullName: 'Amadou Koné',
      organizationName: 'Domaine Agricole Ivoire Pro',
      farmName: 'Site Principal Yamoussoukro',
      country: 'CI',
      currency: 'XOF',
      language: 'fr',
      timezone: 'Africa/Abidjan',
    });

    const ownerCtx = (await resolveAuthFromToken(reg.token))!;
    expect(ownerCtx.organizationId).toBe(reg.organizationId);

    const onboardRes = await completeGuidedOnboarding(ownerCtx, {
      organizationName: 'Domaine Agricole Ivoire Pro',
      farmName: 'Site Principal Yamoussoukro',
      country: 'CI',
      currency: 'XOF',
      language: 'fr',
      timezone: 'Africa/Abidjan',
      speciesCodes: ['pig', 'poultry'],
      buildings: [
        { name: 'Porcherie A', speciesCode: 'pig', capacity: 150 },
        { name: 'Poulailler A', speciesCode: 'poultry', capacity: 300 },
      ],
      includeIsolationZone: true,
      enableStarterVaccinePlan: true,
      firstLot: {
        enabled: true,
        speciesCode: 'pig',
        name: 'Porcs Lot Initial',
        animalCount: 50,
        ageDays: 25,
      },
      starterFeed: {
        enabled: true,
        feedName: 'Aliment Porc Post-Sevrage',
        dailyFeedPerAnimalKg: 1.5,
        initialStockKg: 500,
      },
      firstEmployee: {
        enabled: true,
        fullName: 'Kouassi Jean',
        username: 'kouassi.ivoirepro',
        password: 'WorkerPassword2026!',
        speciesCodes: ['pig'],
      },
    });

    expect(onboardRes.completed).toBe(true);
    expect(onboardRes.createdBuildingIds.length).toBe(2);
    expect(onboardRes.createdIsolationBuildingId).toBeTruthy();
    expect(onboardRes.createdLotId).toBeTruthy();
    expect(onboardRes.createdProgramId).toBeTruthy();
    expect(onboardRes.createdProductId).toBeTruthy();
    expect(onboardRes.createdVaccineStepsCount).toBeGreaterThanOrEqual(5);
    expect(onboardRes.createdEmployee?.username).toBe('kouassi.ivoirepro');

    // Verify all vaccination steps are non-demo (is_demo_example = FALSE)
    const vacSteps = await listVaccinationPlanSteps(ownerCtx);
    expect(vacSteps.length).toBeGreaterThanOrEqual(5);
    expect(vacSteps.every((s) => s.is_demo_example === false)).toBe(true);

    // Verify ONLY chosen species ('pig', 'poultry') are active (no unchosen cattle/sheep/goat/fish clutter!)
    const activeSpecies = await listSpeciesCatalog(ownerCtx);
    expect(activeSpecies.map((s) => s.code).sort()).toEqual(['pig', 'poultry']);
    const overview = await getSpeciesUniversesOverview(ownerCtx);
    expect(overview.map((u) => u.code).sort()).toEqual(['pig', 'poultry']);

    // Verify full catalog with includeInactive=true still exposes hidden species for 1-click activation
    const allSpecies = await listSpeciesCatalog(ownerCtx, { includeInactive: true });
    expect(allSpecies.length).toBeGreaterThanOrEqual(6);
    const pigSp = allSpecies.find((s) => s.code === 'pig')!;
    const poultrySp = allSpecies.find((s) => s.code === 'poultry')!;
    const fishSp = allSpecies.find((s) => s.code === 'fish')!;

    // Cannot hide a species that still has living animals
    await expect(updateSpecies(ownerCtx, pigSp.id, { isActive: false })).rejects.toMatchObject({
      code: 'SPECIES_HAS_ACTIVE_ANIMALS',
    });

    // Can hide empty species (poultry), activate another (fish), and add a custom species (Lapins)
    await updateSpecies(ownerCtx, poultrySp.id, { isActive: false });
    await updateSpecies(ownerCtx, fishSp.id, { isActive: true });
    const customSp = await createCustomSpecies(ownerCtx, {
      code: 'lapins',
      nameFr: 'Lapins',
      nameEn: 'Rabbits',
    });
    expect(customSp.code).toBe('lapins');
    const updatedActive = await listSpeciesCatalog(ownerCtx);
    expect(updatedActive.map((s) => s.code).sort()).toEqual(['fish', 'lapins', 'pig']);

    // Verify full editability for Products, Customers, Expenses & Goals
    if (onboardRes.createdProductId) {
      const pUpd = await updateProduct(ownerCtx, onboardRes.createdProductId, {
        name: 'Aliment Porc Post-Sevrage Pro',
        minThreshold: 80,
      });
      expect(pUpd.updated).toBe(true);
    }
    const cust = await createCustomer(ownerCtx, { name: 'Marché Central', phone: '+22507000001' });
    const custUpd = await updateCustomer(ownerCtx, cust.id, {
      name: 'Marché Central Abidjan',
      email: 'achats@marche.ci',
    });
    expect(custUpd.updated).toBe(true);

    const exp = await recordExpense(ownerCtx, {
      farmId: ownerCtx.activeFarmId!,
      category: 'utilities',
      description: 'Facture eau ferme',
      amountMinor: 25000,
    });
    expect((await updateExpense(ownerCtx, exp.id, { amountMinor: 30000 })).updated).toBe(true);
    expect((await deleteExpense(ownerCtx, exp.id)).deleted).toBe(true);

    const goal = await createGoal(ownerCtx, {
      farmId: ownerCtx.activeFarmId!,
      metricKey: 'survival_rate',
      title: 'Objectif survie 98%',
      targetValue: 98,
      unit: '%',
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    });
    expect((await updateGoal(ownerCtx, goal.id, { targetValue: 99 })).updated).toBe(true);
    expect((await deleteGoal(ownerCtx, goal.id)).deleted).toBe(true);

    // Verify owner dashboard reflects structured professional universe without fake demo metrics
    const dash = await getDashboardAnalytics(ownerCtx);
    expect(dash.kpis.totalLiving).toBe(50);
    expect(dash.onboardingChecklist.hasBuildings).toBe(true);
    expect(dash.onboardingChecklist.hasLots).toBe(true);
    expect(dash.onboardingChecklist.hasProgramsOrVaccines).toBe(true);
    expect(dash.onboardingChecklist.hasTeamMembers).toBe(true);

    // Verify newly created field employee can log in with username + password (no email) and has scoped access
    const workerLogin = await loginWithEmailPassword({
      identifier: 'kouassi.ivoirepro',
      password: 'WorkerPassword2026!',
    });
    expect(workerLogin.mfaRequired).toBe(false);
    if (!workerLogin.mfaRequired) {
      expect(workerLogin.roleCode).toBe('employee');
      const workerCtx = (await resolveAuthFromToken(workerLogin.token))!;
      const workerDash = await getDashboardAnalytics(workerCtx);
      expect(workerDash.financial).toBeNull();
      expect(workerDash.kpis.totalLiving).toBe(50);
    }
  });
});
