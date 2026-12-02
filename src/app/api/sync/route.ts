import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { processOfflineSyncBatch } from '@/domain/sync/service';
import { handleApiError, requireAuth, verifyCsrfOrigin } from '@/lib/auth/session';

const syncSchema = z.object({
  operations: z
    .array(
      z.object({
        operationId: z.string().min(4),
        organizationId: z.string().uuid(),
        farmId: z.string().uuid(),
        userId: z.string().uuid(),
        deviceId: z.string().min(1),
        entityType: z.enum(['task', 'stock_balance', 'health_case', 'movement', 'mortality']),
        entityId: z.string().min(1),
        expectedVersion: z.number().int().optional(),
        localTimestamp: z.string(),
        action: z.enum(['submit_task', 'issue_stock', 'receive_stock', 'report_incident', 'confirm_movement']),
        payload: z.record(z.string(), z.unknown()),
      }),
    )
    .max(100),
});

export async function POST(req: NextRequest) {
  try {
    verifyCsrfOrigin(req);
    const ctx = await requireAuth(req);
    const body = syncSchema.parse(await req.json());
    const res = await processOfflineSyncBatch(ctx, body.operations);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
