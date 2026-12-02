'use client';

import Dexie, { type Table } from 'dexie';

export interface CachedTask {
  id: string;
  userId: string;
  organizationId: string;
  farmId: string;
  lotId: string | null;
  lotCode?: string;
  lotName?: string;
  speciesCode?: string;
  buildingName?: string;
  animalCountSnapshot: number | null;
  taskType: string;
  title: string;
  instructionsSteps: string[];
  plannedQty: number | null;
  unit: string;
  priority: string;
  status: string;
  dueAt: string;
  requiresApproval: boolean;
  requiresQuantity: boolean;
  requiresPhoto: boolean;
  productId: string | null;
  version: number;
  cachedAt: string;
}

export interface CachedLot {
  id: string;
  userId: string;
  organizationId: string;
  farmId: string;
  code: string;
  name: string;
  speciesCode: string;
  speciesNameFr: string;
  speciesNameEn: string;
  buildingName: string;
  livingCount: number;
  maleCount: number;
  femaleCount: number;
  unknownSexCount: number;
  healthStatus: string;
  isIsolated: boolean;
  version: number;
  cachedAt: string;
}

export interface CachedProduct {
  id: string;
  userId: string;
  organizationId: string;
  sku: string;
  qrCode: string;
  name: string;
  category: string;
  unit: string;
  onHandQty: number;
  version: number;
  cachedAt: string;
}

export interface OutboxOperation {
  operationId: string;
  organizationId: string;
  farmId: string;
  userId: string;
  deviceId: string;
  entityType: 'task' | 'stock_balance' | 'health_case' | 'movement' | 'mortality';
  entityId: string;
  expectedVersion?: number;
  localTimestamp: string;
  action: 'submit_task' | 'issue_stock' | 'receive_stock' | 'report_incident' | 'confirm_movement';
  payload: Record<string, unknown>;
  syncStatus: 'pending' | 'syncing' | 'synced' | 'conflict' | 'rejected';
  errorMessage?: string;
}

class FermaOfflineDexie extends Dexie {
  cachedTasks!: Table<CachedTask, string>;
  cachedLots!: Table<CachedLot, string>;
  cachedProducts!: Table<CachedProduct, string>;
  outboxOperations!: Table<OutboxOperation, string>;

  constructor() {
    super('fermaone_offline_v1');
    this.version(1).stores({
      cachedTasks: 'id, userId, organizationId, status, dueAt',
      cachedLots: 'id, userId, organizationId, speciesCode',
      cachedProducts: 'id, userId, organizationId, qrCode, sku',
      outboxOperations: 'operationId, userId, organizationId, syncStatus, localTimestamp',
    });
  }
}

let dbInstance: FermaOfflineDexie | null = null;

export function getOfflineDb(): FermaOfflineDexie | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null;
  if (!dbInstance) {
    dbInstance = new FermaOfflineDexie();
  }
  return dbInstance;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  const key = 'fermaone_device_id';
  let existing = window.localStorage.getItem(key);
  if (!existing) {
    existing = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, existing);
  }
  return existing;
}

export async function clearAllOfflineData(): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  try {
    await db.transaction('rw', db.cachedTasks, db.cachedLots, db.cachedProducts, db.outboxOperations, async () => {
      await db.cachedTasks.clear();
      await db.cachedLots.clear();
      await db.cachedProducts.clear();
      await db.outboxOperations.clear();
    });
  } catch {
    // Ignore storage lock issues on teardown
  }
}
