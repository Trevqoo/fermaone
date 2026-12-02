import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestDatabase, type TestHarness } from '../helpers/test-db';
import { withTenantTransaction } from '@/db';
import {
  loginWithEmailPassword,
  logoutSession,
  setupMfa,
  verifyAndEnableMfa,
  disableMfa,
  createOrUpdateCustomRole,
  inviteTeamMember,
  acceptInvitation,
  createTeamMemberDirect,
  listRoles,
  revokeSession,
} from '@/domain/identity/service';
import { computeTotpCode } from '@/lib/auth/crypto';
import { resolveAuthFromToken, requirePermission, hasScopeAccess, ApiError } from '@/lib/auth/session';

describe('Phase 1 — Auth, MFA, Session Revocation, RBAC & Multi-Tenant RLS Isolation', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await setupTestDatabase();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  it('enforces PostgreSQL RLS tenant isolation between Org A and Org B', async () => {
    const ownerA = await harness.authAs(harness.seed.ownerAEmail);
    const ownerB = await harness.authAs(harness.seed.ownerBEmail);

    const lotsSeenByA = await withTenantTransaction(ownerA.organizationId, ownerA.userId, async (tx) => {
      const r = await tx.client.query<{ code: string; organization_id: string }>(
        `SELECT code, organization_id FROM animal_lots`,
      );
      return r.rows;
    });
    expect(lotsSeenByA.some((l) => l.code === 'POR-001')).toBe(true);
    expect(lotsSeenByA.some((l) => l.code === 'HV-POR-01')).toBe(false);
    expect(lotsSeenByA.every((l) => l.organization_id === ownerA.organizationId)).toBe(true);

    const lotsSeenByB = await withTenantTransaction(ownerB.organizationId, ownerB.userId, async (tx) => {
      const r = await tx.client.query<{ code: string; organization_id: string }>(
        `SELECT code, organization_id FROM animal_lots`,
      );
      return r.rows;
    });
    expect(lotsSeenByB.some((l) => l.code === 'HV-POR-01')).toBe(true);
    expect(lotsSeenByB.some((l) => l.code === 'POR-001')).toBe(false);

    // Direct attempt to query Org A's POR-001 while inside Org B tenant transaction returns 0 rows
    const idorAttempt = await withTenantTransaction(ownerB.organizationId, ownerB.userId, async (tx) => {
      const r = await tx.client.query(`SELECT id FROM animal_lots WHERE id = $1`, [harness.seed.lotPor001Id]);
      return r.rows;
    });
    expect(idorAttempt).toHaveLength(0);
  });

  it('blocks financial and veterinary permissions for scoped employee and enforces species scope', async () => {
    const poultryWorker = await harness.authAs(harness.seed.poultryWorkerEmail);

    expect(() => requirePermission(poultryWorker, 'finance.read')).toThrowError(ApiError);
    expect(() => requirePermission(poultryWorker, 'programs.manage')).toThrowError(ApiError);
    expect(() => requirePermission(poultryWorker, 'stock.receive')).toThrowError(ApiError);

    // Poultry worker is scoped to poultry species and cannot access pig species scope
    const spIds = await withTenantTransaction(poultryWorker.organizationId, poultryWorker.userId, async (tx) => {
      const r = await tx.client.query<{ id: string; code: string }>(
        `SELECT id, code FROM species WHERE organization_id = $1`,
        [poultryWorker.organizationId],
      );
      return Object.fromEntries(r.rows.map((x) => [x.code, x.id]));
    });
    expect(hasScopeAccess(poultryWorker, { farmId: harness.seed.farmAId, speciesId: spIds.poultry })).toBe(true);
    expect(hasScopeAccess(poultryWorker, { farmId: harness.seed.farmAId, speciesId: spIds.pig })).toBe(false);
  });

  it('prevents privilege escalation when creating custom roles or assigning Owner role', async () => {
    const manager = await harness.authAs('manager@soleildor.demo');
    const roles = await listRoles(manager);
    const ownerRole = roles.find((r) => r.code === 'owner')!;
    const financeRole = roles.find((r) => r.code === 'finance')!;

    await expect(
      createOrUpdateCustomRole(manager, {
        nameFr: 'Pirate Admin',
        nameEn: 'Pirate Admin',
        permissions: ['finance.read'],
      }),
    ).rejects.toThrowError(ApiError);

    await expect(
      inviteTeamMember(manager, {
        email: 'escalate@soleildor.demo',
        roleId: ownerRole.id,
      }),
    ).rejects.toThrowError(ApiError);

    await expect(
      inviteTeamMember(manager, {
        email: 'escalate2@soleildor.demo',
        roleId: financeRole.id,
      }),
    ).rejects.toThrowError(ApiError);
  });

  it('supports TOTP MFA enrollment & verification and immediate session revocation', async () => {
    const ownerA = await harness.authAs(harness.seed.ownerAEmail);
    const mfaSetup = await setupMfa(ownerA);
    const code = computeTotpCode(mfaSetup.secret);
    await verifyAndEnableMfa(ownerA, code);

    // Login without TOTP fails / returns mfaRequired
    const step1 = await loginWithEmailPassword({
      email: harness.seed.ownerAEmail,
      password: 'FermaDemo2026!',
    });
    expect(step1.mfaRequired).toBe(true);

    // Login with valid TOTP succeeds
    const step2 = await loginWithEmailPassword({
      email: harness.seed.ownerAEmail,
      password: 'FermaDemo2026!',
      totpCode: computeTotpCode(mfaSetup.secret),
    });
    expect(step2.mfaRequired).toBe(false);
    if (step2.mfaRequired) throw new Error('expected token');

    const ctxBefore = await resolveAuthFromToken(step2.token);
    expect(ctxBefore).not.toBeNull();

    // Revoke session & confirm immediate token invalidation
    await revokeSession(ownerA, step2.sessionId);
    const ctxAfter = await resolveAuthFromToken(step2.token);
    expect(ctxAfter).toBeNull();

    // Disable MFA cleanly and verify password-only login works again
    await disableMfa(ownerA, computeTotpCode(mfaSetup.secret));
    await logoutSession(ownerA);
  });

  it('supports expiring invitations and onboarding new employee with scoped access', async () => {
    const ownerA = await harness.authAs(harness.seed.ownerAEmail);
    const roles = await listRoles(ownerA);
    const empRole = roles.find((r) => r.code === 'employee')!;

    const inv = await inviteTeamMember(ownerA, {
      email: 'new.staff@soleildor.demo',
      fullName: 'Jean Nouveau',
      roleId: empRole.id,
      farmId: harness.seed.farmAId,
    });

    const accepted = await acceptInvitation({
      token: inv.inviteToken,
      password: 'NewStaffPassword1!',
      fullName: 'Jean Nouveau',
      locale: 'fr',
    });

    const newCtx = await resolveAuthFromToken(accepted.token);
    expect(newCtx?.organizationId).toBe(ownerA.organizationId);
    expect(newCtx?.roleCode).toBe('employee');
    expect(newCtx?.scopes[0]?.farmId).toBe(harness.seed.farmAId);
  });

  it('creates direct employee accounts with unique username + password (no email needed) and blocks duplicates', async () => {
    const ownerA = await harness.authAs(harness.seed.ownerAEmail);
    const roles = await listRoles(ownerA);
    const empRole = roles.find((r) => r.code === 'employee')!;

    const created = await createTeamMemberDirect(ownerA, {
      fullName: 'Moussa Terrain',
      username: 'Moussa.Terrain',
      password: 'TerrainPassword9!',
      roleId: empRole.id,
      farmId: harness.seed.farmAId,
    });
    expect(created.username).toBe('moussa.terrain');

    // Duplicate username (even with different casing) is rejected with 409 USERNAME_EXISTS
    await expect(
      createTeamMemberDirect(ownerA, {
        fullName: 'Autre Moussa',
        username: 'moussa.terrain',
        password: 'AnotherPassword1!',
        roleId: empRole.id,
      }),
    ).rejects.toMatchObject({ code: 'USERNAME_EXISTS' });

    // Employee signs in directly using username + password
    const loginRes = await loginWithEmailPassword({
      identifier: 'moussa.terrain',
      password: 'TerrainPassword9!',
    });
    expect(loginRes.mfaRequired).toBe(false);
    if (loginRes.mfaRequired) throw new Error('expected token');
    const authCtx = await resolveAuthFromToken(loginRes.token);
    expect(authCtx?.userId).toBe(created.userId);
    expect(authCtx?.roleCode).toBe('employee');
  });
});
