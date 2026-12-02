import type { TxContext } from '@/db';

export interface AuditInput {
  organizationId: string;
  farmId?: string | null;
  actorUserId?: string | null;
  eventType: string;
  entityType: string;
  entityId: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string;
  ipAddress?: string;
}

export async function recordAudit(tx: TxContext, input: AuditInput): Promise<void> {
  await tx.client.query(
    `INSERT INTO audit_logs (
       organization_id, farm_id, actor_user_id, event_type, entity_type, entity_id,
       previous_values, new_values, reason, ip_address
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)`,
    [
      input.organizationId,
      input.farmId ?? null,
      input.actorUserId ?? null,
      input.eventType,
      input.entityType,
      input.entityId,
      input.previousValues ? JSON.stringify(input.previousValues) : null,
      input.newValues ? JSON.stringify(input.newValues) : null,
      input.reason ?? '',
      input.ipAddress ?? '',
    ],
  );
}
