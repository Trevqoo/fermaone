import { withAuthTenantTx, type AuthContext, ApiError } from '@/lib/auth/session';
import { listTasks, submitTask } from '@/domain/tasks/service';
import { listLots } from '@/domain/livestock/service';
import { listInventoryOverview, recordStockMovement } from '@/domain/inventory/service';
import { createHealthCase } from '@/domain/health/service';

export interface IncomingSyncOperation {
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
}

export async function getSyncBootstrapSnapshot(ctx: AuthContext) {
  const tasks = ctx.permissions.has('tasks.complete') ? await listTasks(ctx, { assignedToMe: ctx.roleCode === 'employee' }) : [];
  const lots = ctx.permissions.has('animals.read') ? await listLots(ctx) : [];
  const inv = ctx.permissions.has('stock.read') ? await listInventoryOverview(ctx) : { products: [], locations: [] };
  return {
    tasks,
    lots,
    products: inv.products,
    locations: inv.locations,
    syncedAt: new Date().toISOString(),
  };
}

export async function processOfflineSyncBatch(ctx: AuthContext, operations: IncomingSyncOperation[]) {
  const results: Array<{ operationId: string; status: 'accepted' | 'conflict' | 'rejected'; reason?: string; duplicate?: boolean }> = [];

  for (const op of operations) {
    // Reject spoofed orgId or userId inside offline payload
    if (op.organizationId !== ctx.organizationId || op.userId !== ctx.userId) {
      results.push({
        operationId: op.operationId,
        status: 'rejected',
        reason: 'Contexte utilisateur ou organisation invalide / Tenant mismatch',
      });
      continue;
    }

    // Check exact-once idempotency first
    const existing = await withAuthTenantTx(ctx, async (tx) => {
      const r = await tx.client.query<{ status: string; conflict_reason: string }>(
        `SELECT status, conflict_reason FROM offline_sync_operations WHERE organization_id = $1 AND operation_id = $2`,
        [ctx.organizationId, op.operationId],
      );
      return r.rows[0];
    });

    if (existing) {
      results.push({
        operationId: op.operationId,
        status: existing.status as 'accepted' | 'conflict' | 'rejected',
        reason: existing.conflict_reason || undefined,
        duplicate: true,
      });
      continue;
    }

    let status: 'accepted' | 'conflict' | 'rejected' = 'accepted';
    let reason = '';

    try {
      if (op.action === 'submit_task') {
        await submitTask(ctx, op.entityId, {
          outcome: (op.payload.outcome as 'completed' | 'partially_completed' | 'blocked') || 'completed',
          actualQty: typeof op.payload.actualQty === 'number' ? op.payload.actualQty : null,
          notes: typeof op.payload.notes === 'string' ? op.payload.notes : '',
          expectedVersion: op.expectedVersion,
          isOfflineSynced: true,
        });
      } else if (op.action === 'issue_stock' || op.action === 'receive_stock') {
        await recordStockMovement(ctx, {
          farmId: op.farmId,
          productId: String(op.payload.productId || op.entityId),
          movementType: op.action === 'receive_stock' ? 'receive' : 'issue',
          quantity: Number(op.payload.quantity || 0),
          fromLocationId: (op.payload.fromLocationId as string | undefined) ?? null,
          toLocationId: (op.payload.toLocationId as string | undefined) ?? null,
          lotId: (op.payload.lotId as string | undefined) ?? null,
          reason: String(op.payload.reason || 'Synchronisation hors ligne'),
          expectedVersion: op.expectedVersion,
        });
      } else if (op.action === 'report_incident') {
        await createHealthCase(ctx, {
          lotId: String(op.payload.lotId || op.entityId),
          title: String(op.payload.title || 'Signalement hors ligne'),
          symptoms: String(op.payload.symptoms || ''),
          affectedCount: Number(op.payload.affectedCount || 1),
        });
      } else {
        throw new ApiError(400, 'UNSUPPORTED_SYNC_ACTION', `Action non supportée: ${op.action}`);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === 'VERSION_CONFLICT' || err.code === 'INSUFFICIENT_STOCK')) {
        status = 'conflict';
        reason = err.message;
      } else if (err instanceof ApiError) {
        status = 'rejected';
        reason = err.message;
      } else {
        status = 'rejected';
        reason = 'Erreur lors de la synchronisation';
      }
    }

    await withAuthTenantTx(ctx, async (tx) => {
      await tx.client.query(
        `INSERT INTO offline_sync_operations (
           organization_id, user_id, device_id, operation_id, entity_type, entity_id,
           action, status, conflict_reason, server_payload, local_timestamp
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
         ON CONFLICT (organization_id, operation_id) DO NOTHING`,
        [
          ctx.organizationId,
          ctx.userId,
          op.deviceId,
          op.operationId,
          op.entityType,
          op.entityId,
          op.action,
          status,
          reason,
          JSON.stringify(op.payload),
          new Date(op.localTimestamp),
        ],
      );

      if (status === 'conflict') {
        const owners = await tx.client.query<{ user_id: string }>(
          `SELECT m.user_id FROM memberships m JOIN roles r ON r.id = m.role_id
           WHERE m.organization_id = $1 AND r.code IN ('owner', 'farm_manager') AND m.status = 'active'`,
          [ctx.organizationId],
        );
        for (const o of owners.rows) {
          await tx.client.query(
            `INSERT INTO notifications (
               organization_id, farm_id, recipient_user_id, category, priority,
               title_fr, title_en, message_fr, message_en, deep_link, dedup_key
             ) VALUES ($1, $2, $3, 'sync_conflict', 'high', $4, $5, $6, $7, '/notifications', $8)
             ON CONFLICT (organization_id, recipient_user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
            [
              ctx.organizationId,
              op.farmId,
              o.user_id,
              'Conflit de synchronisation hors ligne',
              'Offline synchronization conflict',
              `Opération ${op.action} en conflit : ${reason}`,
              `Operation ${op.action} conflict: ${reason}`,
              `sync-conf-${op.operationId}-${o.user_id}`,
            ],
          );
        }
      }
    });

    results.push({ operationId: op.operationId, status, ...(reason ? { reason } : {}) });
  }

  return { results };
}
