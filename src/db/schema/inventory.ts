import { pgTable, uuid, text, boolean, integer, numeric, bigint, date, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { organizations, users } from './identity';
import { farms, buildings } from './farms';
import { animalLots } from './livestock';

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const stockLocations = pgTable('stock_locations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'cascade' }),
  buildingId: uuid('building_id').references(() => buildings.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  name: text('name').notNull(),
  locationType: text('location_type').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const stockProducts = pgTable('stock_products', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'set null' }),
  supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  sku: text('sku').notNull(),
  qrCode: text('qr_code').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  unit: text('unit').notNull().default('kg'),
  purchaseCostMinor: bigint('purchase_cost_minor', { mode: 'number' }).notNull().default(0),
  salePriceMinor: bigint('sale_price_minor', { mode: 'number' }).notNull().default(0),
  currency: text('currency').notNull().default('XOF'),
  minThreshold: numeric('min_threshold', { precision: 14, scale: 3 }).notNull().default('0'),
  description: text('description').notNull().default(''),
  targetSpeciesCodes: jsonb('target_species_codes').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const inventoryBatches = pgTable('inventory_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => stockProducts.id, { onDelete: 'cascade' }),
  batchNumber: text('batch_number').notNull(),
  expiresAt: date('expires_at'),
  unitCostMinor: bigint('unit_cost_minor', { mode: 'number' }).notNull().default(0),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const stockBalances = pgTable('stock_balances', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => stockProducts.id, { onDelete: 'cascade' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  stockLocationId: uuid('stock_location_id')
    .notNull()
    .references(() => stockLocations.id, { onDelete: 'cascade' }),
  onHandQty: numeric('on_hand_qty', { precision: 14, scale: 3 }).notNull().default('0'),
  reservedQty: numeric('reserved_qty', { precision: 14, scale: 3 }).notNull().default('0'),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id').references(() => farms.id, { onDelete: 'set null' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => stockProducts.id, { onDelete: 'restrict' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  movementType: text('movement_type').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull(),
  unitCostMinor: bigint('unit_cost_minor', { mode: 'number' }).notNull().default(0),
  totalCostMinor: bigint('total_cost_minor', { mode: 'number' }).notNull().default(0),
  currency: text('currency').notNull().default('XOF'),
  fromLocationId: uuid('from_location_id').references(() => stockLocations.id, { onDelete: 'set null' }),
  toLocationId: uuid('to_location_id').references(() => stockLocations.id, { onDelete: 'set null' }),
  lotId: uuid('lot_id').references(() => animalLots.id, { onDelete: 'set null' }),
  referenceType: text('reference_type').notNull().default(''),
  referenceId: text('reference_id').notNull().default(''),
  reason: text('reason').notNull().default(''),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lotCostAllocations = pgTable('lot_cost_allocations', {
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
  category: text('category').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('XOF'),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id').notNull(),
  description: text('description').notNull().default(''),
  allocatedAt: timestamp('allocated_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
