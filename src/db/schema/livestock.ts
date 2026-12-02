import { pgTable, uuid, text, boolean, integer, date, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { organizations, users } from './identity';
import { farms, buildings, species, productionTypes, lifecyclePhases } from './farms';

export const animalLots = pgTable('animal_lots', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  speciesId: uuid('species_id')
    .notNull()
    .references(() => species.id, { onDelete: 'restrict' }),
  productionTypeId: uuid('production_type_id').references(() => productionTypes.id, { onDelete: 'set null' }),
  lifecyclePhaseId: uuid('lifecycle_phase_id').references(() => lifecyclePhases.id, { onDelete: 'set null' }),
  buildingId: uuid('building_id').references(() => buildings.id, { onDelete: 'set null' }),
  parentLotId: uuid('parent_lot_id'),
  rootLotId: uuid('root_lot_id'),
  code: text('code').notNull(),
  name: text('name').notNull(),
  trackingMode: text('tracking_mode').notNull().default('group'),
  livingCount: integer('living_count').notNull().default(0),
  maleCount: integer('male_count').notNull().default(0),
  femaleCount: integer('female_count').notNull().default(0),
  unknownSexCount: integer('unknown_sex_count').notNull().default(0),
  isIsolated: boolean('is_isolated').notNull().default(false),
  healthStatus: text('health_status').notNull().default('healthy'),
  birthDate: date('birth_date'),
  approximateAgeDays: integer('approximate_age_days'),
  ageRecordedAt: timestamp('age_recorded_at', { withTimezone: true }),
  ageUnknown: boolean('age_unknown').notNull().default(false),
  arrivalDate: date('arrival_date').notNull().defaultNow(),
  averageWeightG: integer('average_weight_g'),
  origin: text('origin').notNull().default(''),
  withdrawalUntil: timestamp('withdrawal_until', { withTimezone: true }),
  customFields: jsonb('custom_fields').$type<Record<string, unknown>>().notNull().default({}),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('active'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const individualAnimals = pgTable('individual_animals', {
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
  tagNumber: text('tag_number').notNull(),
  qrCode: text('qr_code').notNull(),
  rfidCode: text('rfid_code'),
  name: text('name').notNull().default(''),
  sex: text('sex').notNull().default('unknown'),
  birthDate: date('birth_date'),
  approximateAgeDays: integer('approximate_age_days'),
  ageRecordedAt: timestamp('age_recorded_at', { withTimezone: true }),
  ageUnknown: boolean('age_unknown').notNull().default(false),
  weightG: integer('weight_g'),
  origin: text('origin').notNull().default(''),
  status: text('status').notNull().default('alive'),
  isIsolated: boolean('is_isolated').notNull().default(false),
  withdrawalUntil: timestamp('withdrawal_until', { withTimezone: true }),
  reproductionNotes: text('reproduction_notes').notNull().default(''),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const animalEvents = pgTable('animal_events', {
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
  eventType: text('event_type').notNull(),
  quantity: integer('quantity').notNull().default(0),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const animalMovements = pgTable('animal_movements', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  movementType: text('movement_type').notNull(),
  status: text('status').notNull().default('planned'),
  sourceLotId: uuid('source_lot_id')
    .notNull()
    .references(() => animalLots.id, { onDelete: 'cascade' }),
  destinationBuildingId: uuid('destination_building_id').references(() => buildings.id, { onDelete: 'set null' }),
  destinationLotId: uuid('destination_lot_id').references(() => animalLots.id, { onDelete: 'set null' }),
  destinationPhaseId: uuid('destination_phase_id').references(() => lifecyclePhases.id, { onDelete: 'set null' }),
  plannedQty: integer('planned_qty').notNull(),
  departedQty: integer('departed_qty'),
  arrivedQty: integer('arrived_qty'),
  discrepancyQty: integer('discrepancy_qty').notNull().default(0),
  discrepancyReason: text('discrepancy_reason').notNull().default(''),
  overrideCompatibility: boolean('override_compatibility').notNull().default(false),
  overrideCapacity: boolean('override_capacity').notNull().default(false),
  assignedToUserId: uuid('assigned_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  confirmedByUserId: uuid('confirmed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  cancelledReason: text('cancelled_reason').notNull().default(''),
  correctedMovementId: uuid('corrected_movement_id'),
  notes: text('notes').notNull().default(''),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mortalityEvents = pgTable('mortality_events', {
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
  quantity: integer('quantity').notNull(),
  maleQty: integer('male_qty').notNull().default(0),
  femaleQty: integer('female_qty').notNull().default(0),
  unknownSexQty: integer('unknown_sex_qty').notNull().default(0),
  cause: text('cause').notNull().default(''),
  notes: text('notes').notNull().default(''),
  recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lotWeightLogs = pgTable('lot_weight_logs', {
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
  measuredAt: timestamp('measured_at', { withTimezone: true }).notNull().defaultNow(),
  sampleSize: integer('sample_size').notNull().default(1),
  averageWeightG: integer('average_weight_g').notNull(),
  minWeightG: integer('min_weight_g'),
  maxWeightG: integer('max_weight_g'),
  notes: text('notes').notNull().default(''),
  recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
