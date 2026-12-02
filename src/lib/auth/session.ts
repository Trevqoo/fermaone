import { cookies, headers } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { withSystemTransaction, withTenantTransaction, type TxContext } from '@/db';
import { verifySessionToken } from './jwt';
import type { PermissionKey } from '@/domain/identity/permissions';

export const AUTH_COOKIE_NAME = 'fermaone_session';

export interface MembershipScope {
  id: string;
  farmId: string | null;
  speciesId: string | null;
  buildingId: string | null;
  lotId: string | null;
}

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  locale: 'fr' | 'en';
  theme: 'light' | 'dark';
  mfaEnabled: boolean;
  isPlatformAdmin: boolean;
  organizationId: string;
  organizationName: string;
  organizationCurrency: string;
  organizationCountry: string;
  organizationTimezone: string;
  isDemoOrg: boolean;
  subscriptionPlan: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  currentPeriodEndsAt: string | null;
  maxFarms: number;
  maxUsers: number;
  activeFarmId: string | null;
  membershipId: string;
  roleId: string;
  roleCode: string;
  roleNameFr: string;
  roleNameEn: string;
  isOwner: boolean;
  permissions: Set<string>;
  scopes: MembershipScope[];
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function resolveAuthFromToken(token: string | undefined | null): Promise<AuthContext | null> {
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  return withSystemTransaction(async (tx) => {
    const res = await tx.client.query<{
      session_id: string;
      user_id: string;
      email: string;
      full_name: string;
      locale: string;
      theme: string;
      mfa_enabled: boolean;
      is_platform_admin: boolean;
      user_active: boolean;
      organization_id: string;
      org_name: string;
      default_currency: string;
      country: string;
      timezone: string;
      is_demo: boolean;
      is_suspended: boolean;
      subscription_plan: string;
      subscription_status: string;
      trial_ends_at: string | null;
      current_period_ends_at: string | null;
      max_farms: number;
      max_users: number;
      active_farm_id: string | null;
      revoked_at: string | null;
      expires_at: string;
      membership_id: string;
      membership_status: string;
      role_id: string;
      role_code: string;
      role_name_fr: string;
      role_name_en: string;
    }>(
      `SELECT
         s.id AS session_id,
         u.id AS user_id,
         u.email,
         u.full_name,
         u.locale,
         u.theme,
         u.mfa_enabled,
         COALESCE(u.is_platform_admin, FALSE) AS is_platform_admin,
         u.is_active AS user_active,
         o.id AS organization_id,
         o.name AS org_name,
         o.default_currency,
         o.country,
         o.timezone,
         o.is_demo,
         COALESCE(o.is_suspended, FALSE) AS is_suspended,
         COALESCE(o.subscription_plan, 'pro') AS subscription_plan,
         COALESCE(o.subscription_status, 'active') AS subscription_status,
         o.trial_ends_at,
         o.current_period_ends_at,
         COALESCE(o.max_farms, 10) AS max_farms,
         COALESCE(o.max_users, 50) AS max_users,
         s.active_farm_id,
         s.revoked_at,
         s.expires_at,
         m.id AS membership_id,
         m.status AS membership_status,
         r.id AS role_id,
         r.code AS role_code,
         r.name_fr AS role_name_fr,
         r.name_en AS role_name_en
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN organizations o ON o.id = s.organization_id
       JOIN memberships m ON m.user_id = u.id AND m.organization_id = o.id
       JOIN roles r ON r.id = m.role_id
       WHERE s.id = $1 AND s.user_id = $2 AND s.organization_id = $3`,
      [payload.sid, payload.uid, payload.oid],
    );

    const row = res.rows[0];
    if (!row) return null;
    if (row.revoked_at) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) return null;
    if (!row.user_active || row.membership_status !== 'active') return null;
    if (row.is_suspended && !row.is_platform_admin) return null;

    const permsRes = await tx.client.query<{ permission_key: string }>(
      `SELECT permission_key FROM role_permissions WHERE role_id = $1`,
      [row.role_id],
    );
    const scopesRes = await tx.client.query<{
      id: string;
      farm_id: string | null;
      species_id: string | null;
      building_id: string | null;
      lot_id: string | null;
    }>(
      `SELECT id, farm_id, species_id, building_id, lot_id
       FROM membership_scopes WHERE membership_id = $1`,
      [row.membership_id],
    );

    await tx.client.query(`UPDATE user_sessions SET last_seen_at = NOW() WHERE id = $1`, [row.session_id]);

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      locale: row.locale === 'en' ? 'en' : 'fr',
      theme: row.theme === 'dark' ? 'dark' : 'light',
      mfaEnabled: row.mfa_enabled,
      isPlatformAdmin: row.is_platform_admin,
      organizationId: row.organization_id,
      organizationName: row.org_name,
      organizationCurrency: row.default_currency,
      organizationCountry: row.country,
      organizationTimezone: row.timezone,
      isDemoOrg: row.is_demo,
      subscriptionPlan: row.subscription_plan,
      subscriptionStatus: row.subscription_status,
      trialEndsAt: row.trial_ends_at,
      currentPeriodEndsAt: row.current_period_ends_at,
      maxFarms: Number(row.max_farms || 10),
      maxUsers: Number(row.max_users || 50),
      activeFarmId: row.active_farm_id,
      membershipId: row.membership_id,
      roleId: row.role_id,
      roleCode: row.role_code,
      roleNameFr: row.role_name_fr,
      roleNameEn: row.role_name_en,
      isOwner: row.role_code === 'owner',
      permissions: new Set(permsRes.rows.map((p) => p.permission_key)),
      scopes: scopesRes.rows.map((s) => ({
        id: s.id,
        farmId: s.farm_id,
        speciesId: s.species_id,
        buildingId: s.building_id,
        lotId: s.lot_id,
      })),
    };
  });
}

export async function getAuthContext(req?: NextRequest): Promise<AuthContext | null> {
  if (req) {
    const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
    const bearer = req.headers.get('authorization');
    const headerToken = bearer?.startsWith('Bearer ') ? bearer.slice(7).trim() : null;
    return resolveAuthFromToken(cookieToken || headerToken);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (token) return resolveAuthFromToken(token);
  const hdrs = await headers();
  const bearer = hdrs.get('authorization');
  const headerToken = bearer?.startsWith('Bearer ') ? bearer.slice(7).trim() : null;
  return resolveAuthFromToken(headerToken);
}

export async function requireAuth(req?: NextRequest): Promise<AuthContext> {
  const ctx = await getAuthContext(req);
  if (!ctx) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentification requise / Authentication required');
  }
  return ctx;
}

export interface ScopeTarget {
  farmId?: string | null;
  speciesId?: string | null;
  buildingId?: string | null;
  lotId?: string | null;
}

export function hasScopeAccess(ctx: AuthContext, target?: ScopeTarget): boolean {
  if (ctx.isOwner || ctx.scopes.length === 0 || !target) return true;
  return ctx.scopes.some((s) => {
    if (s.farmId && target.farmId && s.farmId !== target.farmId) return false;
    if (s.speciesId && target.speciesId && s.speciesId !== target.speciesId) return false;
    if (s.buildingId && target.buildingId && s.buildingId !== target.buildingId) return false;
    if (s.lotId && target.lotId && s.lotId !== target.lotId) return false;
    return true;
  });
}

export function hasPermission(ctx: AuthContext, permission: PermissionKey, target?: ScopeTarget): boolean {
  if (!ctx.permissions.has(permission)) return false;
  return hasScopeAccess(ctx, target);
}

export function requirePermission(ctx: AuthContext, permission: PermissionKey, target?: ScopeTarget): void {
  if (!ctx.permissions.has(permission)) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      `Permission manquante (${permission}) / Missing permission (${permission})`,
    );
  }
  if (target && !hasScopeAccess(ctx, target)) {
    throw new ApiError(
      403,
      'SCOPE_FORBIDDEN',
      'Accès refusé hors de votre ferme ou périmètre assigné / Access denied outside assigned farm or scope',
    );
  }
}

export function requireOwner(ctx: AuthContext): void {
  if (!ctx.isOwner) {
    throw new ApiError(
      403,
      'OWNER_ONLY',
      'Action réservée au propriétaire / Owner-only action',
    );
  }
}

export function requirePlatformAdmin(ctx: AuthContext): void {
  if (!ctx.isPlatformAdmin) {
    throw new ApiError(
      403,
      'PLATFORM_ADMIN_ONLY',
      'Accès réservé au Super-Admin de la plateforme FermaOne / Super-Admin access required',
    );
  }
}

export async function withAuthTenantTx<T>(
  ctx: AuthContext,
  fn: (tx: TxContext) => Promise<T>,
): Promise<T> {
  return withTenantTransaction(ctx.organizationId, ctx.userId, fn);
}

export function verifyCsrfOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin = req.headers.get('origin');
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.headers.get('host');
  if (!origin || !host) return;
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host !== host) {
      throw new ApiError(403, 'CSRF_ORIGIN_MISMATCH', 'Requête cross-origin refusée / Cross-origin request rejected');
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(403, 'CSRF_INVALID_ORIGIN', 'Origine invalide / Invalid request origin');
  }
}

export function setAuthCookie(res: NextResponse, token: string): void {
  res.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.APP_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearAuthCookie(res: NextResponse): void {
  res.cookies.set(AUTH_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.APP_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json(
      { error: err.code, message: err.message, details: err.details },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'Données invalides / Invalid input',
        issues: err.issues,
      },
      { status: 400 },
    );
  }
  const pgErr = err as { code?: string; message?: string };
  if (pgErr?.code === '23505') {
    return NextResponse.json(
      { error: 'CONFLICT', message: 'Doublon détecté / Duplicate record' },
      { status: 409 },
    );
  }
  if (pgErr?.code === '23514') {
    return NextResponse.json(
      { error: 'INVARIANT_VIOLATION', message: 'Contrainte métier violée / Business invariant violated' },
      { status: 400 },
    );
  }
  console.error('[FermaOne API Error]', err);
  return NextResponse.json(
    { error: 'INTERNAL_ERROR', message: 'Erreur interne du serveur / Internal server error' },
    { status: 500 },
  );
}
