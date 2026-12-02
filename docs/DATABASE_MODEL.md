# FermaOne — Database Model & Invariants

## 1. Entity Groups

### Identity, Security & Multi-Tenancy
- `organizations` (`id`, `name`, `slug`, `country`, `default_currency`, `default_language`, `timezone`, `is_demo`)
- `users` (`id`, `email` UNIQUE, `password_hash`, `full_name`, `phone`, `locale`, `theme`, `mfa_enabled`, `mfa_secret_enc`)
- `user_sessions` (`id`, `user_id`, `organization_id`, `active_farm_id`, `device_label`, `revoked_at`, `expires_at`)
- `password_reset_tokens` (`id`, `user_id`, `token_hash`, `expires_at`, `used_at`)
- `roles` (`id`, `organization_id` nullable for built-in templates, `code`, `name`, `is_system`, `is_owner_only`)
- `permissions` (`key` PK, `category`, `label_fr`, `label_en`)
- `role_permissions` (`role_id`, `permission_key`)
- `memberships` (`id`, `user_id`, `organization_id`, `role_id`, `status`) — UNIQUE `(user_id, organization_id)`
- `membership_scopes` (`id`, `membership_id`, `farm_id`, `species_id`, `building_id`, `lot_id`)
- `invitations` (`id`, `organization_id`, `email`, `role_id`, `farm_id`, `token_hash`, `expires_at`, `accepted_at`)
- `audit_logs` (`id`, `organization_id`, `farm_id`, `actor_user_id`, `event_type`, `entity_type`, `entity_id`, `previous_values`, `new_values`, `reason`, `created_at`) — append-only
- `notifications` (`id`, `organization_id`, `farm_id`, `recipient_user_id`, `priority`, `category`, `title_fr`, `title_en`, `message_fr`, `message_en`, `deep_link`, `dedup_key`, `read_at`)
- `notification_preferences` (`id`, `organization_id`, `user_id`, `in_app_enabled`, `push_enabled`, `overdue_alerts`, `health_alerts`, `stock_alerts`, `quiet_hours_start`, `quiet_hours_end`)
- `uploaded_files` (`id`, `organization_id`, `uploaded_by_user_id`, `filename`, `mime_type`, `size_bytes`, `storage_path`, `sha256`)

### Farms, Buildings & Livestock
- `farms` (`id`, `organization_id`, `name`, `code`, `country`, `currency`, `timezone`, `language`, `address`)
- `buildings` (`id`, `organization_id`, `farm_id`, `code`, `name`, `compatible_species_codes` jsonb, `max_capacity`, `is_isolation`, `health_restriction_note`, `map_x`, `map_y`, `map_w`, `map_h`)
- `species` (`id`, `organization_id`, `code`, `name_fr`, `name_en`, `icon_key`, `is_custom`)
- `production_types` (`id`, `organization_id`, `species_id`, `code`, `name_fr`, `name_en`, `purpose`)
- `lifecycle_phases` (`id`, `organization_id`, `species_id`, `production_type_id`, `name_fr`, `name_en`, `sort_order`, `min_age_days`, `target_age_days`, `target_weight_g`, `sex_filter`, `default_building_id`, `requires_approval`)
- `animal_lots` (`id`, `organization_id`, `farm_id`, `species_id`, `production_type_id`, `lifecycle_phase_id`, `building_id`, `parent_lot_id`, `root_lot_id`, `code`, `name`, `tracking_mode`, `living_count`, `male_count`, `female_count`, `unknown_sex_count`, `is_isolated`, `health_status`, `birth_date`, `approximate_age_days`, `age_unknown`, `average_weight_g`, `withdrawal_until`, `status`, `version`)
- `individual_animals` (`id`, `organization_id`, `lot_id`, `tag_number`, `qr_code`, `rfid_code`, `sex`, `birth_date`, `approximate_age_days`, `weight_g`, `origin`, `status`, `reproduction_notes`)
- `animal_events` (`id`, `organization_id`, `farm_id`, `lot_id`, `individual_animal_id`, `event_type`, `quantity`, `payload`, `actor_user_id`, `occurred_at`)
- `animal_movements` (`id`, `organization_id`, `farm_id`, `movement_type`, `status`, `source_lot_id`, `destination_building_id`, `destination_lot_id`, `destination_phase_id`, `planned_qty`, `departed_qty`, `arrived_qty`, `discrepancy_qty`, `discrepancy_reason`, `override_compatibility`, `assigned_to_user_id`, `requested_by_user_id`, `confirmed_by_user_id`, `confirmed_at`, `corrected_movement_id`)
- `mortality_events` (`id`, `organization_id`, `farm_id`, `lot_id`, `individual_animal_id`, `quantity`, `sex`, `cause`, `notes`, `recorded_by_user_id`, `occurred_at`)

### Health, Programs, Feeding & Tasks
- `health_protocols`, `health_cases`, `health_schedules`, `treatment_administrations`, `isolation_records`
- `program_templates`, `program_versions`, `lot_program_assignments`
- `feeding_plans`, `feeding_logs`
- `task_definitions`, `scheduled_tasks`, `task_submissions`, `reminders`

### Inventory, Commerce, Finance & Analytics
- `suppliers`, `stock_locations`, `stock_products`, `inventory_batches`, `stock_balances`, `stock_movements`, `lot_cost_allocations`
- `customers`, `sales_orders`, `sales_order_lines`, `stock_reservations`, `deliveries`, `internal_transfers`, `invoices`, `invoice_lines`, `payments`, `credit_notes`, `expenses`, `invoice_settings`
- `kpi_goals`, `offline_sync_operations`

## 2. Database-Enforced Constraints & Triggers
- `animal_lots`:
  - `CHECK (living_count >= 0 AND male_count >= 0 AND female_count >= 0 AND unknown_sex_count >= 0)`
  - `CHECK (male_count + female_count + unknown_sex_count = living_count)`
- `mortality_events`:
  - `UNIQUE (organization_id, individual_animal_id) WHERE individual_animal_id IS NOT NULL` (an identified animal can never die twice)
- `stock_balances`:
  - `CHECK (on_hand_qty >= 0 AND reserved_qty >= 0 AND reserved_qty <= on_hand_qty)`
- `scheduled_tasks`:
  - `UNIQUE (organization_id, dedup_key) WHERE dedup_key IS NOT NULL`
- `reminders`:
  - `UNIQUE (organization_id, dedup_key) WHERE dedup_key IS NOT NULL`
- `offline_sync_operations`:
  - `UNIQUE (organization_id, operation_id)` (guarantees exact-once offline sync idempotency)
- `internal_transfers`:
  - `CHECK (is_external_revenue = false)`
- **RLS Policies:** Enabled on all 40+ tenant-scoped tables enforcing `organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid`.
