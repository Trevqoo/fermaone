-- FermaOne PostgreSQL Initial Schema
-- Strict multi-tenant isolation, integer minor-unit money, and domain invariants.
-- Uses built-in PostgreSQL 13+ gen_random_uuid().

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 1. IDENTITY, AUTHENTICATION & RBAC
-- ============================================================================

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL DEFAULT 'CI',
  default_currency TEXT NOT NULL DEFAULT 'XOF',
  default_language TEXT NOT NULL DEFAULT 'fr' CHECK (default_language IN ('fr', 'en')),
  timezone TEXT NOT NULL DEFAULT 'Africa/Abidjan',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  custom_fields_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  locale TEXT NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en')),
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_enc TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permissions (
  key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label_fr TEXT NOT NULL,
  label_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_owner_only BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_org_code
  ON roles (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_org ON memberships(organization_id);

-- ============================================================================
-- 2. FARMS, BUILDINGS, SPECIES & LIFECYCLE PHASES
-- ============================================================================

CREATE TABLE IF NOT EXISTS farms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'CI',
  currency TEXT NOT NULL DEFAULT 'XOF',
  timezone TEXT NOT NULL DEFAULT 'Africa/Abidjan',
  language TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en')),
  address TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE INDEX IF NOT EXISTS idx_farms_org ON farms(organization_id);

CREATE TABLE IF NOT EXISTS buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  building_type TEXT NOT NULL DEFAULT 'livestock',
  compatible_species_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_capacity INTEGER NOT NULL DEFAULT 100 CHECK (max_capacity >= 0),
  is_isolation BOOLEAN NOT NULL DEFAULT FALSE,
  health_restriction_note TEXT NOT NULL DEFAULT '',
  map_x INTEGER NOT NULL DEFAULT 0,
  map_y INTEGER NOT NULL DEFAULT 0,
  map_w INTEGER NOT NULL DEFAULT 1,
  map_h INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, farm_id, code)
);

CREATE INDEX IF NOT EXISTS idx_buildings_org_farm ON buildings(organization_id, farm_id);

CREATE TABLE IF NOT EXISTS species (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  icon_key TEXT NOT NULL DEFAULT 'custom',
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS production_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'meat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, species_id, code)
);

CREATE TABLE IF NOT EXISTS lifecycle_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  production_type_id UUID REFERENCES production_types(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  min_age_days INTEGER NOT NULL DEFAULT 0 CHECK (min_age_days >= 0),
  target_age_days INTEGER CHECK (target_age_days IS NULL OR target_age_days >= 0),
  target_weight_g INTEGER CHECK (target_weight_g IS NULL OR target_weight_g >= 0),
  sex_filter TEXT NOT NULL DEFAULT 'all' CHECK (sex_filter IN ('all', 'male', 'female')),
  default_building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, species_id, code)
);

-- ============================================================================
-- 3. SESSIONS, SCOPES, INVITATIONS & AUDIT
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  active_farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  device_label TEXT NOT NULL DEFAULT 'Web Browser',
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_values JSONB,
  new_values JSONB,
  reason TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_logs(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS uploaded_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  storage_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. LIVESTOCK LOTS, INDIVIDUALS, MOVEMENTS & MORTALITY
-- ============================================================================

CREATE TABLE IF NOT EXISTS animal_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE RESTRICT,
  production_type_id UUID REFERENCES production_types(id) ON DELETE SET NULL,
  lifecycle_phase_id UUID REFERENCES lifecycle_phases(id) ON DELETE SET NULL,
  building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  parent_lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  root_lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  tracking_mode TEXT NOT NULL DEFAULT 'group' CHECK (tracking_mode IN ('group', 'individual')),
  living_count INTEGER NOT NULL DEFAULT 0 CHECK (living_count >= 0),
  male_count INTEGER NOT NULL DEFAULT 0 CHECK (male_count >= 0),
  female_count INTEGER NOT NULL DEFAULT 0 CHECK (female_count >= 0),
  unknown_sex_count INTEGER NOT NULL DEFAULT 0 CHECK (unknown_sex_count >= 0),
  is_isolated BOOLEAN NOT NULL DEFAULT FALSE,
  health_status TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'observation', 'in_treatment', 'isolated', 'restricted')),
  birth_date DATE,
  approximate_age_days INTEGER CHECK (approximate_age_days IS NULL OR approximate_age_days >= 0),
  age_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  arrival_date DATE NOT NULL DEFAULT CURRENT_DATE,
  average_weight_g INTEGER CHECK (average_weight_g IS NULL OR average_weight_g >= 0),
  origin TEXT NOT NULL DEFAULT '',
  withdrawal_until TIMESTAMPTZ,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'archived')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code),
  CONSTRAINT chk_lot_sex_reconciliation CHECK (male_count + female_count + unknown_sex_count = living_count)
);

CREATE INDEX IF NOT EXISTS idx_lots_org_farm ON animal_lots(organization_id, farm_id);
CREATE INDEX IF NOT EXISTS idx_lots_building ON animal_lots(building_id);

CREATE TABLE IF NOT EXISTS membership_scopes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  membership_id UUID NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE CASCADE,
  species_id UUID REFERENCES species(id) ON DELETE CASCADE,
  building_id UUID REFERENCES buildings(id) ON DELETE CASCADE,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scopes_membership ON membership_scopes(membership_id);

CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  species_id UUID REFERENCES species(id) ON DELETE SET NULL,
  building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS individual_animals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  tag_number TEXT NOT NULL,
  qr_code TEXT NOT NULL,
  rfid_code TEXT,
  name TEXT NOT NULL DEFAULT '',
  sex TEXT NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male', 'female', 'unknown')),
  birth_date DATE,
  approximate_age_days INTEGER CHECK (approximate_age_days IS NULL OR approximate_age_days >= 0),
  age_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  weight_g INTEGER CHECK (weight_g IS NULL OR weight_g >= 0),
  origin TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'alive' CHECK (status IN ('alive', 'isolated', 'sold', 'deceased', 'missing')),
  is_isolated BOOLEAN NOT NULL DEFAULT FALSE,
  withdrawal_until TIMESTAMPTZ,
  reproduction_notes TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, tag_number),
  UNIQUE (organization_id, qr_code)
);

CREATE INDEX IF NOT EXISTS idx_individuals_lot ON individual_animals(lot_id);

CREATE TABLE IF NOT EXISTS animal_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  individual_animal_id UUID REFERENCES individual_animals(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS animal_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('phase_transition', 'transfer', 'isolation', 'reintegration', 'split', 'correction')),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('recommended', 'planned', 'in_progress', 'confirmed', 'cancelled')),
  source_lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  destination_building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  destination_lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  destination_phase_id UUID REFERENCES lifecycle_phases(id) ON DELETE SET NULL,
  planned_qty INTEGER NOT NULL CHECK (planned_qty > 0),
  departed_qty INTEGER CHECK (departed_qty IS NULL OR departed_qty >= 0),
  arrived_qty INTEGER CHECK (arrived_qty IS NULL OR arrived_qty >= 0),
  discrepancy_qty INTEGER NOT NULL DEFAULT 0 CHECK (discrepancy_qty >= 0),
  discrepancy_reason TEXT NOT NULL DEFAULT '',
  override_compatibility BOOLEAN NOT NULL DEFAULT FALSE,
  override_capacity BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  requested_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  cancelled_reason TEXT NOT NULL DEFAULT '',
  corrected_movement_id UUID REFERENCES animal_movements(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movements_org_status ON animal_movements(organization_id, status);

CREATE TABLE IF NOT EXISTS mortality_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  individual_animal_id UUID REFERENCES individual_animals(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  male_qty INTEGER NOT NULL DEFAULT 0 CHECK (male_qty >= 0),
  female_qty INTEGER NOT NULL DEFAULT 0 CHECK (female_qty >= 0),
  unknown_sex_qty INTEGER NOT NULL DEFAULT 0 CHECK (unknown_sex_qty >= 0),
  cause TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_mortality_sex_sum CHECK (male_qty + female_qty + unknown_sex_qty = quantity)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mortality_unique_individual
  ON mortality_events (organization_id, individual_animal_id)
  WHERE individual_animal_id IS NOT NULL;

-- ============================================================================
-- 5. SUPPLIERS & INVENTORY (Referenced by Health & Feeding)
-- ============================================================================

CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE CASCADE,
  building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK (location_type IN ('main_warehouse', 'farm_warehouse', 'building', 'treatment', 'restaurant', 'other')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS stock_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  sku TEXT NOT NULL,
  qr_code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('feed', 'veterinary', 'vaccine', 'equipment', 'supplies', 'packaging', 'sale_product')),
  unit TEXT NOT NULL DEFAULT 'kg',
  purchase_cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (purchase_cost_minor >= 0),
  sale_price_minor BIGINT NOT NULL DEFAULT 0 CHECK (sale_price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  min_threshold NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (min_threshold >= 0),
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, sku),
  UNIQUE (organization_id, qr_code)
);

CREATE TABLE IF NOT EXISTS inventory_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES stock_products(id) ON DELETE CASCADE,
  batch_number TEXT NOT NULL,
  expires_at DATE,
  unit_cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, product_id, batch_number)
);

CREATE TABLE IF NOT EXISTS stock_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES stock_products(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  stock_location_id UUID NOT NULL REFERENCES stock_locations(id) ON DELETE CASCADE,
  on_hand_qty NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
  reserved_qty NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_reserved_lte_on_hand CHECK (reserved_qty <= on_hand_qty)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_balances_unique
  ON stock_balances (organization_id, product_id, COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid), stock_location_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  product_id UUID NOT NULL REFERENCES stock_products(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('receive', 'issue', 'transfer', 'adjust', 'damage_expire', 'sale_delivery', 'internal_transfer')),
  quantity NUMERIC(14, 3) NOT NULL,
  unit TEXT NOT NULL,
  unit_cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  total_cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (total_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  from_location_id UUID REFERENCES stock_locations(id) ON DELETE SET NULL,
  to_location_id UUID REFERENCES stock_locations(id) ON DELETE SET NULL,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  reference_type TEXT NOT NULL DEFAULT '',
  reference_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_org_time ON stock_movements(organization_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS lot_cost_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('feed', 'veterinary', 'purchase', 'other')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. SMART PROGRAMS, HEALTH, FEEDING & UNIFIED TASK ENGINE
-- ============================================================================

CREATE TABLE IF NOT EXISTS program_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('feeding', 'health', 'routine')),
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE RESTRICT,
  production_type_id UUID REFERENCES production_types(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  current_version INTEGER NOT NULL DEFAULT 1,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS program_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  program_template_id UUID NOT NULL REFERENCES program_templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  rules_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  change_summary TEXT NOT NULL DEFAULT '',
  published_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (program_template_id, version_number)
);

CREATE TABLE IF NOT EXISTS lot_program_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  program_template_id UUID NOT NULL REFERENCES program_templates(id) ON DELETE CASCADE,
  program_version_id UUID NOT NULL REFERENCES program_versions(id) ON DELETE RESTRICT,
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paused_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lot_id, program_template_id)
);

CREATE TABLE IF NOT EXISTS health_protocols (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  species_id UUID NOT NULL REFERENCES species(id) ON DELETE RESTRICT,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  protocol_type TEXT NOT NULL CHECK (protocol_type IN ('vaccination', 'treatment', 'deworming', 'checkup')),
  product_name TEXT NOT NULL DEFAULT '',
  dosage_instruction TEXT NOT NULL DEFAULT '',
  route TEXT NOT NULL DEFAULT '',
  interval_days INTEGER CHECK (interval_days IS NULL OR interval_days >= 0),
  withdrawal_days INTEGER NOT NULL DEFAULT 0 CHECK (withdrawal_days >= 0),
  requires_vet_approval BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo_example BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS health_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  individual_animal_id UUID REFERENCES individual_animals(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  symptoms TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'moderate' CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
  affected_count INTEGER NOT NULL DEFAULT 1 CHECK (affected_count > 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_treatment', 'monitoring', 'recovered', 'closed_loss')),
  diagnosis_note TEXT NOT NULL DEFAULT '',
  reported_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_vet_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS health_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  protocol_id UUID REFERENCES health_protocols(id) ON DELETE SET NULL,
  program_version_id UUID REFERENCES program_versions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('vaccination', 'treatment', 'deworming', 'checkup')),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'approved', 'due', 'in_progress', 'partially_completed', 'completed', 'postponed', 'blocked', 'cancelled')),
  planned_count INTEGER NOT NULL CHECK (planned_count > 0),
  treated_count INTEGER NOT NULL DEFAULT 0 CHECK (treated_count >= 0),
  scheduled_for TIMESTAMPTZ NOT NULL,
  requires_vet_approval BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  dedup_key TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_health_sched_dedup
  ON health_schedules (organization_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS treatment_administrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  health_schedule_id UUID REFERENCES health_schedules(id) ON DELETE SET NULL,
  health_case_id UUID REFERENCES health_cases(id) ON DELETE SET NULL,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  individual_animal_id UUID REFERENCES individual_animals(id) ON DELETE SET NULL,
  treated_count INTEGER NOT NULL CHECK (treated_count > 0),
  product_id UUID REFERENCES stock_products(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL DEFAULT '',
  dosage_note TEXT NOT NULL DEFAULT '',
  withdrawal_days INTEGER NOT NULL DEFAULT 0 CHECK (withdrawal_days >= 0),
  withdrawal_until TIMESTAMPTZ,
  outcome_note TEXT NOT NULL DEFAULT '',
  administered_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  administered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS isolation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  origin_lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  isolation_lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  isolation_building_id UUID NOT NULL REFERENCES buildings(id) ON DELETE RESTRICT,
  health_case_id UUID REFERENCES health_cases(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reintegrated', 'closed')),
  isolated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recovered_at TIMESTAMPTZ,
  recovery_checked_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recovery_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feeding_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  program_version_id UUID REFERENCES program_versions(id) ON DELETE SET NULL,
  feed_name TEXT NOT NULL,
  product_id UUID REFERENCES stock_products(id) ON DELETE SET NULL,
  quantity_per_unit NUMERIC(14, 3) NOT NULL CHECK (quantity_per_unit > 0),
  unit TEXT NOT NULL DEFAULT 'kg',
  calculation_basis TEXT NOT NULL DEFAULT 'per_animal' CHECK (calculation_basis IN ('per_animal', 'per_group', 'weight_based')),
  frequency_per_day INTEGER NOT NULL DEFAULT 2 CHECK (frequency_per_day >= 1),
  scheduled_times JSONB NOT NULL DEFAULT '["07:30","16:30"]'::jsonb,
  instructions TEXT NOT NULL DEFAULT '',
  responsible_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  program_version_id UUID REFERENCES program_versions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  instructions_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  task_type TEXT NOT NULL CHECK (task_type IN ('feeding', 'health', 'movement', 'checkup', 'stock', 'maintenance', 'custom')),
  recurrence TEXT NOT NULL DEFAULT 'once' CHECK (recurrence IN ('once', 'daily', 'weekly', 'custom')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  requires_photo BOOLEAN NOT NULL DEFAULT FALSE,
  requires_quantity BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_offsets_days JSONB NOT NULL DEFAULT '[0,1,3]'::jsonb,
  escalate_after_hours INTEGER NOT NULL DEFAULT 12,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  building_id UUID REFERENCES buildings(id) ON DELETE SET NULL,
  program_version_id UUID REFERENCES program_versions(id) ON DELETE SET NULL,
  task_definition_id UUID REFERENCES task_definitions(id) ON DELETE SET NULL,
  health_schedule_id UUID REFERENCES health_schedules(id) ON DELETE SET NULL,
  movement_id UUID REFERENCES animal_movements(id) ON DELETE SET NULL,
  product_id UUID REFERENCES stock_products(id) ON DELETE SET NULL,
  task_type TEXT NOT NULL CHECK (task_type IN ('feeding', 'health', 'movement', 'checkup', 'stock', 'maintenance', 'custom')),
  title TEXT NOT NULL,
  instructions_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  planned_qty NUMERIC(14, 3),
  unit TEXT NOT NULL DEFAULT '',
  animal_count_snapshot INTEGER,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'submitted', 'partially_completed', 'approved', 'blocked', 'overdue', 'cancelled')),
  due_at TIMESTAMPTZ NOT NULL,
  started_at TIMESTAMPTZ,
  assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  requires_photo BOOLEAN NOT NULL DEFAULT FALSE,
  requires_quantity BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_offsets_days JSONB NOT NULL DEFAULT '[0,1]'::jsonb,
  dedup_key TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_dedup
  ON scheduled_tasks (organization_id, dedup_key)
  WHERE dedup_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_org_due ON scheduled_tasks(organization_id, due_at);

CREATE TABLE IF NOT EXISTS feeding_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES animal_lots(id) ON DELETE CASCADE,
  feeding_plan_id UUID REFERENCES feeding_plans(id) ON DELETE SET NULL,
  task_id UUID REFERENCES scheduled_tasks(id) ON DELETE SET NULL,
  product_id UUID REFERENCES stock_products(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  planned_qty NUMERIC(14, 3) NOT NULL DEFAULT 0,
  actual_qty NUMERIC(14, 3) NOT NULL CHECK (actual_qty >= 0),
  unit TEXT NOT NULL DEFAULT 'kg',
  cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial', 'shortage_deferred')),
  notes TEXT NOT NULL DEFAULT '',
  distributed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  distributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES scheduled_tasks(id) ON DELETE CASCADE,
  submitted_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('completed', 'partially_completed', 'blocked')),
  actual_qty NUMERIC(14, 3),
  unit TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  evidence_file_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_offline_synced BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'revision_requested')),
  rejection_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  task_id UUID REFERENCES scheduled_tasks(id) ON DELETE CASCADE,
  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  escalate_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  offset_days INTEGER NOT NULL DEFAULT 0,
  remind_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'cancelled', 'failed')),
  sent_at TIMESTAMPTZ,
  dedup_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_dedup
  ON reminders (organization_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general',
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  title_fr TEXT NOT NULL,
  title_en TEXT NOT NULL,
  message_fr TEXT NOT NULL,
  message_en TEXT NOT NULL,
  deep_link TEXT NOT NULL DEFAULT '/notifications',
  dedup_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedup
  ON notifications (organization_id, recipient_user_id, dedup_key)
  WHERE dedup_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, read_at, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  overdue_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  health_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  stock_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  finance_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id)
);

-- ============================================================================
-- 7. COMMERCE, CRM, INVOICING, INTERNAL TRANSFERS & EXPENSES
-- ============================================================================

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  company_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'standard',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  order_number TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'quote' CHECK (stage IN ('quote', 'order', 'reserved', 'preparing', 'delivered', 'invoiced', 'paid', 'cancelled')),
  currency TEXT NOT NULL DEFAULT 'XOF',
  subtotal_minor BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor BIGINT NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, order_number)
);

CREATE TABLE IF NOT EXISTS sales_order_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES stock_products(id) ON DELETE RESTRICT,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE RESTRICT,
  stock_location_id UUID REFERENCES stock_locations(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'unit',
  unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0),
  line_total_minor BIGINT NOT NULL CHECK (line_total_minor >= 0)
);

CREATE TABLE IF NOT EXISTS stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  order_line_id UUID NOT NULL REFERENCES sales_order_lines(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES stock_products(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  stock_location_id UUID NOT NULL REFERENCES stock_locations(id) ON DELETE RESTRICT,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fulfilled', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  delivery_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('preparing', 'confirmed')),
  delivered_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS internal_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES stock_products(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES inventory_batches(id) ON DELETE SET NULL,
  from_location_id UUID NOT NULL REFERENCES stock_locations(id) ON DELETE RESTRICT,
  to_location_id UUID NOT NULL REFERENCES stock_locations(id) ON DELETE RESTRICT,
  business_unit_name TEXT NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  internal_cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (internal_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  is_external_revenue BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_external_revenue = FALSE),
  notes TEXT NOT NULL DEFAULT '',
  transferred_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  transferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoice_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  logo_svg_or_url TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'CI',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  registration_number TEXT NOT NULL DEFAULT '',
  default_currency TEXT NOT NULL DEFAULT 'XOF',
  tax_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (default_tax_rate_bps >= 0),
  payment_terms_days INTEGER NOT NULL DEFAULT 14 CHECK (payment_terms_days >= 0),
  bank_details TEXT NOT NULL DEFAULT '',
  invoice_prefix TEXT NOT NULL DEFAULT 'FAC',
  next_sequence INTEGER NOT NULL DEFAULT 1 CHECK (next_sequence >= 1),
  footer_terms TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'partially_paid', 'paid', 'credited', 'void')),
  currency TEXT NOT NULL DEFAULT 'XOF',
  subtotal_minor BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor BIGINT NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  paid_minor BIGINT NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  issued_at TIMESTAMPTZ,
  due_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'unit',
  unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0),
  line_total_minor BIGINT NOT NULL CHECK (line_total_minor >= 0)
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  method TEXT NOT NULL DEFAULT 'transfer' CHECK (method IN ('cash', 'mobile_money', 'transfer', 'card', 'check')),
  reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  received_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  credit_number TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  reason TEXT NOT NULL DEFAULT '',
  issued_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, credit_number)
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id UUID REFERENCES animal_lots(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('feed', 'veterinary', 'staff', 'purchase', 'utilities', 'other')),
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  incurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. ANALYTICS GOALS & OFFLINE SYNC IDEMPOTENCY
-- ============================================================================

CREATE TABLE IF NOT EXISTS kpi_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  farm_id UUID REFERENCES farms(id) ON DELETE SET NULL,
  species_id UUID REFERENCES species(id) ON DELETE SET NULL,
  metric_key TEXT NOT NULL,
  title TEXT NOT NULL,
  target_value NUMERIC(14, 3) NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offline_sync_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'conflict', 'rejected')),
  conflict_reason TEXT NOT NULL DEFAULT '',
  server_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  local_timestamp TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, operation_id)
);
