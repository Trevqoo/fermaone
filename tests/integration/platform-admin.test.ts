import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { loginWithEmailPassword, registerOrganizationAndOwner } from '@/domain/identity/service';
import {
  createSubscriptionUpgradeRequest,
  getPlatformAdminOverview,
  reviewSubscriptionRequest,
  updateOrganizationSubscription,
  updatePlatformSettings,
} from '@/domain/admin/service';
import { ApiError, resolveAuthFromToken } from '@/lib/auth/session';

describe('Platform Super-Admin Console & SaaS Subscription Management', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness?.cleanup();
  });

  it('enforces super-admin RBAC, toggles paid subscription mode, approves upgrades, and suspends/reactivates client accounts', async () => {
    // 1. Dedicated superadmin login works via pseudo 'superadmin' or email 'admin@fermaone.com'
    const adminLogin = await loginWithEmailPassword({
      identifier: 'superadmin',
      password: 'FermaDemo2026!',
    });
    expect(adminLogin.mfaRequired).toBe(false);
    const adminCtx = (await resolveAuthFromToken(!adminLogin.mfaRequired ? adminLogin.token : null))!;
    expect(adminCtx.isPlatformAdmin).toBe(true);

    // 2. Non-admin client cannot access Super-Admin console
    const clientReg = await registerOrganizationAndOwner({
      email: 'client.saas@ferma.test',
      password: 'ClientPassword2026!',
      fullName: 'Client SaaS Test',
      organizationName: 'Ferme SaaS Cliente',
      farmName: 'Site Alpha',
      country: 'CI',
      currency: 'XOF',
      language: 'fr',
      timezone: 'Africa/Abidjan',
    });
    const clientCtx = (await resolveAuthFromToken(clientReg.token))!;
    expect(clientCtx.isPlatformAdmin).toBe(false);
    await expect(getPlatformAdminOverview(clientCtx)).rejects.toThrowError(ApiError);

    // 3. Super-Admin toggles Paid Subscriptions mode ON
    const updatedSettings = await updatePlatformSettings(adminCtx, {
      subscriptionsEnabled: true,
      defaultTrialDays: 14,
    });
    expect(updatedSettings.subscriptions_enabled).toBe(true);
    expect(updatedSettings.default_trial_days).toBe(14);

    // 4. Client owner requests upgrade to Enterprise plan
    const reqCreated = await createSubscriptionUpgradeRequest(clientCtx, {
      requestedPlan: 'enterprise',
      billingInterval: 'yearly',
      paymentMethod: 'mobile_money',
      paymentReference: 'WAVE-TEST-991',
    });
    expect(reqCreated.status).toBe('pending');

    // 5. Super-Admin sees client & pending request in overview and approves it
    const overview = await getPlatformAdminOverview(adminCtx);
    expect(overview.kpis.totalOrganizations).toBeGreaterThanOrEqual(3);
    expect(overview.kpis.pendingRequestsCount).toBeGreaterThanOrEqual(1);
    const review = await reviewSubscriptionRequest(adminCtx, reqCreated.id, 'approve');
    expect(review.status).toBe('approved');

    // Verify client's refreshed session reflects upgraded Enterprise plan
    const refreshedClientCtx = (await resolveAuthFromToken(clientReg.token))!;
    expect(refreshedClientCtx.subscriptionPlan).toBe('enterprise');
    expect(refreshedClientCtx.maxFarms).toBe(50);

    // 6. Super-Admin suspends client organization -> blocks client login & revokes active session
    await updateOrganizationSubscription(adminCtx, clientReg.organizationId, { isSuspended: true });
    await expect(
      loginWithEmailPassword({ email: 'client.saas@ferma.test', password: 'ClientPassword2026!' }),
    ).rejects.toThrowError(ApiError);

    // 7. Super-Admin reactivates client organization -> login succeeds again
    await updateOrganizationSubscription(adminCtx, clientReg.organizationId, { isSuspended: false });
    const loginAgain = await loginWithEmailPassword({
      email: 'client.saas@ferma.test',
      password: 'ClientPassword2026!',
    });
    expect(loginAgain.mfaRequired).toBe(false);
  });
});
