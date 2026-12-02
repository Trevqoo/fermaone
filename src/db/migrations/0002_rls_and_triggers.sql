-- FermaOne Row-Level Security (RLS) Policies & Audit Protection
-- Enforced even for table owners via FORCE ROW LEVEL SECURITY.
-- Tenant queries execute inside withTenantTransaction(orgId, userId, fn) which sets app.current_org_id.
-- Auth/Seed system operations execute inside withSystemTransaction(fn) which sets app.bypass_rls = 'on'.

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'memberships',
    'membership_scopes',
    'invitations',
    'audit_logs',
    'uploaded_files',
    'farms',
    'buildings',
    'species',
    'production_types',
    'lifecycle_phases',
    'animal_lots',
    'individual_animals',
    'animal_events',
    'animal_movements',
    'mortality_events',
    'suppliers',
    'stock_locations',
    'stock_products',
    'inventory_batches',
    'stock_balances',
    'stock_movements',
    'lot_cost_allocations',
    'program_templates',
    'program_versions',
    'lot_program_assignments',
    'health_protocols',
    'health_cases',
    'health_schedules',
    'treatment_administrations',
    'isolation_records',
    'feeding_plans',
    'task_definitions',
    'scheduled_tasks',
    'feeding_logs',
    'task_submissions',
    'reminders',
    'notifications',
    'notification_preferences',
    'customers',
    'sales_orders',
    'sales_order_lines',
    'stock_reservations',
    'deliveries',
    'internal_transfers',
    'invoice_settings',
    'invoices',
    'invoice_lines',
    'payments',
    'credit_notes',
    'expenses',
    'kpi_goals',
    'offline_sync_operations',
    'user_sessions'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I USING (
        current_setting(''app.bypass_rls'', true) = ''on''
        OR organization_id = NULLIF(current_setting(''app.current_org_id'', true), '''')::uuid
      ) WITH CHECK (
        current_setting(''app.bypass_rls'', true) = ''on''
        OR organization_id = NULLIF(current_setting(''app.current_org_id'', true), '''')::uuid
      );',
      tbl
    );
  END LOOP;
END $$;

-- Roles table allows reading global system role templates (organization_id IS NULL) and tenant custom roles
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS roles_select_policy ON roles;
CREATE POLICY roles_select_policy ON roles
  FOR SELECT USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR organization_id IS NULL
    OR organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
  );
DROP POLICY IF EXISTS roles_write_policy ON roles;
CREATE POLICY roles_write_policy ON roles
  FOR ALL USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR (organization_id IS NOT NULL AND organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  ) WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR (organization_id IS NOT NULL AND organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  );

-- Append-only guard for audit_logs (prevent UPDATE or DELETE)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
