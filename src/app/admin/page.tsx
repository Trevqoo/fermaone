'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  KeyRound,
  PawPrint,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';

interface PlanConfig {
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

interface AdminOverviewResponse {
  kpis: {
    totalOrganizations: number;
    realOrganizations: number;
    demoOrganizations: number;
    suspendedOrganizations: number;
    totalUsers: number;
    totalFarms: number;
    totalLots: number;
    totalLivingAnimals: number;
    paidSubscribersCount: number;
    estimatedMrrXof: number;
    pendingRequestsCount: number;
  };
  settings: {
    subscriptions_enabled: boolean;
    default_trial_days: number;
    plans_json: PlanConfig[];
    payment_instructions_fr: string;
    payment_instructions_en: string;
    support_phone: string;
    support_email: string;
  };
  organizations: Array<{
    id: string;
    name: string;
    country: string;
    default_currency: string;
    is_demo: boolean;
    is_suspended: boolean;
    subscription_plan: 'free' | 'starter' | 'pro' | 'enterprise';
    subscription_status: string;
    subscription_interval: string;
    current_period_ends_at: string | null;
    max_farms: number;
    max_users: number;
    created_at: string;
    owner_name: string | null;
    owner_email: string | null;
    farms_count: number;
    users_count: number;
    lots_count: number;
    living_animals: number;
    estimated_mrr_xof: number;
  }>;
  users: Array<{
    id: string;
    email: string;
    username: string | null;
    full_name: string;
    is_active: boolean;
    is_platform_admin: boolean;
    mfa_enabled: boolean;
    organization_name: string | null;
    role_code: string | null;
    role_name_fr: string | null;
    role_name_en: string | null;
    created_at: string;
  }>;
  requests: Array<{
    id: string;
    organization_name: string;
    requester_name: string | null;
    requester_email: string | null;
    requested_plan: string;
    billing_interval: string;
    payment_method: string;
    payment_reference: string | null;
    amount_minor: number;
    currency: string;
    status: string;
    notes: string | null;
    created_at: string;
  }>;
}

export default function PlatformAdminPage() {
  const { session, locale, dict } = useFerma();
  const toast = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'orgs' | 'plans' | 'users' | 'requests'>('orgs');
  const [searchOrg, setSearchOrg] = useState('');
  const [searchUser, setSearchUser] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetUserModal, setResetUserModal] = useState<{ id: string; name: string } | null>(null);
  const [newPasswordVal, setNewPasswordVal] = useState('');

  const [plansDraft, setPlansDraft] = useState<PlanConfig[] | null>(null);
  const [trialDaysDraft, setTrialDaysDraft] = useState<number | null>(null);
  const [payInstrFrDraft, setPayInstrFrDraft] = useState<string | null>(null);
  const [payInstrEnDraft, setPayInstrEnDraft] = useState<string | null>(null);
  const [supportEmailDraft, setSupportEmailDraft] = useState<string | null>(null);
  const [supportPhoneDraft, setSupportPhoneDraft] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const isFr = locale === 'fr';

  const { data, isLoading, error } = useQuery<AdminOverviewResponse>({
    queryKey: ['platform-admin-overview'],
    queryFn: async () => {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || 'Accès refusé');
      }
      return res.json();
    },
    enabled: Boolean(session?.user.isPlatformAdmin),
  });

  const activePlans = plansDraft ?? data?.settings.plans_json ?? [];
  const activeTrialDays = trialDaysDraft ?? data?.settings.default_trial_days ?? 30;
  const activePayFr = payInstrFrDraft ?? data?.settings.payment_instructions_fr ?? '';
  const activePayEn = payInstrEnDraft ?? data?.settings.payment_instructions_en ?? '';
  const activeSupportEmail = supportEmailDraft ?? data?.settings.support_email ?? '';
  const activeSupportPhone = supportPhoneDraft ?? data?.settings.support_phone ?? '';

  async function toggleMonetizationMode(nextEnabled: boolean) {
    setBusyId('toggle-mode');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptionsEnabled: nextEnabled }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || 'Erreur');
        return;
      }
      toast.success(
        nextEnabled
          ? isFr
            ? 'Mode Abonnements Payants activé !'
            : 'Paid Subscriptions Mode enabled!'
          : isFr
            ? 'Mode Lancement / Accès Libre activé'
            : 'Free Launch Mode enabled',
      );
      await qc.invalidateQueries({ queryKey: ['platform-admin-overview'] });
    } finally {
      setBusyId(null);
    }
  }

  async function savePlansAndSettings() {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultTrialDays: activeTrialDays,
          plans: activePlans,
          paymentInstructionsFr: activePayFr,
          paymentInstructionsEn: activePayEn,
          supportEmail: activeSupportEmail,
          supportPhone: activeSupportPhone,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || 'Erreur');
        return;
      }
      setPlansDraft(null);
      toast.success(isFr ? 'Tarifs et paramètres d’abonnement enregistrés' : 'Subscription plans & settings saved');
      await qc.invalidateQueries({ queryKey: ['platform-admin-overview'] });
    } finally {
      setSavingSettings(false);
    }
  }

  async function updateOrg(
    orgId: string,
    payload: {
      subscriptionPlan?: 'free' | 'starter' | 'pro' | 'enterprise';
      subscriptionStatus?: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled';
      isSuspended?: boolean;
      extendDays?: number;
    },
  ) {
    setBusyId(orgId);
    try {
      const res = await fetch(`/api/admin/organizations/${orgId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || 'Erreur');
        return;
      }
      toast.success(isFr ? 'Client mis à jour' : 'Client updated');
      await qc.invalidateQueries({ queryKey: ['platform-admin-overview'] });
    } finally {
      setBusyId(null);
    }
  }

  async function updateUserAccount(
    userId: string,
    payload: { isActive?: boolean; isPlatformAdmin?: boolean; newPassword?: string },
  ) {
    setBusyId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || 'Erreur');
        return;
      }
      toast.success(isFr ? 'Compte utilisateur mis à jour' : 'User account updated');
      setResetUserModal(null);
      setNewPasswordVal('');
      await qc.invalidateQueries({ queryKey: ['platform-admin-overview'] });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReviewRequest(requestId: string, action: 'approve' | 'reject') {
    setBusyId(requestId);
    try {
      const res = await fetch(`/api/admin/requests/${requestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.message || 'Erreur');
        return;
      }
      if (action === 'approve') {
        toast.success(isFr ? 'Abonnement activé !' : 'Subscription activated!');
      } else {
        toast.info(isFr ? 'Demande refusée' : 'Request declined');
      }
      await qc.invalidateQueries({ queryKey: ['platform-admin-overview'] });
    } finally {
      setBusyId(null);
    }
  }

  if (session && !session.user.isPlatformAdmin) {
    return (
      <AppShell>
        <Card className="max-w-lg mx-auto mt-10 p-6 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-[var(--status-danger)] mx-auto" />
          <h1 className="text-lg font-bold">{dict.common.accessDenied}</h1>
          <p className="text-sm text-[var(--text-muted)]">
            {isFr
              ? 'Cet espace est réservé au Super-Admin de la plateforme FermaOne.'
              : 'This console is restricted to FermaOne platform Super-Admins.'}
          </p>
        </Card>
      </AppShell>
    );
  }

  const filteredOrgs = (data?.organizations || []).filter((o) => {
    const q = searchOrg.trim().toLowerCase();
    if (!q) return true;
    return `${o.name} ${o.owner_name || ''} ${o.owner_email || ''} ${o.country} ${o.subscription_plan}`
      .toLowerCase()
      .includes(q);
  });

  const filteredUsers = (data?.users || []).filter((u) => {
    const q = searchUser.trim().toLowerCase();
    if (!q) return true;
    return `${u.full_name} ${u.email} ${u.username || ''} ${u.organization_name || ''} ${u.role_code || ''}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <AppShell>
      <div className="space-y-6 pb-10">
        <PageHeader
          title={isFr ? 'Console Super-Admin FermaOne SaaS' : 'FermaOne SaaS Super-Admin Console'}
          subtitle={
            isFr
              ? 'Pilotez toutes les exploitations inscrites, gérez les comptes utilisateurs et activez ou configurez vos abonnements en 1 clic.'
              : 'Manage all registered farms, control user access, and toggle or customize SaaS subscriptions in 1 click.'
          }
          actions={
            <Badge tone="success">
              <Shield className="w-3.5 h-3.5 mr-1 inline" />
              Super-Admin
            </Badge>
          }
        />

        {isLoading && <p className="text-sm text-[var(--text-muted)]">{dict.common.loading}</p>}
        {error && (
          <Card className="p-4 bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] text-sm">
            {(error as Error).message}
          </Card>
        )}

        {data && (
          <>
            {/* Global Monetization Mode Switch Banner */}
            <Card className="p-5 border-2 border-[var(--brand-primary)]/40 bg-gradient-to-r from-[var(--bg-surface)] to-[var(--status-success-bg)]/45 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
                    {isFr ? 'Mode de monétisation plateforme' : 'Platform Monetization Mode'}
                  </span>
                  <Badge tone={data.settings.subscriptions_enabled ? 'success' : 'sand'}>
                    {data.settings.subscriptions_enabled
                      ? isFr
                        ? 'Abonnements Payants ACTIFS'
                        : 'Paid Subscriptions ACTIVE'
                      : isFr
                        ? 'Mode Lancement Gratuit'
                        : 'Free Launch Mode'}
                  </Badge>
                </div>
                <p className="text-sm text-[var(--text-muted)]">
                  {data.settings.subscriptions_enabled
                    ? isFr
                      ? `Les nouvelles exploitations démarrent avec ${data.settings.default_trial_days} jours d’essai, puis choisissent un forfait payant.`
                      : `New farms start with a ${data.settings.default_trial_days}-day trial before switching to a paid plan.`
                    : isFr
                      ? 'Accès libre actif pour faciliter l’adoption. Cliquez sur le bouton pour passer en mode Abonnements Payants dès que vous êtes prêt.'
                      : 'Free launch access is active. Click the button to switch to Paid Subscriptions Mode whenever ready.'}
                </p>
              </div>
              <Button
                onClick={() => void toggleMonetizationMode(!data.settings.subscriptions_enabled)}
                disabled={busyId === 'toggle-mode'}
                variant={data.settings.subscriptions_enabled ? 'outline' : 'primary'}
                className="w-full lg:w-auto shrink-0"
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {data.settings.subscriptions_enabled
                    ? isFr
                      ? 'Repasser en Accès Libre'
                      : 'Switch to Free Launch'
                    : isFr
                      ? 'Activer les Abonnements Payants'
                      : 'Enable Paid Subscriptions'}
                </span>
              </Button>
            </Card>

            {/* Platform-Wide KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <Card className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>{isFr ? 'Exploitations clients' : 'Client Organizations'}</span>
                  <Building2 className="w-4 h-4 text-[var(--brand-primary)]" />
                </div>
                <p className="text-2xl font-extrabold text-[var(--text-primary)]">{data.kpis.totalOrganizations}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {data.kpis.realOrganizations} {isFr ? 'réelles' : 'real'} • {data.kpis.demoOrganizations} démo •{' '}
                  {data.kpis.suspendedOrganizations} {isFr ? 'suspendues' : 'suspended'}
                </p>
              </Card>

              <Card className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>{isFr ? 'Utilisateurs inscrits' : 'Total Users'}</span>
                  <Users className="w-4 h-4 text-[var(--brand-primary)]" />
                </div>
                <p className="text-2xl font-extrabold text-[var(--text-primary)]">{data.kpis.totalUsers}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {data.kpis.totalFarms} {isFr ? 'sites agricoles actifs' : 'active farm sites'}
                </p>
              </Card>

              <Card className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>{isFr ? 'Animaux suivis (total)' : 'Tracked Animals'}</span>
                  <PawPrint className="w-4 h-4 text-[var(--brand-primary)]" />
                </div>
                <p className="text-2xl font-extrabold text-[var(--text-primary)]">
                  {data.kpis.totalLivingAnimals.toLocaleString('fr-FR')}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {data.kpis.totalLots} {isFr ? 'lots actifs sur la plateforme' : 'active lots platform-wide'}
                </p>
              </Card>

              <Card className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>{isFr ? 'Revenu mensuel (MRR)' : 'Estimated MRR'}</span>
                  <CreditCard className="w-4 h-4 text-[var(--brand-primary)]" />
                </div>
                <p className="text-2xl font-extrabold text-[var(--brand-forest)]">
                  {data.kpis.estimatedMrrXof.toLocaleString('fr-FR')} FCFA
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {data.kpis.paidSubscribersCount} {isFr ? 'abonnements payants actifs' : 'active paid plans'}
                </p>
              </Card>
            </div>

            {/* 4 Admin Navigation Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2.5">
              {(
                [
                  { value: 'orgs', label: `${isFr ? 'Clients & Exploitations' : 'Client Farms'} (${data.organizations.length})` },
                  { value: 'plans', label: isFr ? 'Forfaits & Tarifs' : 'Plans & Pricing' },
                  { value: 'users', label: `${isFr ? 'Tous les utilisateurs' : 'All Users'} (${data.users.length})` },
                  {
                    value: 'requests',
                    label: `${isFr ? 'Demandes d’abonnement' : 'Upgrade Requests'} (${data.kpis.pendingRequestsCount})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTab(t.value)}
                  className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold border min-h-[40px] cursor-pointer transition-colors ${
                    tab === t.value
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* TAB 1: CLIENT ORGANIZATIONS */}
            {tab === 'orgs' && (
              <Card className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="relative max-w-md w-full">
                    <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={searchOrg}
                      onChange={(e) => setSearchOrg(e.target.value)}
                      placeholder={isFr ? 'Rechercher une ferme, un propriétaire, un forfait...' : 'Search farm, owner, plan...'}
                      className="pl-9"
                    />
                  </div>
                </div>

                {/* Mobile Client Organization Cards (< md) */}
                <div className="space-y-3 md:hidden">
                  {filteredOrgs.map((org) => (
                    <div
                      key={org.id}
                      className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-[var(--text-primary)]">{org.name}</span>
                            {org.is_demo && <Badge tone="warning">DÉMO</Badge>}
                          </div>
                          <p className="text-xs text-[var(--text-muted)] break-all mt-0.5">
                            {org.owner_name || '—'} ({org.owner_email || '—'})
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {org.country} / {org.default_currency}
                          </p>
                        </div>
                        <Badge
                          tone={
                            org.is_suspended
                              ? 'danger'
                              : org.subscription_status === 'trialing'
                                ? 'warning'
                                : 'success'
                          }
                          className="shrink-0"
                        >
                          {org.is_suspended
                            ? isFr
                              ? 'Suspendu'
                              : 'Suspended'
                            : org.subscription_status === 'trialing'
                              ? isFr
                                ? 'En essai'
                                : 'Trial'
                              : isFr
                                ? 'Actif'
                                : 'Active'}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]/70 p-2.5 text-xs">
                        <div>
                          <span className="text-[var(--text-muted)]">{isFr ? 'Équipe / Sites' : 'Team / Farms'}</span>
                          <p className="font-bold text-[var(--text-primary)]">
                            {org.users_count} • {org.farms_count}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">{isFr ? 'Animaux / Lots' : 'Animals / Lots'}</span>
                          <p className="font-bold text-[var(--text-primary)]">
                            {org.living_animals} ({org.lots_count})
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          {isFr ? 'Forfait actif' : 'Active plan'}
                        </span>
                        <Select
                          aria-label={`Plan ${org.name}`}
                          value={org.subscription_plan}
                          disabled={busyId === org.id}
                          onChange={(e) =>
                            void updateOrg(org.id, {
                              subscriptionPlan: e.target.value as 'free' | 'starter' | 'pro' | 'enterprise',
                              subscriptionStatus: 'active',
                            })
                          }
                          className="h-9 text-xs"
                        >
                          <option value="free">{isFr ? 'Découverte (Gratuit)' : 'Free / Trial'}</option>
                          <option value="starter">Starter</option>
                          <option value="pro">Pro Multi-Espèces</option>
                          <option value="enterprise">Entreprise</option>
                        </Select>
                        {org.current_period_ends_at && (
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {isFr ? 'Jusqu’au ' : 'Until '}
                            {new Date(org.current_period_ends_at).toLocaleDateString(isFr ? 'fr-FR' : 'en-US')}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          disabled={busyId === org.id}
                          onClick={() =>
                            void updateOrg(org.id, { extendDays: 30, subscriptionStatus: 'active', isSuspended: false })
                          }
                        >
                          <Plus className="w-3.5 h-3.5" />
                          30j
                        </Button>
                        <Button
                          size="sm"
                          className="w-full"
                          variant={org.is_suspended ? 'primary' : 'danger'}
                          disabled={busyId === org.id}
                          onClick={() => void updateOrg(org.id, { isSuspended: !org.is_suspended })}
                        >
                          {org.is_suspended
                            ? isFr
                              ? 'Réactiver'
                              : 'Reactivate'
                            : isFr
                              ? 'Suspendre'
                              : 'Suspend'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                        <th className="py-2.5 pr-3">{isFr ? 'Exploitation & Propriétaire' : 'Farm & Owner'}</th>
                        <th className="py-2.5 px-3">{isFr ? 'Activité' : 'Usage'}</th>
                        <th className="py-2.5 px-3">{isFr ? 'Forfait' : 'Plan'}</th>
                        <th className="py-2.5 px-3">{isFr ? 'Statut' : 'Status'}</th>
                        <th className="py-2.5 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredOrgs.map((org) => (
                        <tr key={org.id} className="hover:bg-[var(--bg-subtle)]/50">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[var(--text-primary)]">{org.name}</span>
                              {org.is_demo && <Badge tone="warning">DÉMO</Badge>}
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {org.owner_name || '—'} ({org.owner_email || '—'}) • {org.country} / {org.default_currency}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-xs text-[var(--text-muted)] whitespace-nowrap">
                            <div>
                              <strong className="text-[var(--text-primary)]">{org.users_count}</strong> {isFr ? 'utilisateurs' : 'users'} •{' '}
                              <strong className="text-[var(--text-primary)]">{org.farms_count}</strong> {isFr ? 'sites' : 'farms'}
                            </div>
                            <div>
                              <strong className="text-[var(--text-primary)]">{org.living_animals}</strong> {isFr ? 'animaux' : 'animals'} ({org.lots_count} lots)
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <Select
                              aria-label={`Plan ${org.name}`}
                              value={org.subscription_plan}
                              disabled={busyId === org.id}
                              onChange={(e) =>
                                void updateOrg(org.id, {
                                  subscriptionPlan: e.target.value as 'free' | 'starter' | 'pro' | 'enterprise',
                                  subscriptionStatus: 'active',
                                })
                              }
                              className="min-w-[140px] h-9 text-xs"
                            >
                              <option value="free">{isFr ? 'Découverte (Gratuit)' : 'Free / Trial'}</option>
                              <option value="starter">Starter</option>
                              <option value="pro">Pro Multi-Espèces</option>
                              <option value="enterprise">Entreprise</option>
                            </Select>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <Badge
                              tone={
                                org.is_suspended
                                  ? 'danger'
                                  : org.subscription_status === 'trialing'
                                    ? 'warning'
                                    : 'success'
                              }
                            >
                              {org.is_suspended
                                ? isFr
                                  ? 'Suspendu'
                                  : 'Suspended'
                                : org.subscription_status === 'trialing'
                                  ? isFr
                                    ? 'En essai'
                                    : 'Trial'
                                  : isFr
                                    ? 'Actif'
                                    : 'Active'}
                            </Badge>
                            {org.current_period_ends_at && (
                              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                {isFr ? 'Jusqu’au ' : 'Until '}
                                {new Date(org.current_period_ends_at).toLocaleDateString(isFr ? 'fr-FR' : 'en-US')}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap space-x-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === org.id}
                              onClick={() => void updateOrg(org.id, { extendDays: 30, subscriptionStatus: 'active', isSuspended: false })}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              30j
                            </Button>
                            <Button
                              size="sm"
                              variant={org.is_suspended ? 'primary' : 'danger'}
                              disabled={busyId === org.id}
                              onClick={() => void updateOrg(org.id, { isSuspended: !org.is_suspended })}
                            >
                              {org.is_suspended
                                ? isFr
                                  ? 'Réactiver'
                                  : 'Reactivate'
                                : isFr
                                  ? 'Suspendre'
                                  : 'Suspend'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* TAB 2: SUBSCRIPTION PLANS & PRICING CONFIGURATION */}
            {tab === 'plans' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {activePlans.map((plan, idx) => (
                    <Card key={plan.code} className="p-4 space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-base text-[var(--text-primary)]">
                            {isFr ? plan.nameFr : plan.nameEn}
                          </span>
                          <Badge tone={plan.code === 'pro' ? 'success' : 'sand'}>
                            {isFr ? plan.badgeFr : plan.badgeEn}
                          </Badge>
                        </div>

                        <Field label={isFr ? 'Prix mensuel (FCFA / XOF)' : 'Monthly Price (XOF)'}>
                          <Input
                            type="number"
                            min={0}
                            value={plan.priceXof}
                            onChange={(e) => {
                              const next = activePlans.map((p, i) =>
                                i === idx ? { ...p, priceXof: Math.max(0, Number(e.target.value) || 0) } : p,
                              );
                              setPlansDraft(next);
                            }}
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-2">
                          <Field label="EUR (€)">
                            <Input
                              type="number"
                              min={0}
                              value={plan.priceEur}
                              onChange={(e) => {
                                const next = activePlans.map((p, i) =>
                                  i === idx ? { ...p, priceEur: Math.max(0, Number(e.target.value) || 0) } : p,
                                );
                                setPlansDraft(next);
                              }}
                            />
                          </Field>
                          <Field label="USD ($)">
                            <Input
                              type="number"
                              min={0}
                              value={plan.priceUsd}
                              onChange={(e) => {
                                const next = activePlans.map((p, i) =>
                                  i === idx ? { ...p, priceUsd: Math.max(0, Number(e.target.value) || 0) } : p,
                                );
                                setPlansDraft(next);
                              }}
                            />
                          </Field>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Field label={isFr ? 'Max Fermes' : 'Max Farms'}>
                            <Input
                              type="number"
                              min={1}
                              value={plan.maxFarms}
                              onChange={(e) => {
                                const next = activePlans.map((p, i) =>
                                  i === idx ? { ...p, maxFarms: Math.max(1, Number(e.target.value) || 1) } : p,
                                );
                                setPlansDraft(next);
                              }}
                            />
                          </Field>
                          <Field label={isFr ? 'Max Comptes' : 'Max Users'}>
                            <Input
                              type="number"
                              min={1}
                              value={plan.maxUsers}
                              onChange={(e) => {
                                const next = activePlans.map((p, i) =>
                                  i === idx ? { ...p, maxUsers: Math.max(1, Number(e.target.value) || 1) } : p,
                                );
                                setPlansDraft(next);
                              }}
                            />
                          </Field>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>

                <Card className="p-5 space-y-4">
                  <h3 className="font-bold text-base">
                    {isFr ? 'Paramètres d’essai & instructions de paiement' : 'Trial & Payment Instructions'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Field label={isFr ? 'Durée d’essai gratuit (jours)' : 'Default Free Trial (days)'}>
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={activeTrialDays}
                        onChange={(e) => setTrialDaysDraft(Math.max(1, Number(e.target.value) || 14))}
                      />
                    </Field>
                    <Field label={isFr ? 'E-mail support / facturation' : 'Billing Support Email'}>
                      <Input
                        value={activeSupportEmail}
                        onChange={(e) => setSupportEmailDraft(e.target.value)}
                      />
                    </Field>
                    <Field label={isFr ? 'Téléphone / WhatsApp / Mobile Money' : 'Support / Mobile Money Phone'}>
                      <Input
                        value={activeSupportPhone}
                        onChange={(e) => setSupportPhoneDraft(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label={isFr ? 'Instructions de paiement (FR)' : 'Payment instructions (FR)'}>
                      <Input value={activePayFr} onChange={(e) => setPayInstrFrDraft(e.target.value)} />
                    </Field>
                    <Field label={isFr ? 'Instructions de paiement (EN)' : 'Payment instructions (EN)'}>
                      <Input value={activePayEn} onChange={(e) => setPayInstrEnDraft(e.target.value)} />
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <Button onClick={() => void savePlansAndSettings()} disabled={savingSettings}>
                      {savingSettings ? dict.common.saving : isFr ? 'Enregistrer les tarifs & paramètres' : 'Save Plans & Settings'}
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* TAB 3: PLATFORM USERS */}
            {tab === 'users' && (
              <Card className="p-4 sm:p-5 space-y-4">
                <div className="relative max-w-md w-full">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    placeholder={isFr ? 'Rechercher par nom, e-mail, pseudo ou ferme...' : 'Search by name, email, username, farm...'}
                    className="pl-9"
                  />
                </div>

                {/* Mobile Users Cards (< md) */}
                <div className="space-y-3 md:hidden">
                  {filteredUsers.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-[var(--text-primary)]">{u.full_name}</span>
                            {u.is_platform_admin && <Badge tone="success">Super-Admin</Badge>}
                          </div>
                          <p className="text-xs text-[var(--text-muted)] break-all mt-0.5">
                            {u.username ? `@${u.username} • ` : ''}
                            {u.email}
                          </p>
                        </div>
                        <Badge tone={u.is_active ? 'success' : 'danger'} className="shrink-0">
                          {u.is_active ? (isFr ? 'Actif' : 'Active') : isFr ? 'Désactivé' : 'Disabled'}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        <strong className="text-[var(--text-primary)]">{u.organization_name || '—'}</strong> •{' '}
                        {isFr ? u.role_name_fr || u.role_code || '—' : u.role_name_en || u.role_code || '—'}
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => {
                            setResetUserModal({ id: u.id, name: u.full_name });
                            setNewPasswordVal('');
                          }}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {isFr ? 'Mot de passe' : 'Password'}
                        </Button>
                        {u.id !== session?.user.id && (
                          <Button
                            size="sm"
                            className="w-full"
                            variant={u.is_active ? 'danger' : 'primary'}
                            disabled={busyId === u.id}
                            onClick={() => void updateUserAccount(u.id, { isActive: !u.is_active })}
                          >
                            {u.is_active ? (isFr ? 'Désactiver' : 'Disable') : isFr ? 'Activer' : 'Enable'}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                        <th className="py-2.5 pr-3">{isFr ? 'Utilisateur' : 'User'}</th>
                        <th className="py-2.5 px-3">{isFr ? 'Exploitation & Rôle' : 'Farm & Role'}</th>
                        <th className="py-2.5 px-3">{dict.common.status}</th>
                        <th className="py-2.5 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-[var(--bg-subtle)]/50">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[var(--text-primary)]">{u.full_name}</span>
                              {u.is_platform_admin && <Badge tone="success">Super-Admin</Badge>}
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {u.username ? `@${u.username} • ` : ''}
                              {u.email}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-xs">
                            <div className="font-medium text-[var(--text-primary)]">{u.organization_name || '—'}</div>
                            <div className="text-[var(--text-muted)]">
                              {isFr ? u.role_name_fr || u.role_code || '—' : u.role_name_en || u.role_code || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <Badge tone={u.is_active ? 'success' : 'danger'}>
                              {u.is_active ? (isFr ? 'Actif' : 'Active') : isFr ? 'Désactivé' : 'Disabled'}
                            </Badge>
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap space-x-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setResetUserModal({ id: u.id, name: u.full_name });
                                setNewPasswordVal('');
                              }}
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              {isFr ? 'Mot de passe' : 'Password'}
                            </Button>
                            {u.id !== session?.user.id && (
                              <Button
                                size="sm"
                                variant={u.is_active ? 'danger' : 'primary'}
                                disabled={busyId === u.id}
                                onClick={() => void updateUserAccount(u.id, { isActive: !u.is_active })}
                              >
                                {u.is_active ? (isFr ? 'Désactiver' : 'Disable') : isFr ? 'Activer' : 'Enable'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* TAB 4: SUBSCRIPTION UPGRADE REQUESTS */}
            {tab === 'requests' && (
              <Card className="p-4 sm:p-5 space-y-4">
                {data.requests.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)] py-6 text-center">
                    {isFr
                      ? 'Aucune demande de changement de forfait en attente pour le moment.'
                      : 'No subscription upgrade requests pending right now.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.requests.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm">{r.organization_name}</span>
                            <Badge tone="sand">{r.requested_plan.toUpperCase()}</Badge>
                            <Badge tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>
                              {r.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-[var(--text-muted)]">
                            {r.requester_name} ({r.requester_email}) • {r.amount_minor.toLocaleString('fr-FR')} {r.currency} ({r.billing_interval}) • {r.payment_method}
                            {r.payment_reference ? ` • Réf: ${r.payment_reference}` : ''}
                          </p>
                          {r.notes && <p className="text-xs text-[var(--text-primary)]">{r.notes}</p>}
                        </div>
                        {r.status === 'pending' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              size="sm"
                              disabled={busyId === r.id}
                              onClick={() => void handleReviewRequest(r.id, 'approve')}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isFr ? 'Approuver & Activer' : 'Approve & Activate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyId === r.id}
                              onClick={() => void handleReviewRequest(r.id, 'reject')}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {isFr ? 'Refuser' : 'Reject'}
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </>
        )}

        {/* Password Reset Modal */}
        <Modal
          open={Boolean(resetUserModal)}
          onOpenChange={(open) => !open && setResetUserModal(null)}
          title={
            isFr
              ? `Réinitialiser le mot de passe — ${resetUserModal?.name || ''}`
              : `Reset Password — ${resetUserModal?.name || ''}`
          }
        >
          <div className="space-y-4">
            <Field label={dict.auth.newPassword} required hint={isFr ? 'Minimum 8 caractères' : 'Minimum 8 characters'}>
              <Input
                type="password"
                minLength={8}
                value={newPasswordVal}
                onChange={(e) => setNewPasswordVal(e.target.value)}
                placeholder="••••••••"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setResetUserModal(null)}>
                {dict.common.cancel}
              </Button>
              <Button
                disabled={!resetUserModal || newPasswordVal.length < 8 || busyId === resetUserModal.id}
                onClick={() =>
                  resetUserModal && void updateUserAccount(resetUserModal.id, { newPassword: newPasswordVal })
                }
              >
                {dict.common.confirm}
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </AppShell>
  );
}
