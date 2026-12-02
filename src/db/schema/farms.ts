import { pgTable, uuid, text, boolean, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { organizations } from './identity';

export const farms = pgTable('farms', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  name: text('name').notNull(),
  country: text('country').notNull().default('CI'),
  currency: text('currency').notNull().default('XOF'),
  timezone: text('timezone').notNull().default('Africa/Abidjan'),
  language: text('language').notNull().default('fr'),
  address: text('address').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const buildings = pgTable('buildings', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  name: text('name').notNull(),
  buildingType: text('building_type').notNull().default('livestock'),
  compatibleSpeciesCodes: jsonb('compatible_species_codes').$type<string[]>().notNull().default([]),
  maxCapacity: integer('max_capacity').notNull().default(100),
  isIsolation: boolean('is_isolation').notNull().default(false),
  healthRestrictionNote: text('health_restriction_note').notNull().default(''),
  mapX: integer('map_x').notNull().default(0),
  mapY: integer('map_y').notNull().default(0),
  mapW: integer('map_w').notNull().default(1),
  mapH: integer('map_h').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const species = pgTable('species', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  iconKey: text('icon_key').notNull().default('custom'),
  isCustom: boolean('is_custom').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const productionTypes = pgTable('production_types', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  speciesId: uuid('species_id')
    .notNull()
    .references(() => species.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  purpose: text('purpose').notNull().default('meat'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lifecyclePhases = pgTable('lifecycle_phases', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  speciesId: uuid('species_id')
    .notNull()
    .references(() => species.id, { onDelete: 'cascade' }),
  productionTypeId: uuid('production_type_id').references(() => productionTypes.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  sortOrder: integer('sort_order').notNull().default(1),
  minAgeDays: integer('min_age_days').notNull().default(0),
  targetAgeDays: integer('target_age_days'),
  targetWeightG: integer('target_weight_g'),
  sexFilter: text('sex_filter').notNull().default('all'),
  defaultBuildingId: uuid('default_building_id').references(() => buildings.id, { onDelete: 'set null' }),
  requiresApproval: boolean('requires_approval').notNull().default(true),
  isRestricted: boolean('is_restricted').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
