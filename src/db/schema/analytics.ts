import { pgTable, uuid, text, numeric, date, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { organizations, users } from './identity';
import { farms, species } from './farms';

export const kpiGoals = pgTable('kpi_goals', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'set null' }),
  speciesId: uuid('species_id').references(() => species.id, { onDelete: 'set null' }),
  metricKey: text('metric_key').notNull(),
  title: text('title').notNull(),
  targetValue: numeric('target_value', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull().default(''),
  periodStart: date('period_start').notNull(),
  periodEnd: date('period_end').notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const offlineSyncOperations = pgTable('offline_sync_operations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  deviceId: text('device_id').notNull(),
  operationId: text('operation_id').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  action: text('action').notNull(),
  status: text('status').notNull(),
  conflictReason: text('conflict_reason').notNull().default(''),
  serverPayload: jsonb('server_payload').$type<Record<string, unknown>>().notNull().default({}),
  localTimestamp: timestamp('local_timestamp', { withTimezone: true }).notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
});
