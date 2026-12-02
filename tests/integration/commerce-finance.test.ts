import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  createCustomer,
  createSalesOrder,
  transitionSalesOrder,
  recordPayment,
  createInternalTransfer,
  getFinancialSummary,
  generateInvoicePdfBuffer,
} from '@/domain/commerce/service';
import { createHealthSchedule, approveHealthSchedule, administerTreatment } from '@/domain/health/service';
import { ApiError } from '@/lib/auth/session';

describe('Phase 5 — Sales Pipeline, Reservations, Internal Transfers, Invoicing & Finance RBAC', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('keeps reserved vs physical stock separate across Quote -> Order -> Reserve -> Deliver -> Invoice -> Partial Payment, and excludes internal transfers from sales revenue', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const p = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_products WHERE sku = 'VTE-POULET-01' AND organization_id = $1`,
        [owner.organizationId],
      );
      const mainLoc = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE code = 'MAG-PRINC' AND organization_id = $1`,
        [owner.organizationId],
      );
      const restLoc = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE code = 'REST-FERME' AND organization_id = $1`,
        [owner.organizationId],
      );
      const balBefore = await tx.client.query<{ on_hand_qty: string; reserved_qty: string }>(
        `SELECT on_hand_qty, reserved_qty FROM stock_balances WHERE product_id = $1 AND stock_location_id = $2`,
        [p.rows[0].id, mainLoc.rows[0].id],
      );
      return {
        productId: p.rows[0].id,
        mainLocId: mainLoc.rows[0].id,
        restLocId: restLoc.rows[0].id,
        onHandBefore: Number(balBefore.rows[0].on_hand_qty),
      };
    });

    const summaryBefore = await getFinancialSummary(owner, harness.seed.farmAId);
    const cust = await createCustomer(owner, { name: 'Supermarché Étoile Test' });

    // 1. Quote does NOT change physical or reserved stock
    const ord = await createSalesOrder(owner, {
      farmId: harness.seed.farmAId,
      customerId: cust.id,
      stage: 'quote',
      lines: [
        {
          productId: refs.productId,
          stockLocationId: refs.mainLocId,
          description: 'Poulet de chair prêt',
          quantity: 10,
          unit: 'unité',
          unitPriceMinor: 3500,
        },
      ],
    });
    expect(ord.totalMinor).toBe(35000);

    await transitionSalesOrder(owner, ord.id, 'order');
    await transitionSalesOrder(owner, ord.id, 'reserved');

    // Physical on_hand still unchanged, reserved = 10
    const afterReserve = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ on_hand_qty: string; reserved_qty: string }>(
        `SELECT on_hand_qty, reserved_qty FROM stock_balances WHERE product_id = $1 AND stock_location_id = $2`,
        [refs.productId, refs.mainLocId],
      );
      return { onHand: Number(r.rows[0].on_hand_qty), reserved: Number(r.rows[0].reserved_qty) };
    });
    expect(afterReserve.onHand).toBe(refs.onHandBefore);
    expect(afterReserve.reserved).toBe(10);

    // 2. Deliver -> deducts on_hand by 10 and releases reserved back to 0
    await transitionSalesOrder(owner, ord.id, 'delivered');
    const afterDeliver = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ on_hand_qty: string; reserved_qty: string }>(
        `SELECT on_hand_qty, reserved_qty FROM stock_balances WHERE product_id = $1 AND stock_location_id = $2`,
        [refs.productId, refs.mainLocId],
      );
      return { onHand: Number(r.rows[0].on_hand_qty), reserved: Number(r.rows[0].reserved_qty) };
    });
    expect(afterDeliver.onHand).toBe(refs.onHandBefore - 10);
    expect(afterDeliver.reserved).toBe(0);

    // 3. Invoice + Partial payment (15,000 out of 35,000) -> Revenue +35k, Cash +15k, Receivables +20k
    const invRes = await transitionSalesOrder(owner, ord.id, 'invoiced');
    expect(invRes.createdInvoiceId).toBeTruthy();
    const pdfRes = await generateInvoicePdfBuffer(owner, invRes.createdInvoiceId!);
    expect(pdfRes.buffer.byteLength).toBeGreaterThan(500);

    await recordPayment(owner, invRes.createdInvoiceId!, {
      amountMinor: 15000,
      method: 'cash',
    });

    const summaryAfterSale = await getFinancialSummary(owner, harness.seed.farmAId);
    expect(summaryAfterSale.salesRevenueMinor).toBe(summaryBefore.salesRevenueMinor + 35000);
    expect(summaryAfterSale.collectedCashMinor).toBe(summaryBefore.collectedCashMinor + 15000);
    expect(summaryAfterSale.outstandingReceivablesMinor).toBe(summaryBefore.outstandingReceivablesMinor + 20000);

    // 4. Internal transfer to Restaurant MUST NOT increase external salesRevenueMinor!
    const tr = await createInternalTransfer(owner, {
      farmId: harness.seed.farmAId,
      productId: refs.productId,
      fromLocationId: refs.mainLocId,
      toLocationId: refs.restLocId,
      businessUnitName: 'Restaurant La Table de la Ferme',
      quantity: 5,
    });
    expect(tr.isExternalRevenue).toBe(false);

    const summaryAfterInternal = await getFinancialSummary(owner, harness.seed.farmAId);
    expect(summaryAfterInternal.salesRevenueMinor).toBe(summaryAfterSale.salesRevenueMinor);
    expect(summaryAfterInternal.internalTransferCostMinor).toBeGreaterThan(summaryAfterSale.internalTransferCostMinor);

    // 5. Employee without finance.read is strictly blocked (403)
    await expect(getFinancialSummary(pigWorker, harness.seed.farmAId)).rejects.toThrowError(ApiError);
  });

  it('blocks live animal sale delivery when lot has an active medication withdrawal period', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const vet = await harness.authAs('vet@soleildor.demo');

    const sched = await createHealthSchedule(vet, {
      lotId: harness.seed.lotPor001Id,
      title: 'Traitement délai attente vente',
      actionType: 'treatment',
      plannedCount: 100,
      scheduledFor: new Date().toISOString(),
    });
    await approveHealthSchedule(vet, sched.id);
    await administerTreatment(vet, {
      healthScheduleId: sched.id,
      lotId: harness.seed.lotPor001Id,
      treatedCount: 100,
      withdrawalDays: 10,
    });

    const cust = await createCustomer(owner, { name: 'Acheteur Animaux Test' });
    const ord = await createSalesOrder(owner, {
      farmId: harness.seed.farmAId,
      customerId: cust.id,
      stage: 'order',
      lines: [
        {
          lotId: harness.seed.lotPor001Id,
          description: 'Porcs vifs',
          quantity: 2,
          unit: 'animaux',
          unitPriceMinor: 85000,
        },
      ],
    });

    await expect(transitionSalesOrder(owner, ord.id, 'delivered')).rejects.toThrowError(ApiError);
  });
});
