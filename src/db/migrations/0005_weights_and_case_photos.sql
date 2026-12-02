-- Add photo evidence support to health_cases and create lot_weight_logs for weight tracking & growth curves

ALTER TABLE health_cases
  ADD COLUMN IF NOT EXISTS photo_file_id UUID REFERENCES uploaded_files(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS lot_weight_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sample_size INTEGER NOT NULL DEFAULT 1 CHECK (sample_size >= 1),
  average_weight_g INTEGER NOT NULL CHECK (average_weight_g > 0),
  min_weight_g INTEGER CHECK (min_weight_g IS NULL OR min_weight_g > 0),
  max_weight_g INTEGER CHECK (max_weight_g IS NULL OR max_weight_g > 0),
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lot_weight_logs_org_lot_date
  ON lot_weight_logs (organization_id, lot_id, measured_at DESC);

ALTER TABLE lot_weight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE lot_weight_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON lot_weight_logs;
CREATE POLICY tenant_isolation_policy ON lot_weight_logs USING (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
) WITH CHECK (
  current_setting('app.bypass_rls', true) = 'on'
  OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fermaone_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON lot_weight_logs TO fermaone_app;
  END IF;
END $$;

-- Idempotent demo seed backfill for POR-001 (only if POR-001 exists and has 0 weight logs)
DO $$
DECLARE
  v_lot RECORD;
  v_owner_id UUID;
BEGIN
  PERFORM set_config('app.bypass_rls', 'on', true);

  SELECT id, organization_id, farm_id
  INTO v_lot
  FROM animal_lots
  WHERE code = 'POR-001'
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_lot.id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM lot_weight_logs WHERE lot_id = v_lot.id
  ) THEN
    SELECT m.user_id INTO v_owner_id
    FROM memberships m
    JOIN roles r ON r.id = m.role_id
    WHERE m.organization_id = v_lot.organization_id AND r.code = 'owner'
    ORDER BY m.created_at ASC
    LIMIT 1;

    INSERT INTO lot_weight_logs (
      organization_id, farm_id, lot_id, measured_at, sample_size, average_weight_g, notes, recorded_by_user_id
    ) VALUES
      (v_lot.organization_id, v_lot.farm_id, v_lot.id, NOW() - INTERVAL '28 days', 20, 18500, 'Pesée entrée post-sevrage [DÉMO]', v_owner_id),
      (v_lot.organization_id, v_lot.farm_id, v_lot.id, NOW() - INTERVAL '14 days', 20, 27200, 'Contrôle croissance J+14 [DÉMO]', v_owner_id),
      (v_lot.organization_id, v_lot.farm_id, v_lot.id, NOW(), 20, 36400, 'Pesée intermédiaire J+28 [DÉMO]', v_owner_id);

    UPDATE animal_lots SET average_weight_g = 36400, updated_at = NOW() WHERE id = v_lot.id;
  END IF;
END $$;
