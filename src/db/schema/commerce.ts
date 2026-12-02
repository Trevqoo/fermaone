import { pgTable, uuid, text, boolean, integer, numeric, bigint, date, timestamp } from 'drizzle-orm/pg-core';
import { organizations, users } from './identity';
import { farms } from './farms';
import { animalLots } from './livestock';
import { stockProducts, inventoryBatches, stockLocations } from './inventory';

export const customers = pgTable('customers', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  companyName: text('company_name').notNull().default(''),
  category: text('category').notNull().default('standard'),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const salesOrders = pgTable('sales_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  orderNumber: text('order_number').notNull(),
  stage: text('stage').notNull().default('quote'),
  currency: text('currency').notNull().default('XOF'),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull().default(0),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
  taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull().default(0),
  notes: text('notes').notNull().default(''),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const salesOrderLines = pgTable('sales_order_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id')
    .notNull()
    .references(() => salesOrders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => stockProducts.id, { onDelete: 'restrict' }),
  lotId: uuid('lot_id').references(() => animalLots.id, { onDelete: 'restrict' }),
  stockLocationId: uuid('stock_location_id').references(() => stockLocations.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull().default('unit'),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
});

export const stockReservations = pgTable('stock_reservations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id')
    .notNull()
    .references(() => salesOrders.id, { onDelete: 'cascade' }),
  orderLineId: uuid('order_line_id')
    .notNull()
    .references(() => salesOrderLines.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => stockProducts.id, { onDelete: 'restrict' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  stockLocationId: uuid('stock_location_id')
    .notNull()
    .references(() => stockLocations.id, { onDelete: 'restrict' }),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
});

export const deliveries = pgTable('deliveries', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id')
    .notNull()
    .references(() => salesOrders.id, { onDelete: 'cascade' }),
  deliveryNumber: text('delivery_number').notNull(),
  status: text('status').notNull().default('confirmed'),
  deliveredByUserId: uuid('delivered_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const internalTransfers = pgTable('internal_transfers', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => stockProducts.id, { onDelete: 'restrict' }),
  batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
  fromLocationId: uuid('from_location_id')
    .notNull()
    .references(() => stockLocations.id, { onDelete: 'restrict' }),
  toLocationId: uuid('to_location_id')
    .notNull()
    .references(() => stockLocations.id, { onDelete: 'restrict' }),
  businessUnitName: text('business_unit_name').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull(),
  internalCostMinor: bigint('internal_cost_minor', { mode: 'number' }).notNull().default(0),
  currency: text('currency').notNull().default('XOF'),
  isExternalRevenue: boolean('is_external_revenue').notNull().default(false),
  notes: text('notes').notNull().default(''),
  transferredByUserId: uuid('transferred_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  transferredAt: timestamp('transferred_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceSettings = pgTable('invoice_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  companyName: text('company_name').notNull(),
  logoSvgOrUrl: text('logo_svg_or_url').notNull().default(''),
  address: text('address').notNull().default(''),
  country: text('country').notNull().default('CI'),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  registrationNumber: text('registration_number').notNull().default(''),
  defaultCurrency: text('default_currency').notNull().default('XOF'),
  taxEnabled: boolean('tax_enabled').notNull().default(false),
  defaultTaxRateBps: integer('default_tax_rate_bps').notNull().default(0),
  paymentTermsDays: integer('payment_terms_days').notNull().default(14),
  bankDetails: text('bank_details').notNull().default(''),
  invoicePrefix: text('invoice_prefix').notNull().default('FAC'),
  nextSequence: integer('next_sequence').notNull().default(1),
  footerTerms: text('footer_terms').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  orderId: uuid('order_id').references(() => salesOrders.id, { onDelete: 'set null' }),
  invoiceNumber: text('invoice_number').notNull(),
  status: text('status').notNull().default('draft'),
  currency: text('currency').notNull().default('XOF'),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull().default(0),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
  taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull().default(0),
  paidMinor: bigint('paid_minor', { mode: 'number' }).notNull().default(0),
  issuedAt: timestamp('issued_at', { withTimezone: true }),
  dueDate: date('due_date'),
  notes: text('notes').notNull().default(''),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceLines = pgTable('invoice_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unit: text('unit').notNull().default('unit'),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).notNull().default(0),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('XOF'),
  method: text('method').notNull().default('transfer'),
  reference: text('reference').notNull().default(''),
  notes: text('notes').notNull().default(''),
  receivedByUserId: uuid('received_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const creditNotes = pgTable('credit_notes', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  invoiceId: uuid('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  creditNumber: text('credit_number').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('XOF'),
  reason: text('reason').notNull().default(''),
  issuedByUserId: uuid('issued_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const expenses = pgTable('expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  farmId: uuid('farm_id')
    .notNull()
    .references(() => farms.id, { onDelete: 'cascade' }),
  lotId: uuid('lot_id').references(() => animalLots.id, { onDelete: 'set null' }),
  category: text('category').notNull(),
  description: text('description').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull().default('XOF'),
  incurredAt: timestamp('incurred_at', { withTimezone: true }).notNull().defaultNow(),
  recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
