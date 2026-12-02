import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { runSchedulerForAllOrganizations, runSchedulerPassForOrg } from '@/domain/tasks/scheduler';
import { getAuthContext, handleApiError, requirePermission, verifyCsrfOrigin, withAuthTenantTx } from '@/lib/auth/session';

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const cronHeader = req.headers.get('x-cron-secret');
    const configuredSecret = process.env.CRON_SECRET;

    if (cronHeader && configuredSecret && safeSecretMatch(cronHeader, configuredSecret)) {
      const report = await runSchedulerForAllOrganizations();
      return NextResponse.json({ scope: 'all', ...report });
    }

    verifyCsrfOrigin(req);
    const ctx = await getAuthContext(req);
    if (!ctx) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    requirePermission(ctx, 'tasks.assign');
    const report = await withAuthTenantTx(ctx, (tx) => runSchedulerPassForOrg(tx, ctx.organizationId));
    return NextResponse.json({ scope: 'organization', ...report });
  } catch (err) {
    return handleApiError(err);
  }
}
