import { pgTable, uuid, text, boolean, integer, timestamp } from 'drizzle-orm/pg-core';
import { organizations, users, uploadedFiles } from './identity';
import { farms, buildings, species } from './farms';
import { animalLots, individualAnimals } from './livestock';
import { stockProducts, inventoryBatches } from './inventory';

export const healthProtocols = pgTable('health_protocols', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  speciesId: uuid('species_id')
    .notNull()
    .references(() => species.id, { onDelete: 'restrict' }),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  protocolType: text('protocol_type').notNull(),
  productName: text('product_name').notNull().default(''),
  dosageInstruction: text('dosage_instruction').notNull().default(''),
  route: text('route').notNull().default(''),
  intervalDays: integer('interval_days'),
  withdrawalDays: integer('withdrawal_days').notNull().default(0),
  requiresVetApproval: boolean('requires_vet_approval').notNull().default(true),
  isDemoExample: boolean('is_demo_example').notNull().default(false),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const healthCases = pgTable('health_cases', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  lotId: uuid('lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  individualAnimalId: uuid('individual_animal_id').references(() => individualAnimals.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  symptoms: text('symptoms').notNull().default(''),
  severity: text('severity').notNull().default('moderate'),
  affectedCount: integer('affected_count').notNull().default(1),
  status: text('status').notNull().default('open'),
  diagnosisNote: text('diagnosis_note').notNull().default(''),
  photoFileId: uuid('photo_file_id').references(() => uploadedFiles.id, { onDelete: 'set null' }),
  reportedByUserId: uuid('reported_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedVetUserId: uuid('assigned_vet_user_id').references(() => users.id, { onDelete: 'set null' }),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const healthSchedules = pgTable('health_schedules', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  lotId: uuid('lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  protocolId: uuid('protocol_id').references(() => healthProtocols.id, { onDelete: 'set null' }),
  programVersionId: uuid('program_version_id'),
  title: text('title').notNull(),
  actionType: text('action_type').notNull(),
  status: text('status').notNull().default('planned'),
  plannedCount: integer('planned_count').notNull(),
  treatedCount: integer('treated_count').notNull().default(0),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
  requiresVetApproval: boolean('requires_vet_approval').notNull().default(true),
  approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  dedupKey: text('dedup_key'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const treatmentAdministrations = pgTable('treatment_administrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  healthScheduleId: uuid('health_schedule_id').references(() => healthSchedules.id, { onDelete: 'set null' }),
  healthCaseId: uuid('health_case_id').references(() => healthCases.id, { onDelete: 'set null' }),
  lotId: uuid('lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  individualAnimalId: uuid('individual_animal_id').references(() => individualAnimals.id, { onDelete: 'set null' }),
  treatedCount: integer('treated_count').notNull(),
  productId: uuid('product_id').references(() => stockProducts.id, { onDelete: 'set null' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull().default(''),
  dosageNote: text('dosage_note').notNull().default(''),
  withdrawalDays: integer('withdrawal_days').notNull().default(0),
  withdrawalUntil: timestamp('withdrawal_until', { withTimezone: true }),
  outcomeNote: text('outcome_note').notNull().default(''),
  administeredByUserId: uuid('administered_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  administeredAt: timestamp('administered_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const isolationRecords = pgTable('isolation_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  originLotId: uuid('origin_lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  isolationLotId: uuid('isolation_lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  isolationBuildingId: uuid('isolation_building_id')
    .notNull()
    .references(() => buildings.id, { onDelete: 'restrict' }),
  healthCaseId: uuid('health_case_id').references(() => healthCases.id, { onDelete: 'set null' }),
  quantity: integer('quantity').notNull(),
  reason: text('reason').notNull().default(''),
  status: text('status').notNull().default('active'),
  isolatedAt: timestamp('isolated_at', { withTimezone: true }).notNull().defaultNow(),
  recoveredAt: timestamp('recovered_at', { withTimezone: true }),
  recoveryCheckedByUserId: uuid('recovery_checked_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  recoveryNotes: text('recovery_notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
