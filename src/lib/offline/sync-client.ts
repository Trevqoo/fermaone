'use client';

import { clearAllOfflineData, getOfflineDb, getOrCreateDeviceId, type OutboxOperation } from './db';

export interface SyncRunResult {
  accepted: number;
  conflicts: number;
  rejected: number;
  pending: number;
  unauthorized: boolean;
}

export async function queueOfflineOperation(
  op: Omit<OutboxOperation, 'operationId' | 'deviceId' | 'localTimestamp' | 'syncStatus'>,
): Promise<OutboxOperation> {
  const db = getOfflineDb();
  const full: OutboxOperation = {
    ...op,
    operationId:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `op-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    deviceId: getOrCreateDeviceId(),
    localTimestamp: new Date().toISOString(),
    syncStatus: 'pending',
  };
  if (db) {
    await db.outboxOperations.put(full);
  }
  return full;
}

export async function getPendingOperationCounts(userId: string): Promise<{
  pending: number;
  conflicts: number;
}> {
  const db = getOfflineDb();
  if (!db) return { pending: 0, conflicts: 0 };
  const rows = await db.outboxOperations.where('userId').equals(userId).toArray();
  return {
    pending: rows.filter((r) => r.syncStatus === 'pending' || r.syncStatus === 'syncing').length,
    conflicts: rows.filter((r) => r.syncStatus === 'conflict' || r.syncStatus === 'rejected').length,
  };
}

export async function runForegroundSync(userId: string): Promise<SyncRunResult> {
  const db = getOfflineDb();
  if (!db) return { accepted: 0, conflicts: 0, rejected: 0, pending: 0, unauthorized: false };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const counts = await getPendingOperationCounts(userId);
    return { accepted: 0, conflicts: counts.conflicts, rejected: 0, pending: counts.pending, unauthorized: false };
  }

  const pendingOps = await db.outboxOperations
    .where('userId')
    .equals(userId)
    .filter((op) => op.syncStatus === 'pending')
    .sortBy('localTimestamp');

  if (pendingOps.length === 0) {
    const counts = await getPendingOperationCounts(userId);
    return { accepted: 0, conflicts: counts.conflicts, rejected: 0, pending: 0, unauthorized: false };
  }

  try {
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operations: pendingOps }),
    });

    if (res.status === 401) {
      await clearAllOfflineData();
      return { accepted: 0, conflicts: 0, rejected: 0, pending: 0, unauthorized: true };
    }

    if (!res.ok) {
      const counts = await getPendingOperationCounts(userId);
      return { accepted: 0, conflicts: counts.conflicts, rejected: 0, pending: counts.pending, unauthorized: false };
    }

    const data = (await res.json()) as {
      results: Array<{ operationId: string; status: 'accepted' | 'conflict' | 'rejected'; reason?: string }>;
    };

    let accepted = 0;
    let conflicts = 0;
    let rejected = 0;

    for (const item of data.results || []) {
      if (item.status === 'accepted') {
        accepted += 1;
        await db.outboxOperations.update(item.operationId, { syncStatus: 'synced' });
      } else if (item.status === 'conflict') {
        conflicts += 1;
        await db.outboxOperations.update(item.operationId, {
          syncStatus: 'conflict',
          errorMessage: item.reason || 'Conflit de version serveur',
        });
      } else {
        rejected += 1;
        await db.outboxOperations.update(item.operationId, {
          syncStatus: 'rejected',
          errorMessage: item.reason || 'Opération refusée',
        });
      }
    }

    const counts = await getPendingOperationCounts(userId);
    return { accepted, conflicts, rejected, pending: counts.pending, unauthorized: false };
  } catch {
    const counts = await getPendingOperationCounts(userId);
    return { accepted: 0, conflicts: counts.conflicts, rejected: 0, pending: counts.pending, unauthorized: false };
  }
}

export async function refreshOfflineBootstrap(userId: string): Promise<void> {
  const db = getOfflineDb();
  if (!db || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  try {
    const res = await fetch('/api/sync/bootstrap');
    if (res.status === 401) {
      await clearAllOfflineData();
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    const now = new Date().toISOString();
    await db.transaction('rw', db.cachedTasks, db.cachedLots, db.cachedProducts, async () => {
      await db.cachedTasks.where('userId').equals(userId).delete();
      await db.cachedLots.where('userId').equals(userId).delete();
      await db.cachedProducts.where('userId').equals(userId).delete();
      if (Array.isArray(data.tasks) && data.tasks.length > 0) {
        await db.cachedTasks.bulkPut(data.tasks.map((t: Record<string, unknown>) => ({ ...t, userId, cachedAt: now })));
      }
      if (Array.isArray(data.lots) && data.lots.length > 0) {
        await db.cachedLots.bulkPut(data.lots.map((l: Record<string, unknown>) => ({ ...l, userId, cachedAt: now })));
      }
      if (Array.isArray(data.products) && data.products.length > 0) {
        await db.cachedProducts.bulkPut(data.products.map((p: Record<string, unknown>) => ({ ...p, userId, cachedAt: now })));
      }
    });
  } catch {
    // Offline fallback safely preserves previous cached records
  }
}
