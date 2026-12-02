import { withSystemTransaction, withTenantTransaction, type TxContext } from '@/db';
import {
  hashPassword,
  verifyPassword,
  sha256Hex,
  generateRandomToken,
  encryptSecret,
  decryptSecret,
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotpCode,
} from '@/lib/auth/crypto';
import { signSessionToken } from '@/lib/auth/jwt';
import { ApiError, type AuthContext, requireOwner, requirePermission } from '@/lib/auth/session';
import { seedPermissionsAndSystemRoles } from './permissions';
import { recordAudit } from './audit';
import { sendPasswordResetEmail, sendTeamInvitationEmail } from '@/lib/email/mailer';

export const DEFAULT_SPECIES_CATALOG = [
  {
    code: 'pig',
    nameFr: 'Porcs',
    nameEn: 'Pigs',
    iconKey: 'pig',
    productionTypes: [
      { code: 'fattening', nameFr: 'Porcs charcutiers', nameEn: 'Fattening Pigs', purpose: 'meat' },
      { code: 'breeding', nameFr: 'Reproduction porcine', nameEn: 'Pig Breeding', purpose: 'breeding' },
    ],
    phases: [
      { code: 'suckling', nameFr: 'Naissance / Allaitement', nameEn: 'Newborn / Suckling', sortOrder: 1, minAgeDays: 0, targetAgeDays: 28, targetWeightG: 7500 },
      { code: 'post_weaning', nameFr: 'Post-sevrage', nameEn: 'Post-weaning', sortOrder: 2, minAgeDays: 28, targetAgeDays: 70, targetWeightG: 28000 },
      { code: 'growth', nameFr: 'Croissance', nameEn: 'Growth', sortOrder: 3, minAgeDays: 70, targetAgeDays: 120, targetWeightG: 65000 },
      { code: 'finishing', nameFr: 'Finition', nameEn: 'Finishing', sortOrder: 4, minAgeDays: 120, targetAgeDays: 175, targetWeightG: 110000 },
      { code: 'breeding', nameFr: 'Reproduction', nameEn: 'Breeding', sortOrder: 5, minAgeDays: 210, targetAgeDays: null, targetWeightG: 160000 },
    ],
  },
  {
    code: 'poultry',
    nameFr: 'Volailles',
    nameEn: 'Poultry',
    iconKey: 'poultry',
    productionTypes: [
      { code: 'broiler', nameFr: 'Poulets de chair', nameEn: 'Broilers', purpose: 'meat' },
      { code: 'layer', nameFr: 'Pondeuses', nameEn: 'Layers', purpose: 'eggs' },
    ],
    phases: [
      { code: 'brooding', nameFr: 'Démarrage / Poussinière', nameEn: 'Brooding', sortOrder: 1, minAgeDays: 0, targetAgeDays: 14, targetWeightG: 420 },
      { code: 'grower', nameFr: 'Croissance', nameEn: 'Grower', sortOrder: 2, minAgeDays: 14, targetAgeDays: 35, targetWeightG: 1850 },
      { code: 'finisher', nameFr: 'Finition / Ponte', nameEn: 'Finisher / Laying', sortOrder: 3, minAgeDays: 35, targetAgeDays: 45, targetWeightG: 2400 },
    ],
  },
  {
    code: 'cattle',
    nameFr: 'Bovins',
    nameEn: 'Cattle',
    iconKey: 'cattle',
    productionTypes: [
      { code: 'dairy', nameFr: 'Laitier', nameEn: 'Dairy', purpose: 'milk' },
      { code: 'meat', nameFr: 'Viande', nameEn: 'Beef / Meat', purpose: 'meat' },
      { code: 'breeding', nameFr: 'Reproduction', nameEn: 'Breeding', purpose: 'breeding' },
    ],
    phases: [
      { code: 'calf', nameFr: 'Veau', nameEn: 'Calf', sortOrder: 1, minAgeDays: 0, targetAgeDays: 180, targetWeightG: 180000 },
      { code: 'heifer_steer', nameFr: 'Croissance / Génisse', nameEn: 'Grower / Heifer', sortOrder: 2, minAgeDays: 180, targetAgeDays: 540, targetWeightG: 420000 },
      { code: 'adult', nameFr: 'Production adulte', nameEn: 'Adult Production', sortOrder: 3, minAgeDays: 540, targetAgeDays: null, targetWeightG: 620000 },
    ],
  },
  {
    code: 'sheep',
    nameFr: 'Moutons',
    nameEn: 'Sheep',
    iconKey: 'sheep',
    productionTypes: [
      { code: 'meat', nameFr: 'Ovins viande', nameEn: 'Meat Sheep', purpose: 'meat' },
    ],
    phases: [
      { code: 'lamb', nameFr: 'Agneau', nameEn: 'Lamb', sortOrder: 1, minAgeDays: 0, targetAgeDays: 90, targetWeightG: 22000 },
      { code: 'fattening', nameFr: 'Engraissement', nameEn: 'Fattening', sortOrder: 2, minAgeDays: 90, targetAgeDays: 180, targetWeightG: 45000 },
    ],
  },
  {
    code: 'goat',
    nameFr: 'Chèvres',
    nameEn: 'Goats',
    iconKey: 'goat',
    productionTypes: [
      { code: 'dairy', nameFr: 'Caprins laitiers', nameEn: 'Dairy Goats', purpose: 'milk' },
      { code: 'meat', nameFr: 'Caprins viande', nameEn: 'Meat Goats', purpose: 'meat' },
    ],
    phases: [
      { code: 'kid', nameFr: 'Chevreau', nameEn: 'Kid', sortOrder: 1, minAgeDays: 0, targetAgeDays: 90, targetWeightG: 16000 },
      { code: 'adult', nameFr: 'Adulte', nameEn: 'Adult', sortOrder: 2, minAgeDays: 90, targetAgeDays: null, targetWeightG: 45000 },
    ],
  },
  {
    code: 'fish',
    nameFr: 'Poissons',
    nameEn: 'Fish',
    iconKey: 'fish',
    productionTypes: [
      { code: 'aquaculture', nameFr: 'Pisciculture', nameEn: 'Aquaculture', purpose: 'meat' },
    ],
    phases: [
      { code: 'fry', nameFr: 'Alevins', nameEn: 'Fingerlings', sortOrder: 1, minAgeDays: 0, targetAgeDays: 45, targetWeightG: 30 },
      { code: 'growout', nameFr: 'Grossissement', nameEn: 'Grow-out', sortOrder: 2, minAgeDays: 45, targetAgeDays: 180, targetWeightG: 500 },
    ],
  },
];

export async function provisionOrgDefaults(
  tx: TxContext,
  organizationId: string,
  farmId: string | null,
  companyName: string,
  country: string,
  currency: string,
  language: 'fr' | 'en',
): Promise<Record<string, { speciesId: string; phases: Record<string, string>; prodTypes: Record<string, string> }>> {
  const speciesMap: Record<string, { speciesId: string; phases: Record<string, string>; prodTypes: Record<string, string> }> = {};

  for (const sp of DEFAULT_SPECIES_CATALOG) {
    const existingSp = await tx.client.query<{ id: string }>(
      `SELECT id FROM species WHERE organization_id = $1 AND code = $2`,
      [organizationId, sp.code],
    );
    let speciesId = existingSp.rows[0]?.id;
    if (!speciesId) {
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO species (organization_id, code, name_fr, name_en, icon_key, is_custom)
         VALUES ($1, $2, $3, $4, $5, FALSE) RETURNING id`,
        [organizationId, sp.code, sp.nameFr, sp.nameEn, sp.iconKey],
      );
      speciesId = ins.rows[0].id;
    }

    const prodTypes: Record<string, string> = {};
    for (const pt of sp.productionTypes) {
      const exPt = await tx.client.query<{ id: string }>(
        `SELECT id FROM production_types WHERE organization_id = $1 AND species_id = $2 AND code = $3`,
        [organizationId, speciesId, pt.code],
      );
      if (exPt.rows[0]) {
        prodTypes[pt.code] = exPt.rows[0].id;
      } else {
        const insPt = await tx.client.query<{ id: string }>(
          `INSERT INTO production_types (organization_id, species_id, code, name_fr, name_en, purpose)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [organizationId, speciesId, pt.code, pt.nameFr, pt.nameEn, pt.purpose],
        );
        prodTypes[pt.code] = insPt.rows[0].id;
      }
    }

    const phases: Record<string, string> = {};
    for (const ph of sp.phases) {
      const exPh = await tx.client.query<{ id: string }>(
        `SELECT id FROM lifecycle_phases WHERE organization_id = $1 AND species_id = $2 AND code = $3`,
        [organizationId, speciesId, ph.code],
      );
      if (exPh.rows[0]) {
        phases[ph.code] = exPh.rows[0].id;
      } else {
        const insPh = await tx.client.query<{ id: string }>(
          `INSERT INTO lifecycle_phases (
             organization_id, species_id, code, name_fr, name_en, sort_order, min_age_days, target_age_days, target_weight_g
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [organizationId, speciesId, ph.code, ph.nameFr, ph.nameEn, ph.sortOrder, ph.minAgeDays, ph.targetAgeDays, ph.targetWeightG],
        );
        phases[ph.code] = insPh.rows[0].id;
      }
    }

    speciesMap[sp.code] = { speciesId, phases, prodTypes };
  }

  await tx.client.query(
    `INSERT INTO invoice_settings (organization_id, company_name, country, default_currency, footer_terms)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (organization_id) DO NOTHING`,
    [
      organizationId,
      companyName,
      country,
      currency,
      language === 'fr'
        ? 'Merci pour votre confiance. Paiement à réception selon les conditions convenues.'
        : 'Thank you for your business. Payable according to agreed terms.',
    ],
  );

  if (farmId) {
    await tx.client.query(
      `INSERT INTO stock_locations (organization_id, farm_id, code, name, location_type)
       VALUES ($1, $2, 'MAG-PRINC', $3, 'main_warehouse')
       ON CONFLICT (organization_id, code) DO NOTHING`,
      [organizationId, farmId, language === 'fr' ? 'Magasin principal' : 'Main Warehouse'],
    );
  }

  return speciesMap;
}

export async function registerOrganizationAndOwner(input: {
  email: string;
  password: string;
  fullName: string;
  organizationName: string;
  farmName: string;
  country: string;
  currency: string;
  language: 'fr' | 'en';
  timezone: string;
  deviceLabel?: string;
  ipAddress?: string;
}) {
  return withSystemTransaction(async (tx) => {
    const email = input.email.trim().toLowerCase();
    const existing = await tx.client.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
    if (existing.rows.length > 0) {
      throw new ApiError(409, 'EMAIL_EXISTS', 'Un compte utilise déjà cet e-mail / Email already registered');
    }

    const roleMap = await seedPermissionsAndSystemRoles(tx);
    const ownerRoleId = roleMap.owner;
    const passwordHash = await hashPassword(input.password);

    const slugBase = input.organizationName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'ferma';
    const slug = `${slugBase}-${generateRandomToken(3)}`;

    const settingsRes = await tx.client.query<{
      subscriptions_enabled: boolean;
      default_trial_days: number;
    }>(`SELECT subscriptions_enabled, default_trial_days FROM platform_settings WHERE id = 'global' LIMIT 1`);
    const subsEnabled = settingsRes.rows[0]?.subscriptions_enabled ?? false;
    const trialDays = Math.max(7, Number(settingsRes.rows[0]?.default_trial_days || 30));
    const initPlan = subsEnabled ? 'free' : 'pro';
    const initStatus = subsEnabled ? 'trialing' : 'active';
    const trialEnd = subsEnabled ? new Date(Date.now() + trialDays * 86400_000) : null;

    const orgRes = await tx.client.query<{ id: string }>(
      `INSERT INTO organizations (
         name, slug, country, default_currency, default_language, timezone, is_demo,
         subscription_plan, subscription_status, subscription_price_minor, subscription_currency,
         trial_ends_at, current_period_ends_at
       ) VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, 0, $4, $9, NOW() + INTERVAL '30 days') RETURNING id`,
      [
        input.organizationName.trim(),
        slug,
        input.country,
        input.currency.toUpperCase(),
        input.language,
        input.timezone,
        initPlan,
        initStatus,
        trialEnd,
      ],
    );
    const organizationId = orgRes.rows[0].id;

    const userRes = await tx.client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, locale, theme)
       VALUES ($1, $2, $3, $4, 'light') RETURNING id`,
      [email, passwordHash, input.fullName.trim(), input.language],
    );
    const userId = userRes.rows[0].id;

    await tx.client.query(
      `INSERT INTO memberships (user_id, organization_id, role_id, status)
       VALUES ($1, $2, $3, 'active')`,
      [userId, organizationId, ownerRoleId],
    );

    const farmRes = await tx.client.query<{ id: string }>(
      `INSERT INTO farms (organization_id, code, name, country, currency, timezone, language)
       VALUES ($1, 'FRM-01', $2, $3, $4, $5, $6) RETURNING id`,
      [organizationId, input.farmName.trim(), input.country, input.currency.toUpperCase(), input.timezone, input.language],
    );
    const farmId = farmRes.rows[0].id;

    await provisionOrgDefaults(
      tx,
      organizationId,
      farmId,
      input.organizationName.trim(),
      input.country,
      input.currency.toUpperCase(),
      input.language,
    );

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const sessRes = await tx.client.query<{ id: string }>(
      `INSERT INTO user_sessions (user_id, organization_id, active_farm_id, device_label, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [userId, organizationId, farmId, input.deviceLabel ?? 'Web Browser', input.ipAddress ?? '', expiresAt],
    );

    await recordAudit(tx, {
      organizationId,
      farmId,
      actorUserId: userId,
      eventType: 'organization.created',
      entityType: 'organization',
      entityId: organizationId,
      newValues: { name: input.organizationName, farmName: input.farmName },
      ipAddress: input.ipAddress,
    });

    const token = await signSessionToken({ sid: sessRes.rows[0].id, uid: userId, oid: organizationId });
    return { token, userId, organizationId, farmId, sessionId: sessRes.rows[0].id };
  });
}

export async function loginWithEmailPassword(input: {
  email?: string;
  identifier?: string;
  password: string;
  totpCode?: string;
  deviceLabel?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  return withSystemTransaction(async (tx) => {
    const ident = (input.identifier ?? input.email ?? '').trim().toLowerCase();
    if (!ident) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Identifiants invalides / Invalid credentials');
    }
    const res = await tx.client.query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      locale: string;
      mfa_enabled: boolean;
      mfa_secret_enc: string | null;
      is_active: boolean;
      is_platform_admin: boolean;
      organization_id: string;
      org_suspended: boolean;
      membership_status: string;
      role_code: string;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.locale, u.mfa_enabled, u.mfa_secret_enc, u.is_active,
              COALESCE(u.is_platform_admin, FALSE) AS is_platform_admin,
              m.organization_id, COALESCE(o.is_suspended, FALSE) AS org_suspended,
              m.status AS membership_status, r.code AS role_code
       FROM users u
       JOIN memberships m ON m.user_id = u.id
       JOIN organizations o ON o.id = m.organization_id
       JOIN roles r ON r.id = m.role_id
       WHERE LOWER(u.email) = $1 OR LOWER(u.username) = $1
       ORDER BY m.created_at ASC
       LIMIT 1`,
      [ident],
    );

    const user = res.rows[0];
    if (!user || !user.is_active || user.membership_status !== 'active') {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Identifiants invalides / Invalid email or password');
    }
    if (user.org_suspended && !user.is_platform_admin) {
      throw new ApiError(
        403,
        'ORGANIZATION_SUSPENDED',
        'Ce compte exploitation est actuellement suspendu — veuillez contacter l’administrateur FermaOne.',
      );
    }

    const ok = await verifyPassword(input.password, user.password_hash);
    if (!ok) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Identifiants invalides / Invalid email or password');
    }

    if (user.mfa_enabled && user.mfa_secret_enc) {
      if (!input.totpCode) {
        return { mfaRequired: true as const, userId: user.id };
      }
      const secret = decryptSecret(user.mfa_secret_enc);
      if (!verifyTotpCode(secret, input.totpCode)) {
        throw new ApiError(401, 'INVALID_MFA_CODE', 'Code de vérification invalide / Invalid authenticator code');
      }
    }

    const farmRes = await tx.client.query<{ id: string }>(
      `SELECT id FROM farms WHERE organization_id = $1 AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
      [user.organization_id],
    );
    const activeFarmId = farmRes.rows[0]?.id ?? null;

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const sessRes = await tx.client.query<{ id: string }>(
      `INSERT INTO user_sessions (user_id, organization_id, active_farm_id, device_label, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        user.id,
        user.organization_id,
        activeFarmId,
        input.deviceLabel ?? 'Web Browser',
        input.ipAddress ?? '',
        input.userAgent ?? '',
        expiresAt,
      ],
    );

    const token = await signSessionToken({
      sid: sessRes.rows[0].id,
      uid: user.id,
      oid: user.organization_id,
    });

    return {
      mfaRequired: false as const,
      token,
      sessionId: sessRes.rows[0].id,
      userId: user.id,
      organizationId: user.organization_id,
      roleCode: user.role_code,
      locale: user.locale === 'en' ? 'en' : 'fr',
    };
  });
}

export async function logoutSession(ctx: AuthContext): Promise<void> {
  await withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    await tx.client.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2`, [
      ctx.sessionId,
      ctx.userId,
    ]);
  });
}

export async function listUserSessions(ctx: AuthContext) {
  return withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const res = await tx.client.query(
      `SELECT id, device_label, ip_address, active_farm_id, revoked_at, expires_at, last_seen_at, created_at
       FROM user_sessions
       WHERE organization_id = $1 AND user_id = $2
       ORDER BY created_at DESC`,
      [ctx.organizationId, ctx.userId],
    );
    return res.rows;
  });
}

export async function revokeSession(ctx: AuthContext, targetSessionId: string): Promise<void> {
  await withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const res = await tx.client.query<{ user_id: string }>(
      `SELECT user_id FROM user_sessions WHERE id = $1 AND organization_id = $2`,
      [targetSessionId, ctx.organizationId],
    );
    const target = res.rows[0];
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'Session introuvable / Session not found');
    if (target.user_id !== ctx.userId) {
      requirePermission(ctx, 'users.manage');
    }
    await tx.client.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1`, [targetSessionId]);
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'session.revoked',
      entityType: 'user_session',
      entityId: targetSessionId,
    });
  });
}

export async function setupMfa(ctx: AuthContext) {
  const secret = generateTotpSecret();
  const encrypted = encryptSecret(secret);
  await withSystemTransaction(async (tx) => {
    await tx.client.query(`UPDATE users SET mfa_secret_enc = $2, updated_at = NOW() WHERE id = $1`, [
      ctx.userId,
      encrypted,
    ]);
  });
  return {
    secret,
    otpauthUri: buildOtpAuthUri(ctx.email, secret, 'FermaOne'),
  };
}

export async function verifyAndEnableMfa(ctx: AuthContext, code: string) {
  return withSystemTransaction(async (tx) => {
    const res = await tx.client.query<{ mfa_secret_enc: string | null }>(
      `SELECT mfa_secret_enc FROM users WHERE id = $1`,
      [ctx.userId],
    );
    const enc = res.rows[0]?.mfa_secret_enc;
    if (!enc) throw new ApiError(400, 'MFA_NOT_INITIALIZED', 'Configurez d’abord la clé MFA / Initialize MFA setup first');
    const secret = decryptSecret(enc);
    if (!verifyTotpCode(secret, code)) {
      throw new ApiError(400, 'INVALID_MFA_CODE', 'Code à 6 chiffres invalide / Invalid 6-digit code');
    }
    await tx.client.query(`UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE id = $1`, [ctx.userId]);
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'mfa.enabled',
      entityType: 'user',
      entityId: ctx.userId,
    });
    return { mfaEnabled: true };
  });
}

export async function disableMfa(ctx: AuthContext, code: string) {
  return withSystemTransaction(async (tx) => {
    const res = await tx.client.query<{ mfa_secret_enc: string | null; mfa_enabled: boolean }>(
      `SELECT mfa_secret_enc, mfa_enabled FROM users WHERE id = $1`,
      [ctx.userId],
    );
    const row = res.rows[0];
    if (!row?.mfa_enabled || !row.mfa_secret_enc) return { mfaEnabled: false };
    const secret = decryptSecret(row.mfa_secret_enc);
    if (!verifyTotpCode(secret, code)) {
      throw new ApiError(400, 'INVALID_MFA_CODE', 'Code MFA invalide / Invalid MFA code');
    }
    await tx.client.query(
      `UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL, updated_at = NOW() WHERE id = $1`,
      [ctx.userId],
    );
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'mfa.disabled',
      entityType: 'user',
      entityId: ctx.userId,
    });
    return { mfaEnabled: false };
  });
}

export async function requestPasswordReset(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const created = await withSystemTransaction(async (tx) => {
    const res = await tx.client.query<{ id: string; full_name: string | null; locale: string | null }>(
      `SELECT id, full_name, locale FROM users WHERE email = $1`,
      [email],
    );
    const user = res.rows[0];
    if (!user) {
      return null;
    }
    const rawToken = generateRandomToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await tx.client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt],
    );
    return {
      rawToken,
      fullName: user.full_name,
      locale: (user.locale === 'en' ? 'en' : 'fr') as 'fr' | 'en',
    };
  });

  if (!created) {
    return { requested: true, emailSent: false, devToken: null };
  }

  const mailResult = await sendPasswordResetEmail({
    to: email,
    fullName: created.fullName,
    resetToken: created.rawToken,
    locale: created.locale,
  });

  // Never leak raw reset tokens in production API responses
  return {
    requested: true,
    emailSent: mailResult.sent,
    devToken: process.env.NODE_ENV !== 'production' ? created.rawToken : null,
  };
}

export async function confirmPasswordReset(rawToken: string, newPassword: string) {
  const tokenHash = sha256Hex(rawToken.trim());
  const passwordHash = await hashPassword(newPassword);
  return withSystemTransaction(async (tx) => {
    const res = await tx.client.query<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    const tokenRow = res.rows[0];
    if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() <= Date.now()) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Lien expiré ou invalide / Invalid or expired reset link');
    }
    await tx.client.query(`UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1`, [
      tokenRow.user_id,
      passwordHash,
    ]);
    await tx.client.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [tokenRow.id]);
    await tx.client.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
      tokenRow.user_id,
    ]);
    return { reset: true };
  });
}

export async function updateUserPreferences(
  ctx: AuthContext,
  input: { locale?: 'fr' | 'en'; theme?: 'light' | 'dark'; activeFarmId?: string | null },
) {
  await withSystemTransaction(async (tx) => {
    if (input.locale || input.theme) {
      await tx.client.query(
        `UPDATE users
         SET locale = COALESCE($2, locale),
             theme = COALESCE($3, theme),
             updated_at = NOW()
         WHERE id = $1`,
        [ctx.userId, input.locale ?? null, input.theme ?? null],
      );
    }
    if (input.activeFarmId !== undefined) {
      if (input.activeFarmId) {
        const fRes = await tx.client.query<{ id: string }>(
          `SELECT id FROM farms WHERE id = $1 AND organization_id = $2`,
          [input.activeFarmId, ctx.organizationId],
        );
        if (!fRes.rows[0]) {
          throw new ApiError(404, 'FARM_NOT_FOUND', 'Ferme introuvable / Farm not found');
        }
      }
      await tx.client.query(`UPDATE user_sessions SET active_farm_id = $2 WHERE id = $1`, [
        ctx.sessionId,
        input.activeFarmId,
      ]);
    }
  });
}

export async function listRoles(ctx: AuthContext) {
  return withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const rolesRes = await tx.client.query<{
      id: string;
      organization_id: string | null;
      code: string;
      name_fr: string;
      name_en: string;
      description_fr: string;
      description_en: string;
      is_system: boolean;
      is_owner_only: boolean;
    }>(
      `SELECT id, organization_id, code, name_fr, name_en, description_fr, description_en, is_system, is_owner_only
       FROM roles
       WHERE organization_id IS NULL OR organization_id = $1
       ORDER BY is_system DESC, name_fr ASC`,
      [ctx.organizationId],
    );
    const rpRes = await tx.client.query<{ role_id: string; permission_key: string }>(
      `SELECT role_id, permission_key FROM role_permissions`,
    );
    const permByRole = new Map<string, string[]>();
    for (const row of rpRes.rows) {
      const list = permByRole.get(row.role_id) ?? [];
      list.push(row.permission_key);
      permByRole.set(row.role_id, list);
    }
    return rolesRes.rows.map((r) => ({
      ...r,
      permissions: permByRole.get(r.id) ?? [],
    }));
  });
}

export async function createOrUpdateCustomRole(
  ctx: AuthContext,
  input: {
    id?: string;
    code?: string;
    nameFr: string;
    nameEn: string;
    descriptionFr?: string;
    descriptionEn?: string;
    permissions: string[];
  },
) {
  requirePermission(ctx, 'roles.manage');

  // Anti-escalation: non-owner cannot grant permissions they do not possess
  if (!ctx.isOwner) {
    for (const p of input.permissions) {
      if (!ctx.permissions.has(p)) {
        throw new ApiError(
          403,
          'PRIVILEGE_ESCALATION_BLOCKED',
          `Impossible d'attribuer une permission que vous ne détenez pas (${p})`,
        );
      }
    }
  }

  return withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    let roleId = input.id;
    if (roleId) {
      const ex = await tx.client.query<{ id: string; is_system: boolean; organization_id: string | null }>(
        `SELECT id, is_system, organization_id FROM roles WHERE id = $1`,
        [roleId],
      );
      const role = ex.rows[0];
      if (!role || role.is_system || role.organization_id !== ctx.organizationId) {
        throw new ApiError(403, 'ROLE_READ_ONLY', 'Les rôles système ne peuvent pas être modifiés / System roles cannot be edited');
      }
      await tx.client.query(
        `UPDATE roles SET name_fr = $2, name_en = $3, description_fr = $4, description_en = $5 WHERE id = $1`,
        [roleId, input.nameFr, input.nameEn, input.descriptionFr ?? '', input.descriptionEn ?? ''],
      );
    } else {
      const code = (input.code || input.nameEn || input.nameFr)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/(^_|_$)/g, '') + '_' + generateRandomToken(2);
      const ins = await tx.client.query<{ id: string }>(
        `INSERT INTO roles (organization_id, code, name_fr, name_en, description_fr, description_en, is_system, is_owner_only)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, FALSE) RETURNING id`,
        [ctx.organizationId, code, input.nameFr, input.nameEn, input.descriptionFr ?? '', input.descriptionEn ?? ''],
      );
      roleId = ins.rows[0].id;
    }

    await tx.client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
    for (const p of input.permissions) {
      await tx.client.query(
        `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [roleId, p],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'role.saved',
      entityType: 'role',
      entityId: roleId,
      newValues: { nameFr: input.nameFr, permissions: input.permissions },
    });

    return { id: roleId };
  });
}

export async function listTeamMembers(ctx: AuthContext) {
  return withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const res = await tx.client.query(
      `SELECT m.id AS membership_id, m.user_id, m.status, m.role_id,
              u.email, u.username, u.full_name, u.phone, u.locale, u.mfa_enabled,
              r.code AS role_code, r.name_fr AS role_name_fr, r.name_en AS role_name_en
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       JOIN roles r ON r.id = m.role_id
       WHERE m.organization_id = $1
       ORDER BY u.full_name ASC`,
      [ctx.organizationId],
    );
    const scopesRes = await tx.client.query<{
      id: string;
      membership_id: string;
      farm_id: string | null;
      species_id: string | null;
      building_id: string | null;
      lot_id: string | null;
    }>(`SELECT id, membership_id, farm_id, species_id, building_id, lot_id FROM membership_scopes WHERE organization_id = $1`, [
      ctx.organizationId,
    ]);
    const scopesMap = new Map<string, typeof scopesRes.rows>();
    for (const s of scopesRes.rows) {
      const list = scopesMap.get(s.membership_id) ?? [];
      list.push(s);
      scopesMap.set(s.membership_id, list);
    }
    return res.rows.map((r) => ({
      ...r,
      scopes: scopesMap.get(r.membership_id as string) ?? [],
    }));
  });
}

export async function inviteTeamMember(
  ctx: AuthContext,
  input: {
    email: string;
    fullName?: string;
    roleId: string;
    farmId?: string | null;
    speciesId?: string | null;
    buildingId?: string | null;
    lotId?: string | null;
  },
) {
  requirePermission(ctx, 'users.invite', { farmId: input.farmId });

  const created = await withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const roleRes = await tx.client.query<{
      id: string;
      code: string;
      name_fr: string;
      name_en: string;
      is_owner_only: boolean;
    }>(
      `SELECT id, code, name_fr, name_en, is_owner_only FROM roles WHERE id = $1 AND (organization_id IS NULL OR organization_id = $2)`,
      [input.roleId, ctx.organizationId],
    );
    const role = roleRes.rows[0];
    if (!role) throw new ApiError(404, 'ROLE_NOT_FOUND', 'Rôle introuvable / Role not found');
    if (role.is_owner_only && !ctx.isOwner) {
      throw new ApiError(403, 'OWNER_ONLY', 'Seul le propriétaire peut attribuer ce rôle / Only Owner can assign Owner role');
    }

    // Prevent non-owner from inviting someone with broader permissions than their own
    if (!ctx.isOwner) {
      const rpRes = await tx.client.query<{ permission_key: string }>(
        `SELECT permission_key FROM role_permissions WHERE role_id = $1`,
        [role.id],
      );
      for (const rp of rpRes.rows) {
        if (!ctx.permissions.has(rp.permission_key)) {
          throw new ApiError(403, 'PRIVILEGE_ESCALATION_BLOCKED', 'Impossible d’inviter avec un rôle supérieur au vôtre');
        }
      }
    }

    const orgRes = await tx.client.query<{ name: string }>(
      `SELECT name FROM organizations WHERE id = $1`,
      [ctx.organizationId],
    );
    const inviterRes = await tx.client.query<{ full_name: string; locale: string | null }>(
      `SELECT full_name, locale FROM users WHERE id = $1`,
      [ctx.userId],
    );

    const rawToken = generateRandomToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const ins = await tx.client.query<{ id: string }>(
      `INSERT INTO invitations (
         organization_id, email, full_name, role_id, farm_id, species_id, building_id, lot_id,
         token_hash, invited_by_user_id, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        ctx.organizationId,
        input.email.trim().toLowerCase(),
        input.fullName ?? '',
        role.id,
        input.farmId ?? null,
        input.speciesId ?? null,
        input.buildingId ?? null,
        input.lotId ?? null,
        tokenHash,
        ctx.userId,
        expiresAt,
      ],
    );

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId ?? null,
      actorUserId: ctx.userId,
      eventType: 'team.invited',
      entityType: 'invitation',
      entityId: ins.rows[0].id,
      newValues: { email: input.email.trim().toLowerCase(), roleCode: role.code },
    });

    const inviterLocale = (inviterRes.rows[0]?.locale === 'en' ? 'en' : 'fr') as 'fr' | 'en';
    return {
      id: ins.rows[0].id,
      inviteToken: rawToken,
      expiresAt,
      organizationName: orgRes.rows[0]?.name || 'FermaOne',
      inviterName: inviterRes.rows[0]?.full_name || 'FermaOne',
      roleName: inviterLocale === 'en' ? role.name_en : role.name_fr,
      locale: inviterLocale,
    };
  });

  const mailResult = await sendTeamInvitationEmail({
    to: input.email.trim().toLowerCase(),
    fullName: input.fullName,
    organizationName: created.organizationName,
    inviterName: created.inviterName,
    roleName: created.roleName,
    inviteToken: created.inviteToken,
    locale: created.locale,
  });

  return {
    id: created.id,
    inviteToken: created.inviteToken,
    expiresAt: created.expiresAt,
    emailSent: mailResult.sent,
    emailProvider: mailResult.provider,
  };
}

export async function createTeamMemberDirect(
  ctx: AuthContext,
  input: {
    fullName: string;
    username: string;
    password: string;
    email?: string | null;
    phone?: string;
    roleId: string;
    farmId?: string | null;
    speciesIds?: string[];
    locale?: 'fr' | 'en';
  },
) {
  if (!ctx.permissions.has('users.manage') && !ctx.permissions.has('users.invite')) {
    requirePermission(ctx, 'users.manage', { farmId: input.farmId });
  } else if (input.farmId) {
    const scopePerm = ctx.permissions.has('users.manage') ? 'users.manage' : 'users.invite';
    requirePermission(ctx, scopePerm, { farmId: input.farmId });
  }

  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new ApiError(
      400,
      'INVALID_USERNAME',
      'Le pseudo doit contenir 3 à 32 caractères (lettres, chiffres, point, tiret)',
    );
  }
  if (input.password.length < 6) {
    throw new ApiError(400, 'WEAK_PASSWORD', 'Le mot de passe doit contenir au moins 6 caractères');
  }

  const cleanFullName = input.fullName.trim();
  if (cleanFullName.length < 2) {
    throw new ApiError(400, 'INVALID_NAME', 'Nom complet requis');
  }

  const optionalEmail = input.email?.trim().toLowerCase() || '';
  const loginEmail =
    optionalEmail || `${username}.${ctx.organizationId.slice(0, 6)}@pseudo.fermaone.local`;
  const passwordHash = await hashPassword(input.password);

  return withSystemTransaction(async (tx) => {
    const roleRes = await tx.client.query<{ id: string; code: string; is_owner_only: boolean }>(
      `SELECT id, code, is_owner_only FROM roles WHERE id = $1 AND (organization_id IS NULL OR organization_id = $2)`,
      [input.roleId, ctx.organizationId],
    );
    const role = roleRes.rows[0];
    if (!role) throw new ApiError(404, 'ROLE_NOT_FOUND', 'Rôle introuvable / Role not found');
    if (role.is_owner_only && !ctx.isOwner) {
      throw new ApiError(403, 'OWNER_ONLY', 'Seul le propriétaire peut attribuer ce rôle');
    }
    if (!ctx.isOwner) {
      const rpRes = await tx.client.query<{ permission_key: string }>(
        `SELECT permission_key FROM role_permissions WHERE role_id = $1`,
        [role.id],
      );
      for (const rp of rpRes.rows) {
        if (!ctx.permissions.has(rp.permission_key)) {
          throw new ApiError(403, 'PRIVILEGE_ESCALATION_BLOCKED', 'Impossible de créer un rôle supérieur au vôtre');
        }
      }
    }

    const dupUsername = await tx.client.query<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(username) = $1`,
      [username],
    );
    if (dupUsername.rows.length > 0) {
      throw new ApiError(409, 'USERNAME_EXISTS', 'Ce pseudo est déjà utilisé — choisissez-en un autre');
    }

    const dupEmail = await tx.client.query<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1`,
      [loginEmail],
    );
    if (dupEmail.rows.length > 0) {
      throw new ApiError(409, 'EMAIL_EXISTS', 'Un compte utilise déjà cet identifiant / e-mail');
    }

    const cleanSpeciesIds = [...new Set((input.speciesIds || []).filter(Boolean))];
    if (cleanSpeciesIds.length > 0) {
      const spRes = await tx.client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM species WHERE organization_id = $1 AND id = ANY($2::uuid[])`,
        [ctx.organizationId, cleanSpeciesIds],
      );
      if (Number(spRes.rows[0]?.cnt || 0) !== cleanSpeciesIds.length) {
        throw new ApiError(400, 'INVALID_SPECIES', 'Espèce assignée introuvable');
      }
    }

    let userId: string;
    try {
      const uIns = await tx.client.query<{ id: string }>(
        `INSERT INTO users (email, username, password_hash, full_name, phone, locale)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [loginEmail, username, passwordHash, cleanFullName, input.phone?.trim() || null, input.locale ?? 'fr'],
      );
      userId = uIns.rows[0].id;
    } catch (err: unknown) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === '23505') {
        throw new ApiError(409, 'USERNAME_EXISTS', 'Ce pseudo ou identifiant est déjà utilisé');
      }
      throw err;
    }

    const memRes = await tx.client.query<{ id: string }>(
      `INSERT INTO memberships (user_id, organization_id, role_id, status)
       VALUES ($1, $2, $3, 'active') RETURNING id`,
      [userId, ctx.organizationId, role.id],
    );
    const membershipId = memRes.rows[0].id;

    if (cleanSpeciesIds.length > 0) {
      for (const spId of cleanSpeciesIds) {
        await tx.client.query(
          `INSERT INTO membership_scopes (organization_id, membership_id, farm_id, species_id)
           VALUES ($1, $2, $3, $4)`,
          [ctx.organizationId, membershipId, input.farmId ?? null, spId],
        );
      }
    } else if (input.farmId) {
      await tx.client.query(
        `INSERT INTO membership_scopes (organization_id, membership_id, farm_id)
         VALUES ($1, $2, $3)`,
        [ctx.organizationId, membershipId, input.farmId],
      );
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      farmId: input.farmId ?? null,
      actorUserId: ctx.userId,
      eventType: 'team.member_created_direct',
      entityType: 'membership',
      entityId: membershipId,
      newValues: { username, fullName: cleanFullName, roleCode: role.code, speciesIds: cleanSpeciesIds },
    });

    return { userId, membershipId, username, fullName: cleanFullName, email: optionalEmail || null };
  });
}

export async function acceptInvitation(input: {
  token: string;
  password: string;
  fullName?: string;
  locale?: 'fr' | 'en';
}) {
  const tokenHash = sha256Hex(input.token.trim());
  const passwordHash = await hashPassword(input.password);

  return withSystemTransaction(async (tx) => {
    const invRes = await tx.client.query<{
      id: string;
      organization_id: string;
      email: string;
      full_name: string;
      role_id: string;
      farm_id: string | null;
      species_id: string | null;
      building_id: string | null;
      lot_id: string | null;
      expires_at: string;
      accepted_at: string | null;
    }>(`SELECT * FROM invitations WHERE token_hash = $1`, [tokenHash]);
    const inv = invRes.rows[0];
    if (!inv || inv.accepted_at || new Date(inv.expires_at).getTime() <= Date.now()) {
      throw new ApiError(400, 'INVALID_INVITATION', 'Invitation expirée ou déjà utilisée / Invalid or expired invitation');
    }

    const existingUser = await tx.client.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [inv.email]);
    let userId = existingUser.rows[0]?.id;
    if (!userId) {
      const insUser = await tx.client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, locale) VALUES ($1, $2, $3, $4) RETURNING id`,
        [inv.email, passwordHash, input.fullName?.trim() || inv.full_name || inv.email.split('@')[0], input.locale ?? 'fr'],
      );
      userId = insUser.rows[0].id;
    }

    const memRes = await tx.client.query<{ id: string }>(
      `INSERT INTO memberships (user_id, organization_id, role_id, status)
       VALUES ($1, $2, $3, 'active')
       ON CONFLICT (user_id, organization_id) DO UPDATE SET role_id = EXCLUDED.role_id, status = 'active'
       RETURNING id`,
      [userId, inv.organization_id, inv.role_id],
    );
    const membershipId = memRes.rows[0].id;

    if (inv.farm_id || inv.species_id || inv.building_id || inv.lot_id) {
      await tx.client.query(
        `INSERT INTO membership_scopes (organization_id, membership_id, farm_id, species_id, building_id, lot_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [inv.organization_id, membershipId, inv.farm_id, inv.species_id, inv.building_id, inv.lot_id],
      );
    }

    await tx.client.query(`UPDATE invitations SET accepted_at = NOW() WHERE id = $1`, [inv.id]);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const sessRes = await tx.client.query<{ id: string }>(
      `INSERT INTO user_sessions (user_id, organization_id, active_farm_id, device_label, expires_at)
       VALUES ($1, $2, $3, 'Web Browser', $4) RETURNING id`,
      [userId, inv.organization_id, inv.farm_id, expiresAt],
    );

    const token = await signSessionToken({ sid: sessRes.rows[0].id, uid: userId, oid: inv.organization_id });
    return { token, userId, organizationId: inv.organization_id };
  });
}

export async function updateMemberRoleAndScopes(
  ctx: AuthContext,
  membershipId: string,
  input: {
    roleId?: string;
    status?: 'active' | 'suspended' | 'revoked';
    scopes?: Array<{ farmId?: string | null; speciesId?: string | null; buildingId?: string | null; lotId?: string | null }>;
  },
) {
  requirePermission(ctx, 'users.manage');

  return withTenantTransaction(ctx.organizationId, ctx.userId, async (tx) => {
    const ex = await tx.client.query<{ id: string; user_id: string; role_id: string; role_code: string }>(
      `SELECT m.id, m.user_id, m.role_id, r.code AS role_code
       FROM memberships m JOIN roles r ON r.id = m.role_id
       WHERE m.id = $1 AND m.organization_id = $2`,
      [membershipId, ctx.organizationId],
    );
    const target = ex.rows[0];
    if (!target) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable / Member not found');

    if (target.role_code === 'owner' && !ctx.isOwner) {
      throw new ApiError(403, 'OWNER_ONLY', 'Seul le propriétaire peut modifier le compte propriétaire');
    }

    if (input.roleId) {
      const rRes = await tx.client.query<{ id: string; is_owner_only: boolean }>(
        `SELECT id, is_owner_only FROM roles WHERE id = $1 AND (organization_id IS NULL OR organization_id = $2)`,
        [input.roleId, ctx.organizationId],
      );
      const nextRole = rRes.rows[0];
      if (!nextRole) throw new ApiError(404, 'ROLE_NOT_FOUND', 'Rôle introuvable / Role not found');
      if (nextRole.is_owner_only) requireOwner(ctx);
      if (!ctx.isOwner) {
        const rpRes = await tx.client.query<{ permission_key: string }>(
          `SELECT permission_key FROM role_permissions WHERE role_id = $1`,
          [nextRole.id],
        );
        for (const rp of rpRes.rows) {
          if (!ctx.permissions.has(rp.permission_key)) {
            throw new ApiError(403, 'PRIVILEGE_ESCALATION_BLOCKED', 'Impossible d’attribuer des permissions supérieures aux vôtres');
          }
        }
      }
      await tx.client.query(`UPDATE memberships SET role_id = $2, updated_at = NOW() WHERE id = $1`, [
        membershipId,
        nextRole.id,
      ]);
    }

    if (input.status) {
      if (target.user_id === ctx.userId && input.status !== 'active') {
        throw new ApiError(400, 'SELF_REVOKE_BLOCKED', 'Impossible de suspendre votre propre accès');
      }
      await tx.client.query(`UPDATE memberships SET status = $2, updated_at = NOW() WHERE id = $1`, [
        membershipId,
        input.status,
      ]);
      if (input.status !== 'active') {
        await tx.client.query(
          `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND organization_id = $2 AND revoked_at IS NULL`,
          [target.user_id, ctx.organizationId],
        );
      }
    }

    if (input.scopes) {
      await tx.client.query(`DELETE FROM membership_scopes WHERE membership_id = $1`, [membershipId]);
      for (const s of input.scopes) {
        await tx.client.query(
          `INSERT INTO membership_scopes (organization_id, membership_id, farm_id, species_id, building_id, lot_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [ctx.organizationId, membershipId, s.farmId ?? null, s.speciesId ?? null, s.buildingId ?? null, s.lotId ?? null],
        );
      }
    }

    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      eventType: 'member.updated',
      entityType: 'membership',
      entityId: membershipId,
      newValues: input as Record<string, unknown>,
    });

    return { updated: true };
  });
}
