import { withSystemTransaction } from '@/db';
import { ApiError, type AuthContext, requireOwner, requirePlatformAdmin } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/crypto';

export interface SubscriptionPlanConfig {
  code: 'free' | 'starter' | 'pro' | 'enterprise';
  nameFr: string;
  nameEn: string;
  priceXof: number;
  priceEur: number;
  priceUsd: number;
  maxFarms: number;
  maxUsers: number;
  badgeFr: string;
  badgeEn: string;
  featuresFr: string[];
  featuresEn: string[];
}

export interface PlatformSettingsRecord {
  subscriptions_enabled: boolean;
  default_trial_days: number;
  plans_json: SubscriptionPlanConfig[];
  payment_instructions_fr: string;
  payment_instructions_en: string;
  support_phone: string;
  support_email: string;
  updated_at: string;
}

export async function getPlatformSettings(): Promise<PlatformSettingsRecord> {
  return withSystemTransaction(async (tx) => {
    await tx.client.query(`INSERT INTO platform_settings (id) VALUES ('global') ON CONFLICT (id) DO NOTHING`);
    const res = await tx.client.query<PlatformSettingsRecord>(
      `SELECT subscriptions_enabled, default_trial_days, plans_json,
              payment_instructions_fr, payment_instructions_en,
              support_phone, support_email, updated_at
       FROM platform_settings WHERE id = 'global' LIMIT 1`,
    );
    return res.rows[0];
  });
}

export async function getPlatformAdminOverview(ctx: AuthContext) {
  requirePlatformAdmin(ctx);

  return withSystemTransaction(async (tx) => {
    await tx.client.query(`INSERT INTO platform_settings (id) VALUES ('global') ON CONFLICT (id) DO NOTHING`);

    const settingsRes = await tx.client.query<PlatformSettingsRecord>(
      `SELECT subscriptions_enabled, default_trial_days, plans_json,
              payment_instructions_fr, payment_instructions_en,
              support_phone, support_email, updated_at
       FROM platform_settings WHERE id = 'global' LIMIT 1`,
    );
    const settings = settingsRes.rows[0];

    const orgsRes = await tx.client.query<{
      id: string;
      name: string;
      slug: string;
      country: string;
      default_currency: string;
      default_language: string;
      is_demo: boolean;
      is_suspended: boolean;
      subscription_plan: string;
      subscription_status: string;
      subscription_interval: string;
      subscription_price_minor: string;
      subscription_currency: string;
      trial_ends_at: string | null;
      current_period_ends_at: string | null;
      max_farms: number;
      max_users: number;
      created_at: string;
      owner_name: string | null;
      owner_email: string | null;
      farms_count: string;
      users_count: string;
      lots_count: string;
      living_animals: string;
    }>(
      `SELECT
         o.id, o.name, o.slug, o.country, o.default_currency, o.default_language,
         o.is_demo, COALESCE(o.is_suspended, FALSE) AS is_suspended,
         COALESCE(o.subscription_plan, 'pro') AS subscription_plan,
         COALESCE(o.subscription_status, 'active') AS subscription_status,
         COALESCE(o.subscription_interval, 'monthly') AS subscription_interval,
         COALESCE(o.subscription_price_minor, 0)::text AS subscription_price_minor,
         COALESCE(o.subscription_currency, o.default_currency) AS subscription_currency,
         o.trial_ends_at, o.current_period_ends_at,
         COALESCE(o.max_farms, 10) AS max_farms,
         COALESCE(o.max_users, 50) AS max_users,
         o.created_at,
         (SELECT u.full_name FROM memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
          WHERE m.organization_id = o.id AND r.code = 'owner' ORDER BY m.created_at ASC LIMIT 1) AS owner_name,
         (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
          WHERE m.organization_id = o.id AND r.code = 'owner' ORDER BY m.created_at ASC LIMIT 1) AS owner_email,
         (SELECT COUNT(*)::text FROM farms f WHERE f.organization_id = o.id) AS farms_count,
         (SELECT COUNT(*)::text FROM memberships m WHERE m.organization_id = o.id) AS users_count,
         (SELECT COUNT(*)::text FROM animal_lots l WHERE l.organization_id = o.id AND l.status = 'active') AS lots_count,
         (SELECT COALESCE(SUM(l.living_count), 0)::text FROM animal_lots l WHERE l.organization_id = o.id AND l.status = 'active') AS living_animals
       FROM organizations o
       ORDER BY o.is_demo ASC, o.created_at DESC`,
    );

    const usersRes = await tx.client.query<{
      id: string;
      email: string;
      username: string | null;
      full_name: string;
      locale: string;
      is_active: boolean;
      is_platform_admin: boolean;
      mfa_enabled: boolean;
      created_at: string;
      organization_id: string | null;
      organization_name: string | null;
      role_code: string | null;
      role_name_fr: string | null;
      role_name_en: string | null;
    }>(
      `SELECT
         u.id, u.email, u.username, u.full_name, u.locale, u.is_active,
         COALESCE(u.is_platform_admin, FALSE) AS is_platform_admin,
         u.mfa_enabled, u.created_at,
         o.id AS organization_id, o.name AS organization_name,
         r.code AS role_code, r.name_fr AS role_name_fr, r.name_en AS role_name_en
       FROM users u
       LEFT JOIN memberships m ON m.user_id = u.id
       LEFT JOIN organizations o ON o.id = m.organization_id
       LEFT JOIN roles r ON r.id = m.role_id
       ORDER BY u.is_platform_admin DESC, u.created_at DESC
       LIMIT 300`,
    );

    const requestsRes = await tx.client.query<{
      id: string;
      organization_id: string;
      organization_name: string;
      requester_name: string | null;
      requester_email: string | null;
      requested_plan: string;
      billing_interval: string;
      payment_method: string;
      payment_reference: string | null;
      amount_minor: string;
      currency: string;
      status: string;
      notes: string | null;
      created_at: string;
    }>(
      `SELECT
         sr.id, sr.organization_id, o.name AS organization_name,
         u.full_name AS requester_name, u.email AS requester_email,
         sr.requested_plan, sr.billing_interval, sr.payment_method,
         sr.payment_reference, sr.amount_minor::text AS amount_minor,
         sr.currency, sr.status, sr.notes, sr.created_at
       FROM subscription_requests sr
       JOIN organizations o ON o.id = sr.organization_id
       LEFT JOIN users u ON u.id = sr.requested_by_user_id
       ORDER BY CASE WHEN sr.status = 'pending' THEN 0 ELSE 1 END, sr.created_at DESC
       LIMIT 100`,
    );

    const plans = Array.isArray(settings?.plans_json) ? settings.plans_json : [];
    const planByCode = new Map(plans.map((p) => [p.code, p]));

    const organizations = orgsRes.rows.map((o) => {
      const planCfg = planByCode.get(o.subscription_plan as SubscriptionPlanConfig['code']);
      const monthlyXof =
        o.subscription_status === 'active' && !o.is_suspended && !o.is_demo
          ? planCfg?.priceXof ?? Number(o.subscription_price_minor || 0)
          : 0;
      return {
        ...o,
        subscription_price_minor: Number(o.subscription_price_minor || 0),
        farms_count: Number(o.farms_count || 0),
        users_count: Number(o.users_count || 0),
        lots_count: Number(o.lots_count || 0),
        living_animals: Number(o.living_animals || 0),
        estimated_mrr_xof: monthlyXof,
      };
    });

    const kpis = {
      totalOrganizations: organizations.length,
      realOrganizations: organizations.filter((o) => !o.is_demo).length,
      demoOrganizations: organizations.filter((o) => o.is_demo).length,
      suspendedOrganizations: organizations.filter((o) => o.is_suspended).length,
      totalUsers: usersRes.rows.length,
      totalFarms: organizations.reduce((acc, o) => acc + o.farms_count, 0),
      totalLots: organizations.reduce((acc, o) => acc + o.lots_count, 0),
      totalLivingAnimals: organizations.reduce((acc, o) => acc + o.living_animals, 0),
      paidSubscribersCount: organizations.filter(
        (o) => !o.is_demo && !o.is_suspended && o.subscription_status === 'active' && o.subscription_plan !== 'free',
      ).length,
      estimatedMrrXof: organizations.reduce((acc, o) => acc + o.estimated_mrr_xof, 0),
      pendingRequestsCount: requestsRes.rows.filter((r) => r.status === 'pending').length,
    };

    return {
      kpis,
      settings,
      organizations,
      users: usersRes.rows,
      requests: requestsRes.rows.map((r) => ({ ...r, amount_minor: Number(r.amount_minor || 0) })),
    };
  });
}

export async function updatePlatformSettings(
  ctx: AuthContext,
  input: {
    subscriptionsEnabled?: boolean;
    defaultTrialDays?: number;
    plans?: SubscriptionPlanConfig[];
    paymentInstructionsFr?: string;
    paymentInstructionsEn?: string;
    supportPhone?: string;
    supportEmail?: string;
  },
) {
  requirePlatformAdmin(ctx);

  return withSystemTransaction(async (tx) => {
    await tx.client.query(`INSERT INTO platform_settings (id) VALUES ('global') ON CONFLICT (id) DO NOTHING`);
    const res = await tx.client.query<PlatformSettingsRecord>(
      `UPDATE platform_settings
       SET subscriptions_enabled = COALESCE($1, subscriptions_enabled),
           default_trial_days = COALESCE($2, default_trial_days),
           plans_json = COALESCE($3::jsonb, plans_json),
           payment_instructions_fr = COALESCE($4, payment_instructions_fr),
           payment_instructions_en = COALESCE($5, payment_instructions_en),
           support_phone = COALESCE($6, support_phone),
           support_email = COALESCE($7, support_email),
           updated_at = NOW()
       WHERE id = 'global'
       RETURNING *`,
      [
        input.subscriptionsEnabled ?? null,
        input.defaultTrialDays ?? null,
        input.plans ? JSON.stringify(input.plans) : null,
        input.paymentInstructionsFr ?? null,
        input.paymentInstructionsEn ?? null,
        input.supportPhone ?? null,
        input.supportEmail ?? null,
      ],
    );
    return res.rows[0];
  });
}

export async function updateOrganizationSubscription(
  ctx: AuthContext,
  orgId: string,
  input: {
    subscriptionPlan?: 'free' | 'starter' | 'pro' | 'enterprise';
    subscriptionStatus?: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled';
    subscriptionInterval?: 'monthly' | 'yearly';
    isSuspended?: boolean;
    extendDays?: number;
    maxFarms?: number;
    maxUsers?: number;
  },
) {
  requirePlatformAdmin(ctx);

  return withSystemTransaction(async (tx) => {
    const orgRes = await tx.client.query<{
      id: string;
      subscription_plan: string;
      current_period_ends_at: string | null;
    }>(`SELECT id, subscription_plan, current_period_ends_at FROM organizations WHERE id = $1`, [orgId]);
    const org = orgRes.rows[0];
    if (!org) throw new ApiError(404, 'ORG_NOT_FOUND', 'Organisation introuvable');

    const settingsRes = await tx.client.query<{ plans_json: SubscriptionPlanConfig[] }>(
      `SELECT plans_json FROM platform_settings WHERE id = 'global' LIMIT 1`,
    );
    const plans = Array.isArray(settingsRes.rows[0]?.plans_json) ? settingsRes.rows[0].plans_json : [];
    const targetPlanCode = input.subscriptionPlan || (org.subscription_plan as SubscriptionPlanConfig['code']);
    const planCfg = plans.find((p) => p.code === targetPlanCode);

    const nextMaxFarms = input.maxFarms ?? planCfg?.maxFarms ?? null;
    const nextMaxUsers = input.maxUsers ?? planCfg?.maxUsers ?? null;
    const nextPriceXof = planCfg?.priceXof ?? null;

    let nextPeriodEnd: Date | null = null;
    if (input.extendDays && input.extendDays > 0) {
      const baseMs = org.current_period_ends_at
        ? Math.max(Date.now(), new Date(org.current_period_ends_at).getTime())
        : Date.now();
      nextPeriodEnd = new Date(baseMs + input.extendDays * 86400_000);
    }

    await tx.client.query(
      `UPDATE organizations
       SET subscription_plan = COALESCE($2, subscription_plan),
           subscription_status = COALESCE($3, subscription_status),
           subscription_interval = COALESCE($4, subscription_interval),
           is_suspended = COALESCE($5, is_suspended),
           max_farms = COALESCE($6, max_farms),
           max_users = COALESCE($7, max_users),
           subscription_price_minor = COALESCE($8, subscription_price_minor),
           current_period_ends_at = COALESCE($9, current_period_ends_at),
           updated_at = NOW()
       WHERE id = $1`,
      [
        orgId,
        input.subscriptionPlan ?? null,
        input.subscriptionStatus ?? (input.isSuspended === true ? 'suspended' : input.isSuspended === false ? 'active' : null),
        input.subscriptionInterval ?? null,
        input.isSuspended ?? null,
        nextMaxFarms,
        nextMaxUsers,
        nextPriceXof,
        nextPeriodEnd,
      ],
    );

    if (input.isSuspended === true) {
      await tx.client.query(
        `UPDATE user_sessions s
         SET revoked_at = NOW()
         FROM users u
         WHERE s.user_id = u.id
           AND s.organization_id = $1
           AND COALESCE(u.is_platform_admin, FALSE) = FALSE
           AND s.revoked_at IS NULL`,
        [orgId],
      );
    }

    return { updated: true, organizationId: orgId };
  });
}

export async function updatePlatformUser(
  ctx: AuthContext,
  targetUserId: string,
  input: {
    isActive?: boolean;
    isPlatformAdmin?: boolean;
    newPassword?: string;
  },
) {
  requirePlatformAdmin(ctx);

  return withSystemTransaction(async (tx) => {
    const uRes = await tx.client.query<{ id: string }>(`SELECT id FROM users WHERE id = $1`, [targetUserId]);
    if (!uRes.rows[0]) throw new ApiError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable');

    if (targetUserId === ctx.userId && input.isActive === false) {
      throw new ApiError(400, 'SELF_DISABLE_BLOCKED', 'Impossible de désactiver votre propre compte Super-Admin');
    }
    if (targetUserId === ctx.userId && input.isPlatformAdmin === false) {
      throw new ApiError(400, 'SELF_DEMOTE_BLOCKED', 'Impossible de retirer votre propre statut Super-Admin');
    }

    const nextHash = input.newPassword ? await hashPassword(input.newPassword) : null;

    await tx.client.query(
      `UPDATE users
       SET is_active = COALESCE($2, is_active),
           is_platform_admin = COALESCE($3, is_platform_admin),
           password_hash = COALESCE($4, password_hash),
           updated_at = NOW()
       WHERE id = $1`,
      [targetUserId, input.isActive ?? null, input.isPlatformAdmin ?? null, nextHash],
    );

    if (input.isActive === false) {
      await tx.client.query(
        `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId],
      );
    }

    return { updated: true, userId: targetUserId };
  });
}

export async function createSubscriptionUpgradeRequest(
  ctx: AuthContext,
  input: {
    requestedPlan: 'free' | 'starter' | 'pro' | 'enterprise';
    billingInterval: 'monthly' | 'yearly';
    paymentMethod: string;
    paymentReference?: string;
    notes?: string;
  },
) {
  requireOwner(ctx);

  return withSystemTransaction(async (tx) => {
    const settingsRes = await tx.client.query<{ plans_json: SubscriptionPlanConfig[] }>(
      `SELECT plans_json FROM platform_settings WHERE id = 'global' LIMIT 1`,
    );
    const plans = Array.isArray(settingsRes.rows[0]?.plans_json) ? settingsRes.rows[0].plans_json : [];
    const plan = plans.find((p) => p.code === input.requestedPlan);
    if (!plan) throw new ApiError(400, 'INVALID_PLAN', 'Forfait inconnu');

    const currency = (ctx.organizationCurrency || 'XOF').toUpperCase();
    const monthly =
      currency === 'EUR' ? plan.priceEur : currency === 'USD' ? plan.priceUsd : plan.priceXof;
    const amountMinor = input.billingInterval === 'yearly' ? Math.round(monthly * 10) : monthly;

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO subscription_requests (
         organization_id, requested_by_user_id, requested_plan, billing_interval,
         payment_method, payment_reference, amount_minor, currency, status, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
       RETURNING id`,
      [
        ctx.organizationId,
        ctx.userId,
        input.requestedPlan,
        input.billingInterval,
        input.paymentMethod,
        input.paymentReference?.trim() || null,
        amountMinor,
        currency,
        input.notes?.trim() || null,
      ],
    );

    return { id: ins.rows[0].id, status: 'pending', amountMinor, currency };
  });
}

export async function reviewSubscriptionRequest(
  ctx: AuthContext,
  requestId: string,
  action: 'approve' | 'reject',
) {
  requirePlatformAdmin(ctx);

  return withSystemTransaction(async (tx) => {
    const rRes = await tx.client.query<{
      id: string;
      organization_id: string;
      requested_plan: 'free' | 'starter' | 'pro' | 'enterprise';
      billing_interval: 'monthly' | 'yearly';
      status: string;
    }>(`SELECT id, organization_id, requested_plan, billing_interval, status FROM subscription_requests WHERE id = $1`, [
      requestId,
    ]);
    const reqRow = rRes.rows[0];
    if (!reqRow) throw new ApiError(404, 'REQUEST_NOT_FOUND', 'Demande introuvable');
    if (reqRow.status !== 'pending') {
      throw new ApiError(400, 'ALREADY_REVIEWED', 'Cette demande a déjà été traitée');
    }

    const nextStatus = action === 'approve' ? 'approved' : 'rejected';
    await tx.client.query(
      `UPDATE subscription_requests
       SET status = $2, reviewed_by_user_id = $3, reviewed_at = NOW()
       WHERE id = $1`,
      [requestId, nextStatus, ctx.userId],
    );

    if (action === 'approve') {
      const settingsRes = await tx.client.query<{ plans_json: SubscriptionPlanConfig[] }>(
        `SELECT plans_json FROM platform_settings WHERE id = 'global' LIMIT 1`,
      );
      const plans = Array.isArray(settingsRes.rows[0]?.plans_json) ? settingsRes.rows[0].plans_json : [];
      const planCfg = plans.find((p) => p.code === reqRow.requested_plan);
      const extendDays = reqRow.billing_interval === 'yearly' ? 365 : 30;
      const nextPeriodEnd = new Date(Date.now() + extendDays * 86400_000);

      await tx.client.query(
        `UPDATE organizations
         SET subscription_plan = $2,
             subscription_status = 'active',
             subscription_interval = $3,
             is_suspended = FALSE,
             max_farms = COALESCE($4, max_farms),
             max_users = COALESCE($5, max_users),
             subscription_price_minor = COALESCE($6, subscription_price_minor),
             current_period_ends_at = $7,
             updated_at = NOW()
         WHERE id = $1`,
        [
          reqRow.organization_id,
          reqRow.requested_plan,
          reqRow.billing_interval,
          planCfg?.maxFarms ?? null,
          planCfg?.maxUsers ?? null,
          planCfg?.priceXof ?? null,
          nextPeriodEnd,
        ],
      );
    }

    return { reviewed: true, status: nextStatus };
  });
}
