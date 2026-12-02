-- Packs 1 to 4: product photos, fattening targets, movement reconciliation fields,
-- age-milestone vaccination plans, and individual reproduction/gestation tracking.

ALTER TABLE stock_products
  ADD COLUMN IF NOT EXISTS photo_file_id UUID REFERENCES uploaded_files(id) ON DELETE SET NULL;

ALTER TABLE animal_lots
  ADD COLUMN IF NOT EXISTS target_weight_g INTEGER CHECK (target_weight_g IS NULL OR target_weight_g > 0),
  ADD COLUMN IF NOT EXISTS target_sale_date DATE;

ALTER TABLE scheduled_tasks
  ADD COLUMN IF NOT EXISTS reported_departed_qty INTEGER,
  ADD COLUMN IF NOT EXISTS reported_arrived_qty INTEGER,
  ADD COLUMN IF NOT EXISTS reported_discrepancy_reason TEXT NOT NULL DEFAULT '';

-- 1. Age-milestone vaccination & preventive health plans per species
CREATE TABLE IF NOT EXISTS vaccination_plan_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  protocol_id UUID REFERENCES health_protocols(id) ON DELETE SET NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  action_type TEXT NOT NULL DEFAULT 'vaccination' CHECK (action_type IN ('vaccination', 'treatment', 'deworming', 'checkup')),
  age_day INTEGER NOT NULL CHECK (age_day >= 0),
  requires_vet_approval BOOLEAN NOT NULL DEFAULT TRUE,
  withdrawal_days INTEGER NOT NULL DEFAULT 0 CHECK (withdrawal_days >= 0),
  notes TEXT NOT NULL DEFAULT '',
  is_demo_example BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vaccination_plan_steps_org_species_age
  ON vaccination_plan_steps (organization_id, species_id, age_day ASC);

ALTER TABLE vaccination_plan_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE vaccination_plan_steps FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON vaccination_plan_steps;
CREATE POLICY tenant_isolation_policy ON vaccination_plan_steps USING (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
) WITH CHECK (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
);

-- 2. Individual reproduction & gestation events (mating, pregnancy check, birth, abortion)
CREATE TABLE IF NOT EXISTS reproduction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  individual_animal_id UUID NOT NULL REFERENCES individual_animals(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('mating', 'pregnancy_check', 'birth', 'abortion')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_birth_date DATE,
  offspring_lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  born_alive INTEGER CHECK (born_alive IS NULL OR born_alive >= 0),
  stillborn INTEGER CHECK (stillborn IS NULL OR stillborn >= 0),
  notes TEXT NOT NULL DEFAULT '',
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reproduction_events_org_lot_ind
  ON reproduction_events (organization_id, lot_id, individual_animal_id, occurred_at DESC);

ALTER TABLE reproduction_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE reproduction_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON reproduction_events;
CREATE POLICY tenant_isolation_policy ON reproduction_events USING (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
) WITH CHECK (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fermaone_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON vaccination_plan_steps TO fermaone_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON reproduction_events TO fermaone_app;
  END IF;
END $$;

-- Idempotent demo seed backfill: vaccination plan examples & fattening targets
DO $$
DECLARE
  v_sp RECORD;
BEGIN
  PERFORM set_config('app.bypass_rls', 'on', true);

  -- Seed demo poultry & pig vaccination plan examples for demo organizations without steps yet
  FOR v_sp IN
    SELECT s.id AS species_id, s.organization_id, s.code
    FROM species s
    JOIN organizations o ON o.id = s.organization_id
    WHERE o.is_demo = TRUE AND s.code IN ('poultry', 'pig')
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM vaccination_plan_steps
      WHERE organization_id = v_sp.organization_id AND species_id = v_sp.species_id
    ) THEN
      IF v_sp.code = 'poultry' THEN
        INSERT INTO vaccination_plan_steps (
          organization_id, species_id, name_fr, name_en, action_type, age_day, requires_vet_approval, withdrawal_days, notes, is_demo_example, sort_order
        ) VALUES
          (v_sp.organization_id, v_sp.species_id, 'Vaccin Newcastle J+7 [Exemple à valider par votre vétérinaire]', 'Newcastle Vaccine D+7 [Example — vet approval required]', 'vaccination', 7, TRUE, 0, 'Eau de boisson — exemple de démonstration', TRUE, 1),
          (v_sp.organization_id, v_sp.species_id, 'Vaccin Gumboro J+14 [Exemple à valider par votre vétérinaire]', 'Gumboro Vaccine D+14 [Example — vet approval required]', 'vaccination', 14, TRUE, 0, 'Exemple à adapter avec votre vétérinaire', TRUE, 2),
          (v_sp.organization_id, v_sp.species_id, 'Rappel Newcastle J+21 [Exemple à valider par votre vétérinaire]', 'Newcastle Booster D+21 [Example — vet approval required]', 'vaccination', 21, TRUE, 0, 'Rappel préventif — exemple démo', TRUE, 3);
      ELSIF v_sp.code = 'pig' THEN
        INSERT INTO vaccination_plan_steps (
          organization_id, species_id, name_fr, name_en, action_type, age_day, requires_vet_approval, withdrawal_days, notes, is_demo_example, sort_order
        ) VALUES
          (v_sp.organization_id, v_sp.species_id, 'Vaccin post-sevrage J+21 [Exemple à valider par votre vétérinaire]', 'Post-weaning Vaccine D+21 [Example — vet approval required]', 'vaccination', 21, TRUE, 7, 'Protocole type à confirmer avec votre vétérinaire', TRUE, 1),
          (v_sp.organization_id, v_sp.species_id, 'Vermifuge croissance J+45 [Exemple à valider par votre vétérinaire]', 'Growth Deworming D+45 [Example — vet approval required]', 'deworming', 45, TRUE, 14, 'Exemple à valider par votre vétérinaire', TRUE, 2);
      END IF;
    END IF;
  END LOOP;

  -- Backfill realistic demo fattening targets on POR-001 and VOL-001 if still null
  UPDATE animal_lots
  SET target_weight_g = 95000,
      target_sale_date = (CURRENT_DATE + INTERVAL '45 days')::date
  WHERE code = 'POR-001' AND target_weight_g IS NULL;

  UPDATE animal_lots
  SET target_weight_g = 2200,
      target_sale_date = (CURRENT_DATE + INTERVAL '18 days')::date
  WHERE code = 'VOL-001' AND target_weight_g IS NULL;
END $$;
