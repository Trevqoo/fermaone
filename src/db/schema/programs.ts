import { pgTable, uuid, text, boolean, integer, jsonb, numeric, bigint, timestamp } from 'drizzle-orm/pg-core';
import { organizations, users } from './identity';
import { farms, buildings, species, productionTypes } from './farms';
import { animalLots, animalMovements } from './livestock';
import { stockProducts, inventoryBatches } from './inventory';

export const programTemplates = pgTable('program_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'set null' }),
  category: text('category').notNull(),
  speciesId: uuid('species_id')
    .notNull()
    .references(() => species.id, { onDelete: 'restrict' }),
  productionTypeId: uuid('production_type_id').references(() => productionTypes.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('active'),
  currentVersion: integer('current_version').notNull().default(1),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const programVersions = pgTable('program_versions', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  programTemplateId: uuid('program_template_id')
    .notNull()
    .references(() => programTemplates.id, { onDelete: 'cascade' }),
  versionNumber: integer('version_number').notNull(),
  rulesJson: jsonb('rules_json').$type<Record<string, unknown>>().notNull().default({}),
  changeSummary: text('change_summary').notNull().default(''),
  publishedByUserId: uuid('published_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lotProgramAssignments = pgTable('lot_program_assignments', {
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
  programTemplateId: uuid('program_template_id')
    .notNull()
    .references(() => programTemplates.id, { onDelete: 'cascade' }),
  programVersionId: uuid('program_version_id')
    .notNull()
    .references(() => programVersions.id, { onDelete: 'restrict' }),
  assignedToUserId: uuid('assigned_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('active'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const feedingPlans = pgTable('feeding_plans', {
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
  programVersionId: uuid('program_version_id').references(() => programVersions.id, { onDelete: 'set null' }),
  feedName: text('feed_name').notNull(),
  productId: uuid('product_id').references(() => stockProducts.id, { onDelete: 'set null' }),
  quantityPerUnit: numeric('quantity_per_unit', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull().default('kg'),
  calculationBasis: text('calculation_basis').notNull().default('per_animal'),
  frequencyPerDay: integer('frequency_per_day').notNull().default(2),
  scheduledTimes: jsonb('scheduled_times').$type<string[]>().notNull().default(['07:30', '16:30']),
  instructions: text('instructions').notNull().default(''),
  responsibleUserId: uuid('responsible_user_id').references(() => users.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const taskDefinitions = pgTable('task_definitions', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'set null' }),
  programVersionId: uuid('program_version_id').references(() => programVersions.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  instructionsSteps: jsonb('instructions_steps').$type<string[]>().notNull().default([]),
  taskType: text('task_type').notNull(),
  recurrence: text('recurrence').notNull().default('once'),
  priority: text('priority').notNull().default('normal'),
  requiresApproval: boolean('requires_approval').notNull().default(true),
  requiresPhoto: boolean('requires_photo').notNull().default(false),
  requiresQuantity: boolean('requires_quantity').notNull().default(false),
  reminderOffsetsDays: jsonb('reminder_offsets_days').$type<number[]>().notNull().default([0, 1, 3]),
  escalateAfterHours: integer('escalate_after_hours').notNull().default(12),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const scheduledTasks = pgTable('scheduled_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  lotId: uuid('lot_id').references(() => animalLots.id, { onDelete: 'set null' }),
  buildingId: uuid('building_id').references(() => buildings.id, { onDelete: 'set null' }),
  programVersionId: uuid('program_version_id').references(() => programVersions.id, { onDelete: 'set null' }),
  taskDefinitionId: uuid('task_definition_id').references(() => taskDefinitions.id, { onDelete: 'set null' }),
  healthScheduleId: uuid('health_schedule_id'),
  movementId: uuid('movement_id').references(() => animalMovements.id, { onDelete: 'set null' }),
  productId: uuid('product_id').references(() => stockProducts.id, { onDelete: 'set null' }),
  taskType: text('task_type').notNull(),
  title: text('title').notNull(),
  instructionsSteps: jsonb('instructions_steps').$type<string[]>().notNull().default([]),
  plannedQty: numeric('planned_qty', { precision: 14, scale: 3 }),
  unit: text('unit').notNull().default(''),
  animalCountSnapshot: integer('animal_count_snapshot'),
  priority: text('priority').notNull().default('normal'),
  status: text('status').notNull().default('todo'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  assignedToUserId: uuid('assigned_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  requiresApproval: boolean('requires_approval').notNull().default(true),
  requiresPhoto: boolean('requires_photo').notNull().default(false),
  requiresQuantity: boolean('requires_quantity').notNull().default(false),
  reminderOffsetsDays: jsonb('reminder_offsets_days').$type<number[]>().notNull().default([0, 1]),
  dedupKey: text('dedup_key'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const feedingLogs = pgTable('feeding_logs', {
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
  feedingPlanId: uuid('feeding_plan_id').references(() => feedingPlans.id, { onDelete: 'set null' }),
  taskId: uuid('task_id').references(() => scheduledTasks.id, { onDelete: 'set null' }),
  productId: uuid('product_id').references(() => stockProducts.id, { onDelete: 'set null' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  plannedQty: numeric('planned_qty', { precision: 14, scale: 3 }).notNull().default('0'),
  actualQty: numeric('actual_qty', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull().default('kg'),
  costMinor: bigint('cost_minor', { mode: 'number' }).notNull().default(0),
  currency: text('currency').notNull().default('XOF'),
  status: text('status').notNull().default('completed'),
  notes: text('notes').notNull().default(''),
  distributedByUserId: uuid('distributed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  distributedAt: timestamp('distributed_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const taskSubmissions = pgTable('task_submissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  taskId: uuid('task_id')
    .notNull()
    .references(() => scheduledTasks.id, { onDelete: 'cascade' }),
  submittedByUserId: uuid('submitted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  outcome: text('outcome').notNull(),
  actualQty: numeric('actual_qty', { precision: 14, scale: 3 }),
  unit: text('unit').notNull().default(''),
  notes: text('notes').notNull().default(''),
  evidenceFileIds: jsonb('evidence_file_ids').$type<string[]>().notNull().default([]),
  isOfflineSynced: boolean('is_offline_synced').notNull().default(false),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvalStatus: text('approval_status').notNull().default('pending'),
  rejectionReason: text('rejection_reason').notNull().default(''),
});

export const reminders = pgTable('reminders', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  taskId: uuid('task_id').references(() => scheduledTasks.id, { onDelete: 'cascade' }),
  recipientUserId: uuid('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }),
  escalateToUserId: uuid('escalate_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  offsetDays: integer('offset_days').notNull().default(0),
  remindAt: timestamp('remind_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('pending'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  dedupKey: text('dedup_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
