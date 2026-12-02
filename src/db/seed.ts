import { withSystemTransaction, type TxContext } from './index';
import { hashPassword } from '@/lib/auth/crypto';
import { seedPermissionsAndSystemRoles } from '@/domain/identity/permissions';
import { provisionOrgDefaults } from '@/domain/identity/service';

export interface SeedSummary {
  orgAId: string;
  orgBId: string;
  farmAId: string;
  farmA2Id: string;
  farmBId: string;
  lotPor001Id: string;
  lotVol001Id: string;
  ownerAEmail: string;
  ownerBEmail: string;
  pigWorkerEmail: string;
  poultryWorkerEmail: string;
}

export async function runDemoSeed(demoPassword = process.env.FERMAONE_DEMO_PASSWORD || 'FermaDemo2026!'): Promise<SeedSummary> {
  const passwordHash = await hashPassword(demoPassword);

  return withSystemTransaction(async (tx: TxContext) => {
    const roleMap = await seedPermissionsAndSystemRoles(tx);

    // Check if already seeded idempotently
    const exOrgA = await tx.client.query<{ id: string }>(
      `SELECT id FROM organizations WHERE slug = 'ferme-soleil-dor-demo'`,
    );
    const exOrgB = await tx.client.query<{ id: string }>(
      `SELECT id FROM organizations WHERE slug = 'domaine-horizon-vert-demo'`,
    );

    if (exOrgA.rows[0] && exOrgB.rows[0]) {
      // Ensure platform super-admin account exists idempotently even on already-seeded DBs
      await tx.client.query(
        `UPDATE users SET is_platform_admin = TRUE WHERE email IN ('owner@soleildor.demo', 'admin@fermaone.com')`,
      );
      const exAdmin = await tx.client.query<{ id: string }>(
        `SELECT id FROM users WHERE email = 'admin@fermaone.com'`,
      );
      if (!exAdmin.rows[0]) {
        const admRes = await tx.client.query<{ id: string }>(
          `INSERT INTO users (email, username, password_hash, full_name, locale, is_platform_admin)
           VALUES ('admin@fermaone.com', 'superadmin', $1, 'Super-Admin FermaOne', 'fr', TRUE)
           RETURNING id`,
          [passwordHash],
        );
        await tx.client.query(
          `INSERT INTO memberships (user_id, organization_id, role_id, status)
           VALUES ($1, $2, $3, 'active')
           ON CONFLICT (user_id, organization_id) DO NOTHING`,
          [admRes.rows[0].id, exOrgA.rows[0].id, roleMap.owner],
        );
      }

      const fA = await tx.client.query<{ id: string; code: string }>(
        `SELECT id, code FROM farms WHERE organization_id = $1`,
        [exOrgA.rows[0].id],
      );
      const fB = await tx.client.query<{ id: string }>(
        `SELECT id FROM farms WHERE organization_id = $1 LIMIT 1`,
        [exOrgB.rows[0].id],
      );
      const lotP = await tx.client.query<{ id: string }>(
        `SELECT id FROM animal_lots WHERE organization_id = $1 AND code = 'POR-001'`,
        [exOrgA.rows[0].id],
      );
      const lotV = await tx.client.query<{ id: string }>(
        `SELECT id FROM animal_lots WHERE organization_id = $1 AND code = 'VOL-001'`,
        [exOrgA.rows[0].id],
      );
      return {
        orgAId: exOrgA.rows[0].id,
        orgBId: exOrgB.rows[0].id,
        farmAId: fA.rows.find((r) => r.code === 'FRM-SOL')?.id ?? fA.rows[0].id,
        farmA2Id: fA.rows.find((r) => r.code === 'FRM-VAL')?.id ?? fA.rows[0].id,
        farmBId: fB.rows[0].id,
        lotPor001Id: lotP.rows[0].id,
        lotVol001Id: lotV.rows[0].id,
        ownerAEmail: 'owner@soleildor.demo',
        ownerBEmail: 'owner@horizonvert.demo',
        pigWorkerEmail: 'worker.porcs@soleildor.demo',
        poultryWorkerEmail: 'worker.volailles@soleildor.demo',
      };
    }

    // -------------------------------------------------------------------------
    // ORGANIZATION A: Ferme Pilote Soleil d'Or [DÉMO]
    // -------------------------------------------------------------------------
    const orgARes = await tx.client.query<{ id: string }>(
      `INSERT INTO organizations (name, slug, country, default_currency, default_language, timezone, is_demo)
       VALUES ($1, 'ferme-soleil-dor-demo', 'CI', 'XOF', 'fr', 'Africa/Abidjan', TRUE)
       RETURNING id`,
      ["Ferme Pilote Soleil d'Or [DÉMO]"],
    );
    const orgAId = orgARes.rows[0].id;

    const farmARes = await tx.client.query<{ id: string }>(
      `INSERT INTO farms (organization_id, code, name, country, currency, timezone, language, address)
       VALUES ($1, 'FRM-SOL', 'Ferme Soleil d''Or — Site Principal', 'CI', 'XOF', 'Africa/Abidjan', 'fr', 'Route de Yamoussoukro, Km 18')
       RETURNING id`,
      [orgAId],
    );
    const farmAId = farmARes.rows[0].id;

    const farmA2Res = await tx.client.query<{ id: string }>(
      `INSERT INTO farms (organization_id, code, name, country, currency, timezone, language, address)
       VALUES ($1, 'FRM-VAL', 'Annexe Vallée Nord', 'CI', 'XOF', 'Africa/Abidjan', 'fr', 'Bouaké Nord')
       RETURNING id`,
      [orgAId],
    );
    const farmA2Id = farmA2Res.rows[0].id;

    const spA = await provisionOrgDefaults(
      tx,
      orgAId,
      farmAId,
      "Ferme Pilote Soleil d'Or [DÉMO]",
      'CI',
      'XOF',
      'fr',
    );

    // Buildings
    const bPor1 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-POR-1', 'Porcherie A — Post-sevrage', 'livestock', '["pig"]'::jsonb, 150, FALSE, 0, 0, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    const bPor2 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-POR-2', 'Porcherie B — Croissance', 'livestock', '["pig"]'::jsonb, 160, FALSE, 2, 0, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    const bVol1 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-VOL-1', 'Poulailler A — Chair', 'livestock', '["poultry"]'::jsonb, 350, FALSE, 0, 1, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    const bVol2 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-VOL-2', 'Poulailler B — Pondeuses', 'livestock', '["poultry"]'::jsonb, 200, FALSE, 2, 1, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    const bBov1 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-BOV-1', 'Étable Bovins', 'livestock', '["cattle"]'::jsonb, 60, FALSE, 0, 2, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    const bIso1 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, building_type, compatible_species_codes, max_capacity, is_isolation, health_restriction_note, map_x, map_y, map_w, map_h)
         VALUES ($1, $2, 'BAT-ISO-1', 'Infirmerie & Isolement', 'isolation', '["pig","poultry","cattle","sheep","goat"]'::jsonb, 40, TRUE, 'Accès restreint — Protocole sanitaire obligatoire', 2, 2, 2, 1) RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;

    // Users on Org A
    const createUser = async (
      email: string,
      fullName: string,
      roleCode: string,
      locale: 'fr' | 'en' = 'fr',
      scope?: { farmId?: string; speciesId?: string },
      username?: string,
    ) => {
      const uRes = await tx.client.query<{ id: string }>(
        `INSERT INTO users (email, username, password_hash, full_name, locale) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [email, username ?? null, passwordHash, fullName, locale],
      );
      const userId = uRes.rows[0].id;
      const mRes = await tx.client.query<{ id: string }>(
        `INSERT INTO memberships (user_id, organization_id, role_id, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
        [userId, orgAId, roleMap[roleCode]],
      );
      if (scope && (scope.farmId || scope.speciesId)) {
        await tx.client.query(
          `INSERT INTO membership_scopes (organization_id, membership_id, farm_id, species_id) VALUES ($1, $2, $3, $4)`,
          [orgAId, mRes.rows[0].id, scope.farmId ?? null, scope.speciesId ?? null],
        );
      }
      return userId;
    };

    const ownerAId = await createUser('owner@soleildor.demo', 'Amadou Koné', 'owner', 'fr');
    await tx.client.query(`UPDATE users SET is_platform_admin = TRUE WHERE id = $1`, [ownerAId]);

    const superAdminId = await createUser(
      'admin@fermaone.com',
      'Super-Admin FermaOne',
      'owner',
      'fr',
      undefined,
      'superadmin',
    );
    await tx.client.query(`UPDATE users SET is_platform_admin = TRUE WHERE id = $1`, [superAdminId]);
    const managerAId = await createUser(
      'manager@soleildor.demo',
      'Fatou Diallo',
      'farm_manager',
      'fr',
      { farmId: farmAId },
      'fatou.manager',
    );
    const vetAId = await createUser(
      'vet@soleildor.demo',
      'Dr. Moussa Traoré',
      'veterinarian',
      'fr',
      { farmId: farmAId },
      'dr.moussa',
    );
    const pigWorkerId = await createUser(
      'worker.porcs@soleildor.demo',
      'Koffi Yao',
      'employee',
      'fr',
      { farmId: farmAId, speciesId: spA.pig.speciesId },
      'koffi.porcs',
    );
    const poultryWorkerId = await createUser(
      'worker.volailles@soleildor.demo',
      'Awa Bamba',
      'employee',
      'fr',
      { farmId: farmAId, speciesId: spA.poultry.speciesId },
      'awa.volailles',
    );
    const stockUserId = await createUser(
      'stock@soleildor.demo',
      'Ibrahim Coulibaly',
      'stock_manager',
      'fr',
      { farmId: farmAId },
      'ibrahim.stock',
    );
    await createUser('finance@soleildor.demo', 'Mariam Sangaré', 'finance', 'fr', undefined, 'mariam.finance');

    // Lots
    const lotPor001Res = await tx.client.query<{ id: string }>(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
         approximate_age_days, age_unknown, average_weight_g, origin, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, 'POR-001', 'Porcs A', 'group', 100, 45, 48, 7, 42, FALSE, 36400, 'Élevage interne', 'Lot principal démonstration 100 porcs')
       RETURNING id`,
      [orgAId, farmAId, spA.pig.speciesId, spA.pig.prodTypes.fattening, spA.pig.phases.post_weaning, bPor1],
    );
    const lotPor001Id = lotPor001Res.rows[0].id;

    // Sample weight logs for POR-001 so growth curves & ADG render from real persisted records
    await tx.client.query(
      `INSERT INTO lot_weight_logs (
         organization_id, farm_id, lot_id, measured_at, sample_size, average_weight_g, notes, recorded_by_user_id
       ) VALUES
         ($1, $2, $3, NOW() - INTERVAL '28 days', 20, 18500, 'Pesée entrée post-sevrage [DÉMO]', $4),
         ($1, $2, $3, NOW() - INTERVAL '14 days', 20, 27200, 'Contrôle croissance J+14 [DÉMO]', $4),
         ($1, $2, $3, NOW(), 20, 36400, 'Pesée intermédiaire J+28 [DÉMO]', $4)`,
      [orgAId, farmAId, lotPor001Id, ownerAId],
    );

    const lotPor002Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO animal_lots (
           organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
           code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
           approximate_age_days, age_unknown, average_weight_g, origin
         ) VALUES ($1, $2, $3, $4, $5, $6, 'POR-002', 'Porcs B Engraissement', 'group', 48, 24, 24, 0, 95, FALSE, 54000, 'Élevage interne')
         RETURNING id`,
        [orgAId, farmAId, spA.pig.speciesId, spA.pig.prodTypes.fattening, spA.pig.phases.growth, bPor2],
      )
    ).rows[0].id;

    const lotVol001Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO animal_lots (
           organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
           code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
           approximate_age_days, age_unknown, average_weight_g, origin
         ) VALUES ($1, $2, $3, $4, $5, $6, 'VOL-001', 'Poulets de chair Lot 1', 'group', 200, 0, 0, 200, 21, FALSE, 950, 'Couvoir Abidjan')
         RETURNING id`,
        [orgAId, farmAId, spA.poultry.speciesId, spA.poultry.prodTypes.broiler, spA.poultry.phases.grower, bVol1],
      )
    ).rows[0].id;

    await tx.client.query(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
         approximate_age_days, age_unknown, average_weight_g, origin
       ) VALUES ($1, $2, $3, $4, $5, $6, 'VOL-002', 'Pondeuses Lot 2', 'group', 120, 0, 120, 0, 160, FALSE, 1750, 'Couvoir Abidjan')`,
      [orgAId, farmAId, spA.poultry.speciesId, spA.poultry.prodTypes.layer, spA.poultry.phases.finisher, bVol2],
    );

    const lotBov001Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO animal_lots (
           organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
           code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count,
           approximate_age_days, age_unknown, average_weight_g, origin
         ) VALUES ($1, $2, $3, $4, $5, $6, 'BOV-001', 'Bovins Lait & Viande', 'individual', 24, 4, 20, 0, 620, FALSE, 440000, 'Troupeau local')
         RETURNING id`,
        [orgAId, farmAId, spA.cattle.speciesId, spA.cattle.prodTypes.dairy, spA.cattle.phases.adult, bBov1],
      )
    ).rows[0].id;

    // Individual sample animals for BOV-001
    for (const [idx, tag] of ['BOV-TAG-001', 'BOV-TAG-002', 'BOV-TAG-003'].entries()) {
      await tx.client.query(
        `INSERT INTO individual_animals (organization_id, farm_id, lot_id, tag_number, qr_code, name, sex, approximate_age_days, weight_g, origin)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Ferme Soleil d''Or')`,
        [orgAId, farmAId, lotBov001Id, tag, `FO-ANI-${tag}`, `Vache #${idx + 1}`, idx === 0 ? 'male' : 'female', 620, 450000],
      );
    }

    // Stock locations, suppliers, products, batches, balances
    const locMainId = (
      await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE organization_id = $1 AND code = 'MAG-PRINC'`,
        [orgAId],
      )
    ).rows[0].id;
    const locTreatId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
         VALUES ($1, $2, 'MAG-TRAIT', 'Armoire Vétérinaire', 'treatment') RETURNING id`,
        [orgAId, farmAId],
      )
    ).rows[0].id;
    await tx.client.query(
      `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
       VALUES ($1, $2, 'REST-FERME', 'Restaurant La Table de la Ferme', 'restaurant')`,
      [orgAId, farmAId],
    );

    const supId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO suppliers (organization_id, name, phone, email)
         VALUES ($1, 'AgroAlim Côte d''Ivoire [DÉMO]', '+225 01 02 03 04', 'fournisseur@agroalim.demo') RETURNING id`,
        [orgAId],
      )
    ).rows[0].id;

    const addProduct = async (
      sku: string,
      qrCode: string,
      name: string,
      category: string,
      unit: string,
      costMinor: number,
      saleMinor: number,
      minThreshold: number,
      qty: number,
      locId: string,
      batchNumber: string,
      targetSpeciesCodes: string[] = [],
    ) => {
      const pId = (
        await tx.client.query<{ id: string }>(
          `INSERT INTO stock_products (organization_id, farm_id, supplier_id, sku, qr_code, name, category, unit, purchase_cost_minor, sale_price_minor, currency, min_threshold, target_species_codes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'XOF', $11, $12::jsonb) RETURNING id`,
          [
            orgAId,
            farmAId,
            supId,
            sku,
            qrCode,
            name,
            category,
            unit,
            costMinor,
            saleMinor,
            minThreshold,
            JSON.stringify(targetSpeciesCodes),
          ],
        )
      ).rows[0].id;
      const bId = (
        await tx.client.query<{ id: string }>(
          `INSERT INTO inventory_batches (organization_id, product_id, batch_number, expires_at, unit_cost_minor)
           VALUES ($1, $2, $3, CURRENT_DATE + INTERVAL '180 days', $4) RETURNING id`,
          [orgAId, pId, batchNumber, costMinor],
        )
      ).rows[0].id;
      await tx.client.query(
        `INSERT INTO stock_balances (organization_id, product_id, batch_id, stock_location_id, on_hand_qty, reserved_qty)
         VALUES ($1, $2, $3, $4, $5, 0)`,
        [orgAId, pId, bId, locId, qty],
      );
      await tx.client.query(
        `INSERT INTO stock_movements (organization_id, farm_id, product_id, batch_id, movement_type, quantity, unit, unit_cost_minor, total_cost_minor, currency, to_location_id, reason, actor_user_id)
         VALUES ($1, $2, $3, $4, 'receive', $5, $6, $7, $8, 'XOF', $9, 'Stock initial de démonstration', $10)`,
        [orgAId, farmAId, pId, bId, qty, unit, costMinor, Math.round(qty * costMinor), locId, stockUserId],
      );
      return { productId: pId, batchId: bId };
    };

    const prodPigFeed = await addProduct(
      'ALIM-PORC-01',
      'FO-PRD-PORC-CROISS',
      'Aliment Porc Croissance',
      'feed',
      'kg',
      380,
      0,
      200,
      1500,
      locMainId,
      'BATCH-PORC-2026A',
      ['pig'],
    );
    const prodPoultryFeed = await addProduct(
      'ALIM-VOL-01',
      'FO-PRD-VOL-DEM',
      'Aliment Poulet Démarrage',
      'feed',
      'kg',
      450,
      0,
      150,
      900,
      locMainId,
      'BATCH-VOL-2026A',
      ['poultry'],
    );
    const prodVaccine = await addProduct(
      'VAC-DEMO-01',
      'FO-PRD-VACC-P',
      'Soin Préventif Exemple [DÉMO]',
      'vaccine',
      'dose',
      1200,
      0,
      30,
      150,
      locTreatId,
      'BATCH-VAC-2026A',
      ['pig'],
    );
    const prodBroilerSale = await addProduct(
      'VTE-POULET-01',
      'FO-PRD-CHICKEN-MEAT',
      'Poulet de chair prêt (1,8 kg)',
      'sale_product',
      'unité',
      1800,
      3500,
      20,
      85,
      locMainId,
      'BATCH-VTE-2026A',
      ['poultry'],
    );

    // Smart Feeding Program & Plan for POR-001
    const progFeedId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO program_templates (organization_id, farm_id, category, species_id, production_type_id, code, name, description, created_by_user_id)
         VALUES ($1, $2, 'feeding', $3, $4, 'PRG-PORC-ALIM', 'Programme Alimentation Porcs A', 'Distribution matin et soir selon l''effectif vivant.', $5)
         RETURNING id`,
        [orgAId, farmAId, spA.pig.speciesId, spA.pig.prodTypes.fattening, ownerAId],
      )
    ).rows[0].id;
    const progFeedVerId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO program_versions (organization_id, program_template_id, version_number, rules_json, change_summary, published_by_user_id)
         VALUES ($1, $2, 1, $3::jsonb, 'Version initiale démonstration', $4) RETURNING id`,
        [
          orgAId,
          progFeedId,
          JSON.stringify({
            activity: 'feeding',
            productId: prodPigFeed.productId,
            quantityPerAnimal: 1.5,
            unit: 'kg',
            frequency: 'daily',
            times: ['07:30', '16:30'],
            instructions: [
              "Vérifier l'aliment indiqué (Aliment Porc Croissance).",
              'Donner la quantité prévue dans les auges propres.',
              'Saisir la quantité réellement distribuée.',
              'Confirmer le travail.',
            ],
            reminderOffsetsDays: [0],
            requiresApproval: true,
          }),
          ownerAId,
        ],
      )
    ).rows[0].id;

    await tx.client.query(
      `INSERT INTO lot_program_assignments (organization_id, farm_id, lot_id, program_template_id, program_version_id, assigned_to_user_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orgAId, farmAId, lotPor001Id, progFeedId, progFeedVerId, pigWorkerId],
    );

    const feedPlanId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO feeding_plans (organization_id, farm_id, lot_id, program_version_id, feed_name, product_id, quantity_per_unit, unit, calculation_basis, frequency_per_day, instructions, responsible_user_id)
         VALUES ($1, $2, $3, $4, 'Aliment Porc Croissance', $5, 1.5, 'kg', 'per_animal', 2, 'Distribuer 1,5 kg par porc réparti en 2 repas.', $6)
         RETURNING id`,
        [orgAId, farmAId, lotPor001Id, progFeedVerId, prodPigFeed.productId, pigWorkerId],
      )
    ).rows[0].id;

    // Sample historical feeding log + lot cost allocation
    await tx.client.query(
      `INSERT INTO feeding_logs (organization_id, farm_id, lot_id, feeding_plan_id, product_id, batch_id, planned_qty, actual_qty, unit, cost_minor, currency, status, distributed_by_user_id, distributed_at)
       VALUES ($1, $2, $3, $4, $5, $6, 150, 150, 'kg', 57000, 'XOF', 'completed', $7, NOW() - INTERVAL '1 day')`,
      [orgAId, farmAId, lotPor001Id, feedPlanId, prodPigFeed.productId, prodPigFeed.batchId, pigWorkerId],
    );
    await tx.client.query(
      `INSERT INTO lot_cost_allocations (organization_id, farm_id, lot_id, category, amount_minor, currency, source_type, source_id, description)
       VALUES ($1, $2, $3, 'feed', 57000, 'XOF', 'feeding_log', 'demo-seed', 'Aliment Porc Croissance (150 kg)')`,
      [orgAId, farmAId, lotPor001Id],
    );

    // Health Protocols & Demo Health Schedule (Explicitly labeled DEMO example)
    const protoPigId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO health_protocols (organization_id, species_id, name_fr, name_en, protocol_type, product_name, dosage_instruction, route, interval_days, withdrawal_days, requires_vet_approval, is_demo_example, notes)
         VALUES ($1, $2, 'Contrôle sanitaire & soin préventif [EXEMPLE DÉMO]', 'Preventive health check [DEMO EXAMPLE]', 'vaccination', 'Soin Préventif Exemple [DÉMO]', 'Selon protocole validé par le vétérinaire', 'Injection', 90, 14, TRUE, TRUE, 'Données de démonstration fictives — toujours suivre la prescription vétérinaire réelle.')
         RETURNING id`,
        [orgAId, spA.pig.speciesId],
      )
    ).rows[0].id;

    const healthSchedId = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO health_schedules (organization_id, farm_id, lot_id, protocol_id, title, action_type, status, planned_count, treated_count, scheduled_for, requires_vet_approval, approved_by_user_id, approved_at, dedup_key)
         VALUES ($1, $2, $3, $4, 'Contrôle sanitaire POR-001 [DÉMO]', 'checkup', 'approved', 100, 0, NOW() + INTERVAL '2 days', TRUE, $5, NOW(), 'demo-health-por001')
         RETURNING id`,
        [orgAId, farmAId, lotPor001Id, protoPigId, vetAId],
      )
    ).rows[0].id;

    // Tasks for Workers (Pig Worker & Poultry Worker)
    await tx.client.query(
      `INSERT INTO scheduled_tasks (
         organization_id, farm_id, lot_id, building_id, program_version_id, product_id,
         task_type, title, instructions_steps, planned_qty, unit, animal_count_snapshot,
         priority, status, due_at, assigned_to_user_id, requires_approval, requires_quantity, dedup_key
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         'feeding', 'Vérifier la nourriture — Porcs A',
         '["Vérifier l''aliment indiqué (Aliment Porc Croissance).","Donner la quantité prévue (75 kg matin).","Saisir la quantité réellement distribuée.","Confirmer."]'::jsonb,
         75, 'kg', 100, 'high', 'todo', NOW(), $7, TRUE, TRUE, 'demo-task-pig-feed-today'
       )`,
      [orgAId, farmAId, lotPor001Id, bPor1, progFeedVerId, prodPigFeed.productId, pigWorkerId],
    );

    await tx.client.query(
      `INSERT INTO scheduled_tasks (
         organization_id, farm_id, lot_id, building_id, health_schedule_id,
         task_type, title, instructions_steps, animal_count_snapshot,
         priority, status, due_at, assigned_to_user_id, requires_approval, requires_quantity, dedup_key
       ) VALUES (
         $1, $2, $3, $4, $5,
         'health', 'Faire un contrôle sanitaire — Porcs A',
         '["Observer l''appétit et le comportement des 100 porcs.","Vérifier l''abreuvement.","Signaler tout animal abattu ou isolé."]'::jsonb,
         100, 'urgent', 'todo', NOW(), $6, TRUE, FALSE, 'demo-task-pig-health-today'
       )`,
      [orgAId, farmAId, lotPor001Id, bPor1, healthSchedId, pigWorkerId],
    );

    await tx.client.query(
      `INSERT INTO scheduled_tasks (
         organization_id, farm_id, lot_id, building_id, product_id,
         task_type, title, instructions_steps, planned_qty, unit, animal_count_snapshot,
         priority, status, due_at, assigned_to_user_id, requires_approval, requires_quantity, dedup_key
       ) VALUES (
         $1, $2, $3, $4, $5,
         'feeding', 'Donner à manger — Poulets de chair Lot 1',
         '["Vérifier l''aliment Poulet Démarrage.","Distribuer 22 kg dans les mangeoires.","Vérifier la température du poulailler."]'::jsonb,
         22, 'kg', 200, 'normal', 'todo', NOW(), $6, TRUE, TRUE, 'demo-task-poultry-feed-today'
       )`,
      [orgAId, farmAId, lotVol001Id, bVol1, prodPoultryFeed.productId, poultryWorkerId],
    );

    // Notifications
    await tx.client.query(
      `INSERT INTO notifications (organization_id, farm_id, recipient_user_id, category, priority, title_fr, title_en, message_fr, message_en, deep_link, dedup_key)
       VALUES
       ($1, $2, $3, 'health', 'high', 'Contrôle sanitaire à confirmer', 'Health check pending confirmation', 'POR-001 : le contrôle sanitaire prévu aujourd''hui n''a pas encore été confirmé.', 'POR-001: today''s scheduled health check has not been confirmed yet.', '/tasks', 'demo-notif-owner-1'),
       ($1, $2, $4, 'task', 'normal', 'Tâche du jour assignée', 'Daily task assigned', 'POR-001 : donner 75 kg d''aliment dans Porcherie A.', 'POR-001: distribute 75 kg feed in Pig House A.', '/worker/tasks', 'demo-notif-worker-1')`,
      [orgAId, farmAId, ownerAId, pigWorkerId],
    );

    // Customers, Sales Order, Invoice, Payment, Expense, Smart Goal
    const cust1Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO customers (organization_id, name, company_name, category, phone, email, address)
         VALUES ($1, 'Hôtel Le Palmier [DÉMO]', 'Groupe Hôtelier Le Palmier', 'wholesale', '+225 07 00 11 22', 'achats@palmier.demo', 'Abidjan Plateau')
         RETURNING id`,
        [orgAId],
      )
    ).rows[0].id;

    const order1Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO sales_orders (organization_id, farm_id, customer_id, order_number, stage, currency, subtotal_minor, discount_minor, tax_minor, total_minor, created_by_user_id)
         VALUES ($1, $2, $3, 'CMD-2026-001', 'invoiced', 'XOF', 105000, 0, 0, 105000, $4) RETURNING id`,
        [orgAId, farmAId, cust1Id, ownerAId],
      )
    ).rows[0].id;

    await tx.client.query(
      `INSERT INTO sales_order_lines (organization_id, order_id, product_id, stock_location_id, description, quantity, unit, unit_price_minor, discount_minor, tax_rate_bps, line_total_minor)
       VALUES ($1, $2, $3, $4, 'Poulet de chair prêt (1,8 kg)', 30, 'unité', 3500, 0, 0, 105000)`,
      [orgAId, order1Id, prodBroilerSale.productId, locMainId],
    );

    const inv1Id = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO invoices (organization_id, farm_id, customer_id, order_id, invoice_number, status, currency, subtotal_minor, discount_minor, tax_minor, total_minor, paid_minor, issued_at, due_date, created_by_user_id)
         VALUES ($1, $2, $3, $4, 'FAC-2026-0001', 'partially_paid', 'XOF', 105000, 0, 0, 105000, 60000, NOW() - INTERVAL '3 days', CURRENT_DATE + INTERVAL '11 days', $5)
         RETURNING id`,
        [orgAId, farmAId, cust1Id, order1Id, ownerAId],
      )
    ).rows[0].id;

    await tx.client.query(
      `INSERT INTO invoice_lines (organization_id, invoice_id, description, quantity, unit, unit_price_minor, discount_minor, tax_rate_bps, line_total_minor)
       VALUES ($1, $2, 'Poulet de chair prêt (1,8 kg)', 30, 'unité', 3500, 0, 0, 105000)`,
      [orgAId, inv1Id],
    );

    await tx.client.query(
      `INSERT INTO payments (organization_id, invoice_id, amount_minor, currency, method, reference, received_by_user_id, received_at)
       VALUES ($1, $2, 60000, 'XOF', 'mobile_money', 'OM-DEMO-8821', $3, NOW() - INTERVAL '2 days')`,
      [orgAId, inv1Id, ownerAId],
    );

    await tx.client.query(
      `UPDATE invoice_settings SET next_sequence = 2 WHERE organization_id = $1`,
      [orgAId],
    );

    await tx.client.query(
      `INSERT INTO expenses (organization_id, farm_id, lot_id, category, description, amount_minor, currency, incurred_at, recorded_by_user_id)
       VALUES
       ($1, $2, $3, 'veterinary', 'Visite vétérinaire mensuelle [DÉMO]', 25000, 'XOF', NOW() - INTERVAL '5 days', $4),
       ($1, $2, NULL, 'staff', 'Main d''œuvre agricole semaine [DÉMO]', 95000, 'XOF', NOW() - INTERVAL '2 days', $4)`,
      [orgAId, farmAId, lotPor001Id, ownerAId],
    );

    await tx.client.query(
      `INSERT INTO kpi_goals (organization_id, farm_id, species_id, metric_key, title, target_value, unit, period_start, period_end, created_by_user_id)
       VALUES
       ($1, $2, $3, 'survival_rate', 'Taux de survie porcs >= 96%', 96, '%', CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + INTERVAL '30 days', $4),
       ($1, $2, NULL, 'task_completion_rate', 'Tâches réalisées à temps >= 90%', 90, '%', CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + INTERVAL '30 days', $4)`,
      [orgAId, farmAId, spA.pig.speciesId, ownerAId],
    );

    // Unused variable guard
    void lotPor002Id;
    void managerAId;
    void prodVaccine;
    void bIso1;

    // -------------------------------------------------------------------------
    // ORGANIZATION B: Domaine Horizon Vert [DÉMO B] (Tenant Isolation Fixture)
    // -------------------------------------------------------------------------
    const orgBRes = await tx.client.query<{ id: string }>(
      `INSERT INTO organizations (name, slug, country, default_currency, default_language, timezone, is_demo)
       VALUES ('Domaine Horizon Vert [DÉMO B]', 'domaine-horizon-vert-demo', 'FR', 'EUR', 'fr', 'Europe/Paris', TRUE)
       RETURNING id`,
    );
    const orgBId = orgBRes.rows[0].id;

    const farmBRes = await tx.client.query<{ id: string }>(
      `INSERT INTO farms (organization_id, code, name, country, currency, timezone, language)
       VALUES ($1, 'FRM-HV', 'Domaine Horizon Vert', 'FR', 'EUR', 'Europe/Paris', 'fr') RETURNING id`,
      [orgBId],
    );
    const farmBId = farmBRes.rows[0].id;

    const spB = await provisionOrgDefaults(tx, orgBId, farmBId, 'Domaine Horizon Vert [DÉMO B]', 'FR', 'EUR', 'fr');

    const bHv1 = (
      await tx.client.query<{ id: string }>(
        `INSERT INTO buildings (organization_id, farm_id, code, name, compatible_species_codes, max_capacity)
         VALUES ($1, $2, 'BAT-HV-1', 'Bâtiment Horizon 1', '["pig"]'::jsonb, 100) RETURNING id`,
        [orgBId, farmBId],
      )
    ).rows[0].id;

    const ownerBRes = await tx.client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, locale)
       VALUES ('owner@horizonvert.demo', $1, 'Claire Bernard', 'fr') RETURNING id`,
      [passwordHash],
    );
    const ownerBId = ownerBRes.rows[0].id;

    await tx.client.query(
      `INSERT INTO memberships (user_id, organization_id, role_id, status) VALUES ($1, $2, $3, 'active')`,
      [ownerBId, orgBId, roleMap.owner],
    );

    await tx.client.query(
      `INSERT INTO animal_lots (
         organization_id, farm_id, species_id, production_type_id, lifecycle_phase_id, building_id,
         code, name, tracking_mode, living_count, male_count, female_count, unknown_sex_count
       ) VALUES ($1, $2, $3, $4, $5, $6, 'HV-POR-01', 'Porcs Horizon B', 'group', 40, 20, 20, 0)`,
      [orgBId, farmBId, spB.pig.speciesId, spB.pig.prodTypes.fattening, spB.pig.phases.growth, bHv1],
    );

    // Keep ONLY species with real seeded animals active in demo organizations (others stay available via "+ Ajouter une espèce")
    await tx.client.query(
      `UPDATE species SET is_active = (code = ANY($2::text[])) WHERE organization_id = $1`,
      [orgAId, ['pig', 'poultry', 'cattle']],
    );
    await tx.client.query(
      `UPDATE species SET is_active = (code = ANY($2::text[])) WHERE organization_id = $1`,
      [orgBId, ['pig']],
    );

    return {
      orgAId,
      orgBId,
      farmAId,
      farmA2Id,
      farmBId,
      lotPor001Id,
      lotVol001Id,
      ownerAEmail: 'owner@soleildor.demo',
      ownerBEmail: 'owner@horizonvert.demo',
      pigWorkerEmail: 'worker.porcs@soleildor.demo',
      poultryWorkerEmail: 'worker.volailles@soleildor.demo',
    };
  });
}
