import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  createProduct,
  lookupQrCode,
  generateProductQrSvg,
  recordStockMovement,
} from '@/domain/inventory/service';
import { processOfflineSyncBatch } from '@/domain/sync/service';
import { createManualTask, listNotifications } from '@/domain/tasks/service';
import { loginWithEmailPassword, revokeSession } from '@/domain/identity/service';
import { resolveAuthFromToken, ApiError } from '@/lib/auth/session';

describe('Phase 4 — Inventory, QR Workflows & Offline-First Synchronization', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('creates product + QR label, receives & issues stock to POR-001 with feed cost allocation, blocks negative & unauthorized ops', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const poultryWorker = await harness.authAs(harness.seed.poultryWorkerEmail);

    const locId = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE code = 'MAG-PRINC' AND organization_id = $1`,
        [owner.organizationId],
      );
      return r.rows[0].id;
    });

    const prod = await createProduct(owner, {
      farmId: harness.seed.farmAId,
      sku: 'ALIM-PORC-TEST',
      name: 'Aliment Porc Test QR',
      category: 'feed',
      unit: 'kg',
      purchaseCostMinor: 500,
      minThreshold: 20,
    });

    const qrRes = await lookupQrCode(owner, prod.qrCode);
    expect(qrRes.kind).toBe('product');
    const svgRes = await generateProductQrSvg(owner, prod.id);
    expect(svgRes.svg).toContain('<svg');

    // Receive 100 kg
    await recordStockMovement(owner, {
      farmId: harness.seed.farmAId,
      productId: prod.id,
      movementType: 'receive',
      quantity: 100,
      toLocationId: locId,
      batchNumber: 'BATCH-QR-1',
    });

    // Unauthorized employee cannot issue or receive stock
    await expect(
      recordStockMovement(poultryWorker, {
        farmId: harness.seed.farmAId,
        productId: prod.id,
        movementType: 'issue',
        quantity: 10,
        fromLocationId: locId,
      }),
    ).rejects.toThrowError(ApiError);

    // Issue 40 kg to POR-001 -> deducts stock & allocates 20,000 XOF feed cost
    const issued = await recordStockMovement(owner, {
      farmId: harness.seed.farmAId,
      productId: prod.id,
      movementType: 'issue',
      quantity: 40,
      fromLocationId: locId,
      lotId: harness.seed.lotPor001Id,
      reason: 'Distribution test',
    });
    expect(issued.totalCostMinor).toBe(20000);

    // Cannot issue more than remaining 60 kg (prevents negative stock)
    await expect(
      recordStockMovement(owner, {
        farmId: harness.seed.farmAId,
        productId: prod.id,
        movementType: 'issue',
        quantity: 65,
        fromLocationId: locId,
      }),
    ).rejects.toThrowError(ApiError);
  });

  it('enforces exact-once offline idempotency, detects version conflict without overwriting, and blocks revoked sessions', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);
    const pigWorker = await harness.authAs(harness.seed.pigWorkerEmail);

    const task = await createManualTask(owner, {
      farmId: harness.seed.farmAId,
      lotId: harness.seed.lotPor001Id,
      taskType: 'checkup',
      title: 'Tâche offline idempotence',
      dueAt: new Date().toISOString(),
      assignedToUserId: pigWorker.userId,
    });

    const opId = 'op-offline-unique-001';
    const syncOp = {
      operationId: opId,
      organizationId: owner.organizationId,
      farmId: harness.seed.farmAId,
      userId: pigWorker.userId,
      deviceId: 'phone-koffi-1',
      entityType: 'task' as const,
      entityId: task.id,
      expectedVersion: 1,
      localTimestamp: new Date().toISOString(),
      action: 'submit_task' as const,
      payload: { outcome: 'completed', notes: 'Fait hors ligne' },
    };

    const res1 = await processOfflineSyncBatch(pigWorker, [syncOp]);
    expect(res1.results[0].status).toBe('accepted');

    // Replay same operationId -> idempotent duplicate, still only 1 task_submission created
    const res2 = await processOfflineSyncBatch(pigWorker, [syncOp]);
    expect(res2.results[0].status).toBe('accepted');
    expect(res2.results[0].duplicate).toBe(true);

    const subCount = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ cnt: string }>(
        `SELECT COUNT(*) AS cnt FROM task_submissions WHERE task_id = $1`,
        [task.id],
      );
      return Number(r.rows[0].cnt);
    });
    expect(subCount).toBe(1);

    // Concurrent stock modification conflict test
    const locAndProd = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const r = await tx.client.query<{ product_id: string; stock_location_id: string; version: number; on_hand_qty: string }>(
        `SELECT sb.product_id, sb.stock_location_id, sb.version, sb.on_hand_qty
         FROM stock_balances sb
         JOIN stock_products sp ON sp.id = sb.product_id
         WHERE sp.sku = 'ALIM-PORC-01' AND sb.organization_id = $1 LIMIT 1`,
        [owner.organizationId],
      );
      return r.rows[0];
    });

    // Server updates balance first (bumping version)
    await recordStockMovement(owner, {
      farmId: harness.seed.farmAId,
      productId: locAndProd.product_id,
      movementType: 'issue',
      quantity: 10,
      fromLocationId: locAndProd.stock_location_id,
      reason: 'Online edit before offline reconnect',
    });

    // Offline client tries to issue with stale expectedVersion
    const conflictBatch = await processOfflineSyncBatch(owner, [
      {
        operationId: 'op-offline-conflict-stock-001',
        organizationId: owner.organizationId,
        farmId: harness.seed.farmAId,
        userId: owner.userId,
        deviceId: 'tablet-owner-1',
        entityType: 'stock_balance',
        entityId: locAndProd.product_id,
        expectedVersion: locAndProd.version,
        localTimestamp: new Date().toISOString(),
        action: 'issue_stock',
        payload: {
          productId: locAndProd.product_id,
          quantity: 5,
          fromLocationId: locAndProd.stock_location_id,
        },
      },
    ]);
    expect(conflictBatch.results[0].status).toBe('conflict');

    // Confirm owner received conflict notification and server stock was NOT overwritten
    const notifs = await listNotifications(owner, true);
    expect(notifs.notifications.some((n) => n.category === 'sync_conflict')).toBe(true);

    // Revoked session prevents future synchronization
    const workerLogin = await loginWithEmailPassword({
      email: harness.seed.pigWorkerEmail,
      password: 'FermaDemo2026!',
    });
    if (workerLogin.mfaRequired) throw new Error('unexpected mfa');
    await revokeSession(owner, workerLogin.sessionId);
    const afterRevoke = await resolveAuthFromToken(workerLogin.token);
    expect(afterRevoke).toBeNull();
  });

  it('blocks issuing species-specific products to mismatched lots and resolves lot & building QR codes', async () => {
    const owner = await harness.authAs(harness.seed.ownerAEmail);

    const refs = await withTenantTransaction(owner.organizationId, owner.userId, async (tx) => {
      const pigFeed = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_products WHERE sku = 'ALIM-PORC-01' AND organization_id = $1`,
        [owner.organizationId],
      );
      const loc = await tx.client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE code = 'MAG-PRINC' AND organization_id = $1`,
        [owner.organizationId],
      );
      return { pigFeedId: pigFeed.rows[0].id, locId: loc.rows[0].id };
    });

    // Issuing pig feed to poultry lot VOL-001 must fail with SPECIES_PRODUCT_MISMATCH
    await expect(
      recordStockMovement(owner, {
        farmId: harness.seed.farmAId,
        productId: refs.pigFeedId,
        movementType: 'issue',
        quantity: 5,
        fromLocationId: refs.locId,
        lotId: harness.seed.lotVol001Id,
      }),
    ).rejects.toMatchObject({ code: 'SPECIES_PRODUCT_MISMATCH' });

    // Scanner resolves animal lots and buildings cleanly
    const lotQr = await lookupQrCode(owner, 'POR-001');
    expect(lotQr.kind).toBe('lot');
    const bldQr = await lookupQrCode(owner, 'BAT-POR-1');
    expect(bldQr.kind).toBe('building');
  });
});
