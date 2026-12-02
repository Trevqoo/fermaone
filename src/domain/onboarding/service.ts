import { withAuthTenantTx, type AuthContext, requirePermission } from '@/lib/auth/session';
import { createTeamMemberDirect, inviteTeamMember } from '@/domain/identity/service';
import { syncVaccinationPlanForLot } from '@/domain/health/service';
import { recordAudit } from '@/domain/identity/audit';

export interface GuidedOnboardingInput {
  organizationName?: string;
  farmName?: string;
  country?: string;
  currency?: string;
  language?: 'fr' | 'en';
  timezone?: string;
  speciesCodes?: string[];
  buildings?: Array<{
    name: string;
    speciesCode: string;
    capacity: number;
  }>;
  includeIsolationZone?: boolean;
  enableStarterVaccinePlan?: boolean;
  firstLot?: {
    enabled: boolean;
    speciesCode: string;
    name: string;
    animalCount: number;
    ageDays?: number | null;
  };
  starterFeed?: {
    enabled: boolean;
    feedName: string;
    dailyFeedPerAnimalKg: number;
    initialStockKg?: number;
  };
  firstEmployee?: {
    enabled: boolean;
    fullName: string;
    username: string;
    password: string;
    speciesCodes?: string[];
  };
  // Legacy flat fields (backward compatibility)
  speciesCode?: string;
  buildingName?: string;
  buildingCapacity?: number;
  lotName?: string;
  animalCount?: number;
  feedName?: string;
  dailyFeedPerAnimalKg?: number;
  inviteEmail?: string;
}

const STARTER_VACCINE_MILESTONES: Record<
  string,
  Array<{
    ageDay: number;
    actionType: 'vaccination' | 'treatment' | 'deworming' | 'checkup';
    nameFr: string;
    nameEn: string;
    withdrawalDays: number;
    notesFr: string;
    notesEn: string;
  }>
> = {
  pig: [
    {
      ageDay: 3,
      actionType: 'treatment',
      nameFr: 'Soin fer & contrôle porcelets (J+3)',
      nameEn: 'Iron supplementation & piglet check (D+3)',
      withdrawalDays: 0,
      notesFr: 'Jalon préventif initial — adapter selon le protocole de votre vétérinaire.',
      notesEn: 'Starter preventive milestone — adjust according to your veterinarian protocol.',
    },
    {
      ageDay: 28,
      actionType: 'vaccination',
      nameFr: 'Vaccination & contrôle post-sevrage (J+28)',
      nameEn: 'Post-weaning vaccination & checkup (D+28)',
      withdrawalDays: 14,
      notesFr: 'Rappel post-sevrage à valider avec votre vétérinaire.',
      notesEn: 'Post-weaning booster to validate with your veterinarian.',
    },
    {
      ageDay: 60,
      actionType: 'deworming',
      nameFr: 'Déparasitage & suivi croissance (J+60)',
      nameEn: 'Grower deworming & health check (D+60)',
      withdrawalDays: 14,
      notesFr: 'Contrôle parasitaire à l’entrée en phase croissance.',
      notesEn: 'Parasite control upon entering growth stage.',
    },
  ],
  poultry: [
    {
      ageDay: 1,
      actionType: 'checkup',
      nameFr: 'Contrôle démarrage poussinière & vitamines (J+1)',
      nameEn: 'Brooding start check & vitamins (D+1)',
      withdrawalDays: 0,
      notesFr: 'Vérifier température, abreuvement et vitalité du lot.',
      notesEn: 'Check temperature, water intake, and flock vitality.',
    },
    {
      ageDay: 7,
      actionType: 'vaccination',
      nameFr: 'Première prophylaxie aviaire (J+7)',
      nameEn: 'First avian prophylaxis booster (D+7)',
      withdrawalDays: 7,
      notesFr: 'Vaccination initiale selon calendrier sanitaire local.',
      notesEn: 'Initial vaccination per local poultry health schedule.',
    },
    {
      ageDay: 21,
      actionType: 'vaccination',
      nameFr: 'Rappel prophylaxie croissance (J+21)',
      nameEn: 'Grower prophylaxis booster (D+21)',
      withdrawalDays: 7,
      notesFr: 'Rappel vaccinal à J+21.',
      notesEn: 'D+21 vaccination booster.',
    },
  ],
  cattle: [
    {
      ageDay: 30,
      actionType: 'deworming',
      nameFr: 'Contrôle sanitaire & déparasitage veaux (J+30)',
      nameEn: 'Calf health check & deworming (D+30)',
      withdrawalDays: 21,
      notesFr: 'Suivi sanitaire des jeunes bovins.',
      notesEn: 'Health monitoring for young calves.',
    },
    {
      ageDay: 90,
      actionType: 'vaccination',
      nameFr: 'Vaccination préventive troupeau bovin (J+90)',
      nameEn: 'Cattle preventive vaccination (D+90)',
      withdrawalDays: 21,
      notesFr: 'Vaccination selon protocole vétérinaire.',
      notesEn: 'Vaccination per veterinary protocol.',
    },
  ],
  sheep: [
    {
      ageDay: 30,
      actionType: 'deworming',
      nameFr: 'Déparasitage agneaux (J+30)',
      nameEn: 'Lamb deworming (D+30)',
      withdrawalDays: 14,
      notesFr: 'Prévention parasitaire ovine.',
      notesEn: 'Sheep parasite prevention.',
    },
    {
      ageDay: 60,
      actionType: 'vaccination',
      nameFr: 'Vaccination préventive ovins (J+60)',
      nameEn: 'Sheep preventive vaccination (D+60)',
      withdrawalDays: 14,
      notesFr: 'Protection vaccinale du troupeau ovin.',
      notesEn: 'Flock vaccination protection.',
    },
  ],
  goat: [
    {
      ageDay: 30,
      actionType: 'deworming',
      nameFr: 'Déparasitage chevreaux (J+30)',
      nameEn: 'Kid deworming (D+30)',
      withdrawalDays: 14,
      notesFr: 'Prévention parasitaire caprine.',
      notesEn: 'Goat parasite prevention.',
    },
    {
      ageDay: 60,
      actionType: 'vaccination',
      nameFr: 'Vaccination préventive caprins (J+60)',
      nameEn: 'Goat preventive vaccination (D+60)',
      withdrawalDays: 14,
      notesFr: 'Protection vaccinale du troupeau caprin.',
      notesEn: 'Herd vaccination protection.',
    },
  ],
  fish: [
    {
      ageDay: 14,
      actionType: 'checkup',
      nameFr: 'Contrôle qualité de l’eau & tri alevins (J+14)',
      nameEn: 'Water quality & fingerling grading check (D+14)',
      withdrawalDays: 0,
      notesFr: 'Mesure pH, oxygène dissous et homogénéité du bassin.',
      notesEn: 'Check pH, dissolved oxygen, and pond uniformity.',
    },
    {
      ageDay: 45,
      actionType: 'checkup',
      nameFr: 'Échantillonnage biomasse & passage grossissement (J+45)',
      nameEn: 'Biomass sampling & grow-out transition check (D+45)',
      withdrawalDays: 0,
      notesFr: 'Pesée échantillon et ajustement du calibre d’aliment.',
      notesEn: 'Sample weighing and feed pellet size adjustment.',
    },
  ],
};

export async function completeGuidedOnboarding(ctx: AuthContext, body: GuidedOnboardingInput) {
  requirePermission(ctx, 'settings.manage');

  const lang: 'fr' | 'en' = body.language || ctx.locale || 'fr';

  // Normalize species list
  const selectedSpeciesCodes = Array.from(
    new Set(
      (body.speciesCodes && body.speciesCodes.length > 0
        ? body.speciesCodes
        : body.speciesCode
          ? [body.speciesCode]
          : []
      ).filter(Boolean),
    ),
  );

  // Normalize buildings list
  const requestedBuildings =
    body.buildings && body.buildings.length > 0
      ? body.buildings
      : body.buildingName && body.speciesCode
        ? [
            {
              name: body.buildingName,
              speciesCode: body.speciesCode,
              capacity: body.buildingCapacity ?? 150,
            },
          ]
        : [];

  // Normalize first lot
  const firstLot =
    body.firstLot !== undefined
      ? body.firstLot
      : body.lotName && body.animalCount && body.speciesCode
        ? {
            enabled: true,
            speciesCode: body.speciesCode,
            name: body.lotName,
            animalCount: body.animalCount,
            ageDays: null,
          }
        : undefined;

  // Normalize starter feed
  const starterFeed =
    body.starterFeed !== undefined
      ? body.starterFeed
      : body.feedName && body.dailyFeedPerAnimalKg
        ? {
            enabled: true,
            feedName: body.feedName,
            dailyFeedPerAnimalKg: body.dailyFeedPerAnimalKg,
            initialStockKg: 0,
          }
        : undefined;

  // 1. If direct employee creation is requested, resolve role + species IDs and create it first
  // so duplicate username validation runs cleanly before creating buildings/lots.
  let createdEmployee: {
    userId: string;
    membershipId: string;
    username: string;
    fullName: string;
    speciesCodes: string[];
  } | null = null;

  if (
    body.firstEmployee?.enabled &&
    body.firstEmployee.username.trim() &&
    body.firstEmployee.password &&
    body.firstEmployee.fullName.trim()
  ) {
    const empSetup = await withAuthTenantTx(ctx, async (tx) => {
      const rRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM roles WHERE code = 'employee' AND organization_id IS NULL LIMIT 1`,
      );
      const fRes = await tx.client.query<{ id: string }>(
        `SELECT id FROM farms WHERE organization_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [ctx.organizationId],
      );
      const empSpeciesCodes =
        body.firstEmployee?.speciesCodes && body.firstEmployee.speciesCodes.length > 0
          ? body.firstEmployee.speciesCodes
          : selectedSpeciesCodes;
      const spRes =
        empSpeciesCodes.length > 0
          ? await tx.client.query<{ id: string; code: string }>(
              `SELECT id, code FROM species WHERE organization_id = $1 AND code = ANY($2::text[])`,
              [ctx.organizationId, empSpeciesCodes],
            )
          : { rows: [] };
      return {
        roleId: rRes.rows[0]?.id ?? null,
        farmId: ctx.activeFarmId || fRes.rows[0]?.id || null,
        speciesIds: spRes.rows.map((r) => r.id),
        speciesCodes: spRes.rows.map((r) => r.code),
      };
    });

    if (empSetup.roleId) {
      const empRes = await createTeamMemberDirect(ctx, {
        fullName: body.firstEmployee.fullName.trim(),
        username: body.firstEmployee.username.trim(),
        password: body.firstEmployee.password,
        roleId: empSetup.roleId,
        farmId: empSetup.farmId,
        speciesIds: empSetup.speciesIds,
        locale: lang,
      });
      createdEmployee = {
        userId: empRes.userId,
        membershipId: empRes.membershipId,
        username: empRes.username,
        fullName: empRes.fullName,
        speciesCodes: empSetup.speciesCodes,
      };
    }
  }

  // 2. Main guided universe setup transaction
  const result = await withAuthTenantTx(ctx, async (tx) => {
    if (body.organizationName || body.country || body.currency || body.language || body.timezone) {
      await tx.client.query(
        `UPDATE organizations
         SET name = COALESCE($2, name),
             country = COALESCE($3, country),
             default_currency = COALESCE($4, default_currency),
             default_language = COALESCE($5, default_language),
             timezone = COALESCE($6, timezone),
             updated_at = NOW()
         WHERE id = $1`,
        [
          ctx.organizationId,
          body.organizationName?.trim() || null,
          body.country ?? null,
          body.currency?.toUpperCase() ?? null,
          body.language ?? null,
          body.timezone ?? null,
        ],
      );

      await tx.client.query(
        `UPDATE invoice_settings
         SET company_name = COALESCE($2, company_name),
             country = COALESCE($3, country),
             default_currency = COALESCE($4, default_currency),
             footer_terms = COALESCE($5, footer_terms)
         WHERE organization_id = $1`,
        [
          ctx.organizationId,
          body.organizationName?.trim() || null,
          body.country ?? null,
          body.currency?.toUpperCase() ?? null,
          lang === 'fr'
            ? 'Merci pour votre confiance. Paiement à réception selon les conditions convenues.'
            : 'Thank you for your business. Payable according to agreed terms.',
        ],
      );
    }

    if (body.language) {
      await tx.client.query(`UPDATE users SET locale = $2, updated_at = NOW() WHERE id = $1`, [
        ctx.userId,
        body.language,
      ]);
    }

    const farmRes = await tx.client.query<{ id: string; currency: string }>(
      `SELECT id, currency FROM farms WHERE organization_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [ctx.organizationId],
    );
    const farmId = ctx.activeFarmId || farmRes.rows[0]?.id;
    const activeCurrency = (body.currency || farmRes.rows[0]?.currency || 'XOF').toUpperCase();

    if (farmId && (body.farmName || body.country || body.currency || body.language || body.timezone)) {
      await tx.client.query(
        `UPDATE farms
         SET name = COALESCE($2, name),
             country = COALESCE($3, country),
             currency = COALESCE($4, currency),
             language = COALESCE($5, language),
             timezone = COALESCE($6, timezone),
             updated_at = NOW()
         WHERE id = $1`,
        [
          farmId,
          body.farmName?.trim() || null,
          body.country ?? null,
          body.currency?.toUpperCase() ?? null,
          body.language ?? null,
          body.timezone ?? null,
        ],
      );
    }

    // Activate ONLY the species chosen by the farmer during onboarding so unused animals don't clutter their workspace
    if (selectedSpeciesCodes.length > 0) {
      await tx.client.query(
        `UPDATE species
         SET is_active = (code = ANY($2::text[]))
         WHERE organization_id = $1`,
        [ctx.organizationId, selectedSpeciesCodes],
      );
    }

    // Ensure clean professional stock locations (Main Warehouse + Veterinary Cabinet)
    let mainLocationId: string | null = null;
    if (farmId) {
      const mainLocRes = await tx.client.query<{ id: string }>(
        `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
         VALUES ($1, $2, 'MAG-PRINC', $3, 'main_warehouse')
         ON CONFLICT (organization_id, code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [ctx.organizationId, farmId, lang === 'fr' ? 'Magasin principal' : 'Main Warehouse'],
      );
      mainLocationId = mainLocRes.rows[0]?.id ?? null;

      await tx.client.query(
        `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
         VALUES ($1, $2, 'MAG-TRAIT', $3, 'treatment')
         ON CONFLICT (organization_id, code) DO NOTHING`,
        [ctx.organizationId, farmId, lang === 'fr' ? 'Armoire vétérinaire' : 'Veterinary Cabinet'],
      );
    }

    // Create requested buildings on the illustrated blueprint grid
    const createdBuildingIds: string[] = [];
    const buildingIdBySpecies = new Map<string, string>();
    let gridIndex = 0;

    if (farmId && requestedBuildings.length > 0) {
      for (const b of requestedBuildings) {
        if (!b.name?.trim() || !b.speciesCode) continue;
        const cleanName = b.name.trim();
        const exB = await tx.client.query<{ id: string }>(
          `SELECT id FROM buildings WHERE organization_id = $1 AND farm_id = $2 AND LOWER(name) = LOWER($3) LIMIT 1`,
          [ctx.organizationId, farmId, cleanName],
        );
        let bId = exB.rows[0]?.id;
        if (!bId) {
          const mapX = (gridIndex % 2) * 2;
          const mapY = Math.floor(gridIndex / 2);
          const bCode = `BAT-${b.speciesCode.slice(0, 3).toUpperCase()}-${gridIndex + 1}`;
          const bRes = await tx.client.query<{ id: string }>(
            `INSERT INTO buildings (
               organization_id, farm_id, code, name, building_type, compatible_species_codes,
               max_capacity, is_isolation, map_x, map_y, map_w, map_h
             ) VALUES ($1, $2, $3, $4, 'livestock', $5::jsonb, $6, FALSE, $7, $8, 2, 1)
             RETURNING id`,
            [
              ctx.organizationId,
              farmId,
              bCode,
              cleanName,
              JSON.stringify([b.speciesCode]),
              Math.max(1, Math.round(b.capacity || 150)),
              mapX,
              mapY,
            ],
          );
          bId = bRes.rows[0].id;
        }
        gridIndex += 1;
        createdBuildingIds.push(bId);
        if (!buildingIdBySpecies.has(b.speciesCode)) {
          buildingIdBySpecies.set(b.speciesCode, bId);
        }
      }
    }

    // Optional dedicated Isolation / Infirmary building
    let createdIsolationBuildingId: string | null = null;
    if (farmId && body.includeIsolationZone) {
      const isoName = lang === 'fr' ? 'Infirmerie & Isolement' : 'Infirmary & Quarantine';
      const exIso = await tx.client.query<{ id: string }>(
        `SELECT id FROM buildings WHERE organization_id = $1 AND farm_id = $2 AND is_isolation = TRUE LIMIT 1`,
        [ctx.organizationId, farmId],
      );
      if (exIso.rows[0]) {
        createdIsolationBuildingId = exIso.rows[0].id;
      } else {
        const isoSpecies =
          selectedSpeciesCodes.length > 0
            ? selectedSpeciesCodes
            : ['pig', 'poultry', 'cattle', 'sheep', 'goat'];
        const mapX = (gridIndex % 2) * 2;
        const mapY = Math.floor(gridIndex / 2);
        const isoRes = await tx.client.query<{ id: string }>(
          `INSERT INTO buildings (
             organization_id, farm_id, code, name, building_type, compatible_species_codes,
             max_capacity, is_isolation, health_restriction_note, map_x, map_y, map_w, map_h
           ) VALUES ($1, $2, 'BAT-ISO-1', $3, 'isolation', $4::jsonb, 30, TRUE, $5, $6, $7, 2, 1)
           RETURNING id`,
          [
            ctx.organizationId,
            farmId,
            isoName,
            JSON.stringify(isoSpecies),
            lang === 'fr'
              ? 'Zone sanitaire dédiée aux animaux sous observation ou traitement.'
              : 'Dedicated biosecurity zone for animals under observation or treatment.',
            mapX,
            mapY,
          ],
        );
        createdIsolationBuildingId = isoRes.rows[0].id;
      }
    }

    // Optional starter age-based vaccination calendar (real non-demo steps: is_demo_example = FALSE)
    let createdVaccineStepsCount = 0;
    if (body.enableStarterVaccinePlan && selectedSpeciesCodes.length > 0) {
      for (const spCode of selectedSpeciesCodes) {
        const spRes = await tx.client.query<{ id: string }>(
          `SELECT id FROM species WHERE organization_id = $1 AND code = $2`,
          [ctx.organizationId, spCode],
        );
        const speciesId = spRes.rows[0]?.id;
        const milestones = STARTER_VACCINE_MILESTONES[spCode] || [];
        if (!speciesId || milestones.length === 0) continue;

        for (const [idx, m] of milestones.entries()) {
          const exStep = await tx.client.query<{ id: string }>(
            `SELECT id FROM vaccination_plan_steps
             WHERE organization_id = $1 AND species_id = $2 AND age_day = $3 LIMIT 1`,
            [ctx.organizationId, speciesId, m.ageDay],
          );
          if (!exStep.rows[0]) {
            await tx.client.query(
              `INSERT INTO vaccination_plan_steps (
                 organization_id, species_id, name_fr, name_en, action_type,
                 age_day, requires_vet_approval, withdrawal_days, notes, is_demo_example, sort_order
               ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, FALSE, $9)`,
              [
                ctx.organizationId,
                speciesId,
                m.nameFr,
                m.nameEn,
                m.actionType,
                m.ageDay,
                m.withdrawalDays,
                lang === 'fr' ? m.notesFr : m.notesEn,
                idx + 1,
              ],
            );
            createdVaccineStepsCount += 1;
          }
        }
      }
    }

    // Optional first animal lot
    let createdLotId: string | null = null;
    let createdProgramId: string | null = null;
    let createdProductId: string | null = null;

    if (farmId && firstLot?.enabled && firstLot.name?.trim() && firstLot.animalCount > 0 && firstLot.speciesCode) {
      const spRes = await tx.client.query<{ id: string; code: string }>(
        `SELECT id, code FROM species WHERE organization_id = $1 AND code = $2`,
        [ctx.organizationId, firstLot.speciesCode],
      );
      const speciesId = spRes.rows[0]?.id;

      if (speciesId) {
        const ptRes = await tx.client.query<{ id: string }>(
          `SELECT id FROM production_types WHERE organization_id = $1 AND species_id = $2 ORDER BY created_at ASC LIMIT 1`,
          [ctx.organizationId, speciesId],
        );
        const productionTypeId = ptRes.rows[0]?.id ?? null;

        const phRes = await tx.client.query<{
          id: string;
          min_age_days: number;
          target_age_days: number | null;
        }>(
          `SELECT id, min_age_days, target_age_days
           FROM lifecycle_phases
           WHERE organization_id = $1 AND species_id = $2
           ORDER BY sort_order ASC`,
          [ctx.organizationId, speciesId],
        );

        const ageDays =
          typeof firstLot.ageDays === 'number' && !Number.isNaN(firstLot.ageDays) && firstLot.ageDays >= 0
            ? Math.round(firstLot.ageDays)
            : null;
        const ageUnknown = ageDays === null;

        let chosenPhaseId = phRes.rows[0]?.id ?? null;
        if (ageDays !== null && phRes.rows.length > 0) {
          const match = phRes.rows.find(
            (p) => ageDays >= p.min_age_days && (p.target_age_days === null || ageDays <= p.target_age_days),
          );
          chosenPhaseId = match ? match.id : phRes.rows[phRes.rows.length - 1].id;
        }

        const targetBuildingId =
          buildingIdBySpecies.get(firstLot.speciesCode) ?? createdBuildingIds[0] ?? null;

        const lCode = `${firstLot.speciesCode.slice(0, 3).toUpperCase()}-001`;
        const lRes = await tx.client.query<{ id: string }>(
          `INSERT INTO animal_lots (
             organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
             code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
             approximate_age_days, age_recorded_at, age_unknown, origin
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'group', $9, 0, 0, $9, $10, $11, $12, $13)
           RETURNING id`,
          [
            ctx.organizationId,
            farmId,
            speciesId,
            productionTypeId,
            chosenPhaseId,
            targetBuildingId,
            lCode,
            firstLot.name.trim(),
            Math.round(firstLot.animalCount),
            ageDays,
            ageDays !== null ? new Date() : null,
            ageUnknown,
            lang === 'fr' ? 'Lot initial (Création du compte)' : 'Initial lot (Account setup)',
          ],
        );
        createdLotId = lRes.rows[0].id;

        await tx.client.query(
          `INSERT INTO animal_events (organization_id, farm_id, lot_id, event_type, quantity, payload, actor_user_id)
           VALUES ($1, $2, $3, 'lot_registered', $4, $5::jsonb, $6)`,
          [
            ctx.organizationId,
            farmId,
            createdLotId,
            Math.round(firstLot.animalCount),
            JSON.stringify({ ageDays, source: 'guided_onboarding' }),
            ctx.userId,
          ],
        );

        // Sync age vaccination plan for this newly created lot right away
        if (body.enableStarterVaccinePlan && !ageUnknown) {
          await syncVaccinationPlanForLot(tx, ctx.organizationId, createdLotId);
        }

        // Optional starter feed product + smart feeding program + 3 days of tasks
        if (
          starterFeed?.enabled &&
          starterFeed.feedName?.trim() &&
          starterFeed.dailyFeedPerAnimalKg > 0
        ) {
          const cleanFeedName = starterFeed.feedName.trim();
          const sku = `ALM-${firstLot.speciesCode.slice(0, 3).toUpperCase()}-01`;
          const qrCode = `FO-PRD-${sku}`;

          const prodRes = await tx.client.query<{ id: string }>(
            `INSERT INTO stock_products (
               organization_id, farm_id, sku, qr_code, name, category, unit,
               purchase_cost_minor, sale_price_minor, currency, min_threshold, target_species_codes
             ) VALUES ($1, $2, $3, $4, $5, 'feed', 'kg', 0, 0, $6, 50, $7::jsonb)
             ON CONFLICT (organization_id, sku) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [
              ctx.organizationId,
              farmId,
              sku,
              qrCode,
              cleanFeedName,
              activeCurrency,
              JSON.stringify([firstLot.speciesCode]),
            ],
          );
          createdProductId = prodRes.rows[0].id;

          const initialStock = Math.max(0, Number(starterFeed.initialStockKg || 0));
          if (initialStock > 0 && mainLocationId) {
            const batchRes = await tx.client.query<{ id: string }>(
              `INSERT INTO inventory_batches (organization_id, product_id, batch_number, expires_at, unit_cost_minor)
               VALUES ($1, $2, 'LOT-INIT-01', CURRENT_DATE + INTERVAL '180 days', 0)
               RETURNING id`,
              [ctx.organizationId, createdProductId],
            );
            const batchId = batchRes.rows[0].id;

            await tx.client.query(
              `INSERT INTO stock_balances (organization_id, product_id, batch_id, stock_location_id, on_hand_qty, reserved_qty)
               VALUES ($1, $2, $3, $4, $5, 0)`,
              [ctx.organizationId, createdProductId, batchId, mainLocationId, initialStock],
            );

            await tx.client.query(
              `INSERT INTO stock_movements (
                 organization_id, farm_id, product_id, batch_id, movement_type,
                 quantity, unit, unit_cost_minor, total_cost_minor, currency, to_location_id, reason, actor_user_id
               ) VALUES ($1, $2, $3, $4, 'receive', $5, 'kg', 0, 0, $6, $7, $8, $9)`,
              [
                ctx.organizationId,
                farmId,
                createdProductId,
                batchId,
                initialStock,
                activeCurrency,
                mainLocationId,
                lang === 'fr' ? 'Stock initial à la création du compte' : 'Initial stock on account creation',
                ctx.userId,
              ],
            );
          }

          // Assignee: newly created employee if they cover this species, else owner
          const assigneeUserId =
            createdEmployee &&
            (createdEmployee.speciesCodes.length === 0 ||
              createdEmployee.speciesCodes.includes(firstLot.speciesCode))
              ? createdEmployee.userId
              : ctx.userId;

          const progCode = `PRG-${firstLot.speciesCode.slice(0, 3).toUpperCase()}-ALIM`;
          const progTitle =
            lang === 'fr'
              ? `Programme ${cleanFeedName} (${firstLot.name.trim()})`
              : `${cleanFeedName} Program (${firstLot.name.trim()})`;
          const rules = {
            activity: 'feeding',
            taskType: 'feeding' as const,
            title: cleanFeedName,
            productId: createdProductId,
            quantityPerAnimal: Number(starterFeed.dailyFeedPerAnimalKg),
            unit: 'kg',
            frequency: 'daily' as const,
            horizonDays: 3,
            defaultAssigneeUserId: assigneeUserId,
            instructions:
              lang === 'fr'
                ? [
                    `Vérifier l’aliment indiqué (${cleanFeedName}).`,
                    'Distribuer la ration du jour dans les mangeoires propres.',
                    'Saisir la quantité réellement distribuée et confirmer.',
                  ]
                : [
                    `Verify the designated feed (${cleanFeedName}).`,
                    'Distribute today’s ration in clean feeders.',
                    'Enter actual distributed quantity and confirm.',
                  ],
            reminderOffsetsDays: [0],
            requiresApproval: true,
            requiresQuantity: true,
          };

          const ptIns = await tx.client.query<{ id: string }>(
            `INSERT INTO program_templates (
               organization_id, farm_id, category, species_id, production_type_id,
               code, name, description, status, current_version, created_by_user_id
             ) VALUES ($1, $2, 'feeding', $3, $4, $5, $6, $7, 'active', 1, $8)
             RETURNING id`,
            [
              ctx.organizationId,
              farmId,
              speciesId,
              productionTypeId,
              progCode,
              progTitle,
              lang === 'fr'
                ? 'Ration quotidienne ajustée automatiquement selon l’effectif vivant.'
                : 'Daily ration automatically scaled to living headcount.',
              ctx.userId,
            ],
          );
          createdProgramId = ptIns.rows[0].id;

          const pvIns = await tx.client.query<{ id: string }>(
            `INSERT INTO program_versions (
               organization_id, program_template_id, version_number, rules_json, change_summary, published_by_user_id
             ) VALUES ($1, $2, 1, $3::jsonb, $4, $5)
             RETURNING id`,
            [
              ctx.organizationId,
              createdProgramId,
              JSON.stringify(rules),
              lang === 'fr' ? 'Configuration initiale guidée' : 'Initial guided setup',
              ctx.userId,
            ],
          );
          const versionId = pvIns.rows[0].id;

          await tx.client.query(
            `INSERT INTO lot_program_assignments (
               organization_id, farm_id, lot_id, program_template_id, program_version_id, assigned_to_user_id, status
             ) VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
            [ctx.organizationId, farmId, createdLotId, createdProgramId, versionId, assigneeUserId],
          );

          await tx.client.query(
            `INSERT INTO feeding_plans (
               organization_id, farm_id, lot_id, program_version_id, feed_name, product_id,
               quantity_per_unit, unit, calculation_basis, instructions, responsible_user_id
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'kg', 'per_animal', $8, $9)`,
            [
              ctx.organizationId,
              farmId,
              createdLotId,
              versionId,
              cleanFeedName,
              createdProductId,
              starterFeed.dailyFeedPerAnimalKg,
              rules.instructions.join(' '),
              assigneeUserId,
            ],
          );

          // Generate 3 days of daily feeding tasks
          const plannedQty = Number(
            (starterFeed.dailyFeedPerAnimalKg * Math.round(firstLot.animalCount)).toFixed(3),
          );
          for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
            const dueAt = new Date(Date.now() + dayOffset * 86400_000);
            const dayKey = dueAt.toISOString().slice(0, 10);
            const dedupKey = `prog-${createdProgramId}-${createdLotId}-${dayKey}`;
            const tRes = await tx.client.query<{ id: string }>(
              `INSERT INTO scheduled_tasks (
                 organization_id, farm_id, lot_id, building_id, program_version_id, product_id,
                 task_type, title, instructions_steps, planned_qty, unit, animal_count_snapshot,
                 priority, status, due_at, assigned_to_user_id, requires_approval, requires_photo,
                 requires_quantity, reminder_offsets_days, dedup_key
               ) VALUES (
                 $1, $2, $3, $4, $5, $6,
                 'feeding', $7, $8::jsonb, $9::numeric, 'kg', $10::int,
                 'normal', 'todo', $11, $12, TRUE, FALSE, TRUE, '[0]'::jsonb, $13
               )
               ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
               RETURNING id`,
              [
                ctx.organizationId,
                farmId,
                createdLotId,
                targetBuildingId,
                versionId,
                createdProductId,
                `${cleanFeedName} — ${firstLot.name.trim()}`,
                JSON.stringify(rules.instructions),
                plannedQty,
                Math.round(firstLot.animalCount),
                dueAt,
                assigneeUserId,
                dedupKey,
              ],
            );
            if (tRes.rows[0]) {
              await tx.client.query(
                `INSERT INTO reminders (
                   organization_id, farm_id, task_id, recipient_user_id, offset_days, remind_at, status, dedup_key
                 ) VALUES ($1, $2, $3, $4, 0, $5, 'pending', $6)
                 ON CONFLICT (organization_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
                [
                  ctx.organizationId,
                  farmId,
                  tRes.rows[0].id,
                  assigneeUserId,
                  dueAt,
                  `rem-${tRes.rows[0].id}-off-0`,
                ],
              );
            }
          }
        }
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: farmId ?? undefined,
      actorUserId: ctx.userId,
      eventType: 'onboarding.completed',
      entityType: 'organization',
      entityId: ctx.organizationId,
      newValues: {
        speciesCodes: selectedSpeciesCodes,
        buildingsCount: createdBuildingIds.length,
        includeIsolationZone: Boolean(createdIsolationBuildingId),
        createdLotId,
        createdProgramId,
        createdVaccineStepsCount,
        createdEmployeeUsername: createdEmployee?.username ?? null,
      },
    });

    return {
      farmId,
      createdBuildingId: createdBuildingIds[0] ?? null,
      createdBuildingIds,
      createdIsolationBuildingId,
      createdLotId,
      createdProgramId,
      createdProductId,
      createdVaccineStepsCount,
    };
  });

  // Legacy email invitation fallback if provided
  if (body.inviteEmail) {
    const empRole = await withAuthTenantTx(ctx, async (tx) => {
      const r = await tx.client.query<{ id: string }>(
        `SELECT id FROM roles WHERE code = 'employee' AND organization_id IS NULL`,
      );
      return r.rows[0]?.id;
    });
    if (empRole) {
      await inviteTeamMember(ctx, {
        email: body.inviteEmail,
        roleId: empRole,
        farmId: result.farmId ?? null,
      });
    }
  }

  return {
    completed: true,
    ...result,
    createdEmployee,
  };
}
