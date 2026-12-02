'use client';

import React, { useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Eye, EyeOff, KeyRound, Printer, ShieldCheck, Sliders, Trash2, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { WORLD_CURRENCIES } from '@/lib/geo/countries';

export default function SettingsPage() {
  const { session, dict, locale, refreshSession, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data: teamData } = useQuery({
    queryKey: ['team-members'],
    queryFn: async () => (await fetch('/api/team/members')).json(),
    enabled: !!session && (hasPermission('users.manage') || hasPermission('users.invite')),
  });
  const { data: rolesData } = useQuery({
    queryKey: ['team-roles'],
    queryFn: async () => (await fetch('/api/team/roles')).json(),
    enabled: !!session && (hasPermission('settings.manage') || hasPermission('users.manage') || hasPermission('users.invite')),
  });
  const { data: invSettings } = useQuery({
    queryKey: ['invoice-settings'],
    queryFn: async () => (await fetch('/api/settings/invoice')).json(),
    enabled: !!session && hasPermission('settings.manage'),
  });
  const { data: sessionsData } = useQuery({
    queryKey: ['user-sessions'],
    queryFn: async () => (await fetch('/api/auth/sessions')).json(),
    enabled: !!session,
  });
  const { data: speciesData } = useQuery({
    queryKey: ['species-catalog-all'],
    queryFn: async () => (await fetch('/api/species?includeInactive=1')).json(),
    enabled: !!session && (hasPermission('settings.manage') || hasPermission('users.manage') || hasPermission('users.invite')),
  });
  const [newSpeciesFr, setNewSpeciesFr] = useState('');
  const [newSpeciesEn, setNewSpeciesEn] = useState('');
  const { data: billingData } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: async () => (await fetch('/api/billing/plans')).json(),
    enabled: !!session && hasPermission('settings.manage'),
  });

  const [subPlanChoice, setSubPlanChoice] = useState<'free' | 'starter' | 'pro' | 'enterprise'>('pro');
  const [subInterval, setSubInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [subPayMethod, setSubPayMethod] = useState('mobile_money');
  const [subPayRef, setSubPayRef] = useState('');
  const [subSubmitting, setSubSubmitting] = useState(false);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [orgName, setOrgName] = useState('');
  const [currency, setCurrency] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRoleId, setInvRoleId] = useState('');
  const [invSpeciesId, setInvSpeciesId] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Direct Employee Account Creation (Pseudo + Password, no email needed)
  const [teamCreateMode, setTeamCreateMode] = useState<'direct' | 'invite'>('direct');
  const [dirFullName, setDirFullName] = useState('');
  const [dirUsername, setDirUsername] = useState('');
  const [dirPassword, setDirPassword] = useState('');
  const [showDirPassword, setShowDirPassword] = useState(false);
  const [dirRoleId, setDirRoleId] = useState('');
  const [dirSpeciesIds, setDirSpeciesIds] = useState<string[]>([]);
  const [createdCreds, setCreatedCreds] = useState<{ username: string; password: string; fullName: string } | null>(null);
  const [printCard, setPrintCard] = useState<{ fullName: string; username: string; role: string; speciesLabels: string[]; password?: string } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Interactive Member Role & Species Scope Modal State
  const [editingMember, setEditingMember] = useState<Record<string, unknown> | null>(null);
  const [editRoleId, setEditRoleId] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editSpeciesIds, setEditSpeciesIds] = useState<string[]>([]);

  const [roleNameFr, setRoleNameFr] = useState('');
  const [rolePerms, setRolePerms] = useState<string[]>(['animals.read', 'tasks.complete']);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [farmName, setFarmName] = useState('');
  const [farmCode, setFarmCode] = useState('');
  const [invCompany, setInvCompany] = useState('');
  const [invPrefix, setInvPrefix] = useState('FAC');

  const speciesList = (speciesData?.species || []) as Array<Record<string, unknown>>;
  const speciesById = new Map(speciesList.map((s) => [String(s.id), s]));

  async function saveOrg(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/settings/organization', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: orgName || session?.organization.name,
        defaultCurrency: currency || session?.organization.currency,
      }),
    });
    if (res.ok) {
      setMsg('Paramètres enregistrés.');
      await refreshSession();
    }
  }

  async function saveInvoiceSettings(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/settings/invoice', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: invCompany || invSettings?.settings?.company_name || session?.organization.name,
        invoicePrefix: invPrefix || invSettings?.settings?.invoice_prefix || 'FAC',
      }),
    });
    if (res.ok) {
      setMsg('Paramètres de facturation enregistrés.');
      await queryClient.invalidateQueries({ queryKey: ['invoice-settings'] });
    }
  }

  async function createFarmSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/farms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: farmCode, name: farmName }),
    });
    if (res.ok) {
      setFarmCode('');
      setFarmName('');
      setMsg('Ferme ajoutée.');
      await refreshSession();
    }
  }

  async function inviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setInviteLink('');
    setCopiedLink(false);
    const roleId = invRoleId || rolesData?.roles?.find((r: Record<string, unknown>) => r.code === 'employee')?.id;
    const res = await fetch('/api/team/invitations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: invEmail,
        roleId,
        speciesId: invSpeciesId || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setInvEmail('');
    setInvSpeciesId('');
    setInviteLink(`/invite/${d.inviteToken}`);
  }

  async function createDirectSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setCreatedCreds(null);
    setCopiedCreds(false);
    const defaultEmpRole = (rolesData?.roles || []).find((r: Record<string, unknown>) => r.code === 'employee')?.id;
    const roleId = dirRoleId || String(defaultEmpRole || '');
    const cleanUsername = dirUsername.trim().toLowerCase();
    const res = await fetch('/api/team/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: dirFullName,
        username: cleanUsername,
        password: dirPassword,
        roleId,
        farmId: session?.activeFarmId || session?.farms[0]?.id || null,
        speciesIds: dirSpeciesIds,
        locale,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur lors de la création');
      return;
    }
    setCreatedCreds({
      username: String(d.username || cleanUsername),
      password: dirPassword,
      fullName: String(d.fullName || dirFullName),
    });
    setDirFullName('');
    setDirUsername('');
    setDirPassword('');
    setDirSpeciesIds([]);
    await queryClient.invalidateQueries({ queryKey: ['team-members'] });
  }

  function openMemberAccessModal(member: Record<string, unknown>) {
    setErr('');
    setEditingMember(member);
    setEditRoleId(String(member.role_id || ''));
    setEditStatus(member.status === 'suspended' ? 'suspended' : 'active');
    const scopes = Array.isArray(member.scopes) ? (member.scopes as Array<Record<string, unknown>>) : [];
    const ids = Array.from(new Set(scopes.map((sc) => sc.species_id).filter(Boolean).map(String)));
    setEditSpeciesIds(ids);
  }

  async function saveMemberAccess(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    setErr('');
    const scopes = editSpeciesIds.map((spId) => ({ speciesId: spId }));
    const res = await fetch(`/api/team/members/${editingMember.membership_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roleId: editRoleId || undefined,
        status: editStatus,
        scopes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setEditingMember(null);
    setMsg('Accès membre mis à jour.');
    await queryClient.invalidateQueries({ queryKey: ['team-members'] });
  }

  async function createCustomRoleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/team/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameFr: roleNameFr,
        nameEn: roleNameFr,
        permissions: rolePerms,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setRoleNameFr('');
    await queryClient.invalidateQueries({ queryKey: ['team-roles'] });
  }

  async function startMfa() {
    const res = await fetch('/api/auth/mfa/setup', { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setMfaSecret(d.secret);
    }
  }

  async function confirmMfa(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/auth/mfa/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: mfaCode }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Code invalide'); return; }
    setMfaSecret('');
    setMfaCode('');
    setMsg('MFA activée avec succès.');
    await refreshSession();
  }

  async function revokeSess(id: string) {
    await fetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey: ['user-sessions'] });
  }

  async function submitUpgradeRequest(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setSubSubmitting(true);
    try {
      const res = await fetch('/api/billing/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedPlan: subPlanChoice,
          billingInterval: subInterval,
          paymentMethod: subPayMethod,
          paymentReference: subPayRef,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur');
        return;
      }
      setSubPayRef('');
      setMsg(
        locale === 'fr'
          ? 'Demande de changement de forfait envoyée ! L’administrateur FermaOne validera votre activation.'
          : 'Plan upgrade request submitted! The FermaOne administrator will activate your plan.',
      );
      toast.success(
        locale === 'fr' ? 'Demande d’abonnement envoyée' : 'Subscription request submitted',
      );
    } finally {
      setSubSubmitting(false);
    }
  }

  const canManageSettings = hasPermission('settings.manage');
  const canManageTeam = hasPermission('users.manage') || hasPermission('users.invite');
  const visibleTabs = [
    ...(canManageSettings
      ? [
          { id: 'general', label: dict.settings.tabs.general },
          { id: 'farms', label: dict.settings.tabs.farms },
          { id: 'species', label: dict.settings.tabs.species },
          { id: 'invoice', label: dict.settings.tabs.invoice },
        ]
      : []),
    ...(canManageTeam ? [{ id: 'team', label: dict.settings.tabs.team }] : []),
    ...(canManageSettings
      ? [
          { id: 'roles', label: dict.settings.tabs.roles },
          { id: 'subscription', label: locale === 'fr' ? 'Abonnement' : 'Subscription' },
        ]
      : []),
    { id: 'security', label: dict.settings.tabs.security },
  ];
  const [selectedTab, setSelectedTab] = useState<string | null>(null);
  const [showRevokedSessions, setShowRevokedSessions] = useState(false);
  const activeTab =
    selectedTab && visibleTabs.some((t) => t.id === selectedTab)
      ? selectedTab
      : visibleTabs[0]?.id || 'security';

  return (
    <AppShell>
      <PageHeader
        title={
          canManageSettings
            ? dict.settings.title
            : locale === 'fr'
              ? 'Mon compte & Sécurité'
              : 'My Account & Security'
        }
      />

      {msg && <div className="mb-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm">{msg}</div>}
      {err && <div className="mb-4 rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}

      <Tabs.Root value={activeTab} onValueChange={setSelectedTab} className="space-y-4">
        <Tabs.List className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
          {visibleTabs.map((t) => (
            <Tabs.Trigger
              key={t.id}
              value={t.id}
              className="rounded-lg px-3 py-2 text-xs sm:text-sm font-medium data-[state=active]:bg-[var(--brand-primary)] data-[state=active]:text-white bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer min-h-[40px]"
            >
              {t.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="general">
          <Card className="p-5 max-w-lg">
            <form onSubmit={saveOrg} className="space-y-4">
              <Field label={dict.auth.organizationName}>
                <Input value={orgName || session?.organization.name || ''} onChange={(e) => setOrgName(e.target.value)} />
              </Field>
              <Field label={dict.onboarding.currency}>
                <Select value={currency || session?.organization.currency || 'XOF'} onChange={(e) => setCurrency(e.target.value)}>
                  {WORLD_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {locale === 'fr' ? c.labelFr : c.labelEn}
                    </option>
                  ))}
                </Select>
              </Field>
              {hasPermission('settings.manage') && <Button type="submit">{dict.common.save}</Button>}
            </form>
          </Card>
        </Tabs.Content>

        <Tabs.Content value="farms" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(session?.farms || []).map((f) => (
              <Card key={f.id} className="p-4">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-sand)]">{f.code}</span>
                <h3 className="font-bold text-base mt-1">{f.name}</h3>
                <p className="text-xs text-[var(--text-muted)]">{f.currency} • {f.timezone}</p>
              </Card>
            ))}
          </div>
          {hasPermission('settings.manage') && (
            <Card className="p-5 max-w-lg">
              <form onSubmit={createFarmSubmit} className="space-y-3">
                <h3 className="font-bold text-sm">Ajouter un site / ferme</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Code" required><Input required value={farmCode} onChange={(e) => setFarmCode(e.target.value)} placeholder="FRM-02" /></Field>
                  <Field label="Nom" required><Input required value={farmName} onChange={(e) => setFarmName(e.target.value)} placeholder="Ferme Sud" /></Field>
                </div>
                <Button type="submit">{dict.common.create}</Button>
              </form>
            </Card>
          )}
        </Tabs.Content>

        <Tabs.Content value="species" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {speciesList.map((sp) => {
              const isActive = sp.is_active !== false;
              const livingCount = Number(sp.livingCount || 0);
              return (
                <Card key={String(sp.id)} className={`p-4 space-y-2.5 ${isActive ? '' : 'opacity-75'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SpeciesIcon species={String(sp.icon_key || sp.code)} withBadge className="w-6 h-6 shrink-0" />
                      <div className="min-w-0">
                        <h3 className="font-bold text-base truncate">{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</h3>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {livingCount > 0
                            ? `${livingCount} ${locale === 'fr' ? 'animaux vivants' : 'living animals'}`
                            : isActive
                              ? locale === 'fr' ? 'Active dans la ferme' : 'Active on farm'
                              : locale === 'fr' ? 'Masquée (activable en 1 clic)' : 'Hidden (1-click enable)'}
                        </p>
                      </div>
                    </div>
                    {hasPermission('settings.manage') && (
                      <Button
                        type="button"
                        size="sm"
                        variant={isActive ? 'outline' : 'primary'}
                        onClick={async () => {
                          setErr('');
                          const res = await fetch(`/api/species/${String(sp.id)}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ isActive: !isActive }),
                          });
                          const d = await res.json().catch(() => ({}));
                          if (!res.ok) {
                            setErr(String(d.message || 'Erreur'));
                            toast.error(String(d.message || 'Erreur'));
                            return;
                          }
                          toast.success(
                            !isActive
                              ? locale === 'fr' ? 'Espèce activée.' : 'Species enabled.'
                              : locale === 'fr' ? 'Espèce masquée.' : 'Species hidden.',
                          );
                          await queryClient.invalidateQueries({ queryKey: ['species-catalog-all'] });
                          await queryClient.invalidateQueries({ queryKey: ['species-catalog'] });
                          await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
                        }}
                      >
                        {isActive ? (locale === 'fr' ? 'Masquer' : 'Hide') : locale === 'fr' ? 'Activer' : 'Enable'}
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {((sp.phases || []) as Array<Record<string, unknown>>).map((ph) => (
                      <Badge key={String(ph.id)} tone="sand">
                        {locale === 'fr' ? String(ph.name_fr) : String(ph.name_en)}
                      </Badge>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
          {hasPermission('settings.manage') && (
            <Card className="p-5 max-w-xl">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fr = newSpeciesFr.trim();
                  if (!fr) return;
                  const en = newSpeciesEn.trim() || fr;
                  const code = fr
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '')
                    .slice(0, 24);
                  const res = await fetch('/api/species', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: code || `sp_${Date.now()}`, nameFr: fr, nameEn: en, iconKey: 'custom' }),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    toast.error(String(d.message || 'Erreur'));
                    return;
                  }
                  setNewSpeciesFr('');
                  setNewSpeciesEn('');
                  toast.success(locale === 'fr' ? `Espèce « ${fr} » créée et activée.` : `Species "${en}" created.`);
                  await queryClient.invalidateQueries({ queryKey: ['species-catalog-all'] });
                  await queryClient.invalidateQueries({ queryKey: ['species-catalog'] });
                  await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
                }}
                className="space-y-3"
              >
                <h3 className="font-bold text-sm">
                  {locale === 'fr' ? 'Ajouter une espèce personnalisée' : 'Add a custom species'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label={locale === 'fr' ? 'Nom (français)' : 'Name (French)'} required>
                    <Input required value={newSpeciesFr} onChange={(e) => setNewSpeciesFr(e.target.value)} placeholder="Ex : Lapins, Pintades..." />
                  </Field>
                  <Field label={locale === 'fr' ? 'Nom (anglais, optionnel)' : 'Name (English, optional)'}>
                    <Input value={newSpeciesEn} onChange={(e) => setNewSpeciesEn(e.target.value)} placeholder="e.g. Rabbits, Guinea fowl..." />
                  </Field>
                </div>
                <Button type="submit">{dict.common.create}</Button>
              </form>
            </Card>
          )}
        </Tabs.Content>

        <Tabs.Content value="invoice">
          <Card className="p-5 max-w-lg">
            <form onSubmit={saveInvoiceSettings} className="space-y-4">
              <Field label="Raison sociale facture">
                <Input
                  value={invCompany || invSettings?.settings?.company_name || session?.organization.name || ''}
                  onChange={(e) => setInvCompany(e.target.value)}
                />
              </Field>
              <Field label="Préfixe factures">
                <Input
                  value={invPrefix || invSettings?.settings?.invoice_prefix || 'FAC'}
                  onChange={(e) => setInvPrefix(e.target.value)}
                />
              </Field>
              {hasPermission('settings.manage') && <Button type="submit">{dict.common.save}</Button>}
            </form>
          </Card>
        </Tabs.Content>

        {/* Interactive Team Sharing, Direct Username+Password Accounts & Species Assignment */}
        <Tabs.Content value="team" className="space-y-4">
          {(hasPermission('users.manage') || hasPermission('users.invite')) && (
            <Card className="p-5 max-w-3xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[var(--brand-primary)]" />
                  {teamCreateMode === 'direct' ? dict.settings.createDirectAccount : dict.settings.inviteMember}
                </h3>
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 gap-1">
                  <button
                    type="button"
                    onClick={() => { setTeamCreateMode('direct'); setErr(''); }}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      teamCreateMode === 'direct'
                        ? 'bg-[var(--brand-primary)] text-white'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <KeyRound className="w-3 h-3 inline mr-1" />
                    {dict.auth.username}
                  </button>
                  {hasPermission('users.invite') && (
                    <button
                      type="button"
                      onClick={() => { setTeamCreateMode('invite'); setErr(''); }}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        teamCreateMode === 'invite'
                          ? 'bg-[var(--brand-primary)] text-white'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {dict.settings.inviteByEmail}
                    </button>
                  )}
                </div>
              </div>

              {teamCreateMode === 'direct' ? (
                <form onSubmit={createDirectSubmit} className="space-y-3" data-testid="direct-member-form">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label={dict.auth.fullName} required>
                      <Input
                        required
                        minLength={2}
                        value={dirFullName}
                        onChange={(e) => setDirFullName(e.target.value)}
                        placeholder="Ex : Kouadio Jean"
                      />
                    </Field>
                    <Field label={dict.auth.username} hint={dict.auth.usernameHint} required>
                      <Input
                        required
                        minLength={3}
                        maxLength={32}
                        value={dirUsername}
                        onChange={(e) => setDirUsername(e.target.value)}
                        placeholder={dict.settings.usernamePlaceholder}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label={dict.settings.initialPassword} required>
                      <div className="relative">
                        <Input
                          type={showDirPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={dirPassword}
                          onChange={(e) => setDirPassword(e.target.value)}
                          placeholder="Min. 6 caractères"
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowDirPassword((s) => !s)}
                          aria-label="Afficher ou masquer"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
                        >
                          {showDirPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </Field>
                    <Field label="Rôle">
                      <Select value={dirRoleId} onChange={(e) => setDirRoleId(e.target.value)}>
                        <option value="">Employé</option>
                        {(rolesData?.roles || [])
                          .filter((r: Record<string, unknown>) => !r.is_owner_only || session?.role.code === 'owner')
                          .map((r: Record<string, unknown>) => (
                            <option key={String(r.id)} value={String(r.id)}>
                              {locale === 'fr' ? String(r.name_fr) : String(r.name_en)}
                            </option>
                          ))}
                      </Select>
                    </Field>
                  </div>

                  <Field label={dict.livestock.species} hint={dict.settings.assignedSpeciesHint}>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {speciesList.map((sp) => {
                        const spId = String(sp.id);
                        const checked = dirSpeciesIds.includes(spId);
                        return (
                          <label
                            key={spId}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                              checked
                                ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)] text-[var(--brand-forest)] font-semibold'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setDirSpeciesIds((prev) =>
                                  e.target.checked ? [...prev, spId] : prev.filter((x) => x !== spId),
                                )
                              }
                            />
                            <SpeciesIcon species={String(sp.code)} className="w-3.5 h-3.5" />
                            <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>

                  {/* Live "What this employee sees" Preview */}
                  <div className="rounded-xl border border-[var(--brand-primary)]/30 bg-[var(--bg-surface)] p-3 space-y-1.5 text-xs">
                    <p className="font-bold text-[var(--brand-forest)]">{dict.guide.employeePreviewTitle}</p>
                    <p className="text-[var(--text-primary)]">{dict.guide.employeePreviewTabs}</p>
                    <p className="text-[var(--brand-primary)] font-medium">
                      {dirSpeciesIds.length === 0
                        ? dict.guide.employeePreviewAllSpecies
                        : `${dict.guide.employeePreviewScopedSpecies} ${speciesList
                            .filter((sp) => dirSpeciesIds.includes(String(sp.id)))
                            .map((sp) => (locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)))
                            .join(', ')}`}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">{dict.guide.employeePreviewHidden}</p>
                  </div>

                  <Button type="submit">{dict.common.create}</Button>

                  {createdCreds && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--brand-primary)] bg-[var(--status-success-bg)] p-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-bold text-[var(--status-success-text)]">
                          {dict.settings.credentialsCreated} ({createdCreds.fullName})
                        </p>
                        <p className="font-mono text-[var(--text-primary)]">
                          Pseudo : <strong>{createdCreds.username}</strong> • Mot de passe :{' '}
                          <strong>{createdCreds.password}</strong>
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void navigator.clipboard?.writeText(
                              `FermaOne — ${createdCreds.fullName}\nPseudo : ${createdCreds.username}\nMot de passe : ${createdCreds.password}`,
                            );
                            setCopiedCreds(true);
                            toast.success(dict.settings.copyCredentials);
                          }}
                        >
                          {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {dict.settings.copyCredentials}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPrintCard({
                              fullName: createdCreds.fullName,
                              username: createdCreds.username,
                              role: 'Employé',
                              speciesLabels: [],
                              password: createdCreds.password,
                            })
                          }
                        >
                          <Printer className="w-3.5 h-3.5" /> {dict.ux.printEmployeeCard}
                        </Button>
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <>
                  <form onSubmit={inviteSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Input type="email" required value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="collaborateur@ferme.com" />
                    <Select value={invRoleId} onChange={(e) => setInvRoleId(e.target.value)}>
                      <option value="">Employé</option>
                      {(rolesData?.roles || []).map((r: Record<string, unknown>) => (
                        <option key={String(r.id)} value={String(r.id)}>
                          {locale === 'fr' ? String(r.name_fr) : String(r.name_en)}
                        </option>
                      ))}
                    </Select>
                    <Select value={invSpeciesId} onChange={(e) => setInvSpeciesId(e.target.value)}>
                      <option value="">{dict.settings.allSpeciesAccess}</option>
                      {speciesList.map((sp) => (
                        <option key={String(sp.id)} value={String(sp.id)}>
                          {locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}
                        </option>
                      ))}
                    </Select>
                    <Button type="submit">{dict.common.confirm}</Button>
                  </form>
                  {inviteLink && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 rounded-xl text-xs">
                      <span className="font-mono truncate">Lien d’invitation : {inviteLink}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${inviteLink}` : inviteLink;
                          void navigator.clipboard?.writeText(fullUrl);
                          setCopiedLink(true);
                        }}
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {dict.settings.copyInviteLink}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </Card>
          )}
          <div className="space-y-2.5">
            {(teamData?.members || []).map((m: Record<string, unknown>) => {
              const memberScopes = Array.isArray(m.scopes) ? (m.scopes as Array<Record<string, unknown>>) : [];
              const assignedSpecies = memberScopes
                .map((sc) => (sc.species_id ? speciesById.get(String(sc.species_id)) : null))
                .filter(Boolean) as Array<Record<string, unknown>>;
              const rawEmail = String(m.email || '');
              const hasRealEmail = !rawEmail.endsWith('@pseudo.fermaone.local');
              return (
                <Card key={String(m.membership_id)} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold">{String(m.full_name)}</p>
                      {Boolean(m.username) && (
                        <Badge tone="neutral">@{String(m.username)}</Badge>
                      )}
                      <Badge tone={m.status === 'active' ? 'success' : 'danger'}>
                        {m.status === 'active' ? dict.settings.memberActive : dict.settings.memberSuspended}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {hasRealEmail ? `${rawEmail} • ` : ''}
                      {locale === 'fr' ? String(m.role_name_fr) : String(m.role_name_en)}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {assignedSpecies.length === 0 ? (
                        <Badge tone="neutral">{dict.settings.allSpeciesAccess}</Badge>
                      ) : (
                        assignedSpecies.map((sp) => (
                          <Badge key={String(sp.id)} tone="sand">
                            <SpeciesIcon species={String(sp.code)} className="w-3 h-3" />
                            {locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {Boolean(m.username) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPrintCard({
                            fullName: String(m.full_name),
                            username: String(m.username),
                            role: locale === 'fr' ? String(m.role_name_fr) : String(m.role_name_en),
                            speciesLabels: assignedSpecies.map((sp) => (locale === 'fr' ? String(sp.name_fr) : String(sp.name_en))),
                          })
                        }
                      >
                        <Printer className="w-3.5 h-3.5" /> {dict.ux.printEmployeeCard}
                      </Button>
                    )}
                    {hasPermission('users.manage') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openMemberAccessModal(m)}
                      >
                        <Sliders className="w-3.5 h-3.5" /> {dict.settings.manageAccess}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </Tabs.Content>

        <Tabs.Content value="roles" className="space-y-4">
          {hasPermission('roles.manage') && (
            <Card className="p-5 space-y-3">
              <h3 className="font-bold text-sm">{dict.settings.createRole}</h3>
              <form onSubmit={createCustomRoleSubmit} className="space-y-3">
                <Field label="Nom du rôle" required>
                  <Input required value={roleNameFr} onChange={(e) => setRoleNameFr(e.target.value)} placeholder="Ex : Chef d'équipe volaille" />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto border border-[var(--border-subtle)] rounded-xl p-3">
                  {(rolesData?.permissionDefinitions || []).map((p: { key: string; labelFr: string; labelEn: string }) => (
                    <label key={p.key} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={rolePerms.includes(p.key)}
                        onChange={(e) =>
                          setRolePerms((prev) => (e.target.checked ? [...prev, p.key] : prev.filter((x) => x !== p.key)))
                        }
                      />
                      <span>{locale === 'fr' ? p.labelFr : p.labelEn}</span>
                    </label>
                  ))}
                </div>
                <Button type="submit">{dict.common.create}</Button>
              </form>
            </Card>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(rolesData?.roles || []).map((r: Record<string, unknown>) => (
              <Card key={String(r.id)} className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm">{locale === 'fr' ? String(r.name_fr) : String(r.name_en)}</h4>
                  <Badge tone="neutral">{((r.permissions as string[]) || []).length} perms</Badge>
                </div>
                <p className="text-xs text-[var(--text-muted)]">{locale === 'fr' ? String(r.description_fr) : String(r.description_en)}</p>
              </Card>
            ))}
          </div>
        </Tabs.Content>

        <Tabs.Content value="subscription" className="space-y-5">
          <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">
                  {locale === 'fr' ? 'Votre forfait actuel :' : 'Your current plan:'}{' '}
                  <span className="text-[var(--brand-primary)] uppercase">
                    {session?.organization.subscriptionPlan || 'pro'}
                  </span>
                </h3>
                <Badge tone="success">
                  {session?.organization.subscriptionStatus === 'trialing'
                    ? locale === 'fr'
                      ? 'Essai en cours'
                      : 'Active Trial'
                    : locale === 'fr'
                      ? 'Actif'
                      : 'Active'}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'fr'
                  ? `Limites incluses : jusqu’à ${session?.organization.maxFarms ?? 10} ferme(s) et ${session?.organization.maxUsers ?? 50} comptes utilisateurs.`
                  : `Included limits: up to ${session?.organization.maxFarms ?? 10} farm(s) and ${session?.organization.maxUsers ?? 50} user accounts.`}
              </p>
              {billingData?.subscriptionsEnabled === false && (
                <p className="text-xs font-medium text-[var(--brand-forest)]">
                  {locale === 'fr'
                    ? 'Accès Lancement actif : profitez pleinement de FermaOne.'
                    : 'Launch access active: enjoy full FermaOne access.'}
                </p>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {((billingData?.plans || []) as Array<Record<string, unknown>>).map((p) => {
              const code = String(p.code) as 'free' | 'starter' | 'pro' | 'enterprise';
              const isCurrent = (session?.organization.subscriptionPlan || 'pro') === code;
              const curr = session?.organization.currency || 'XOF';
              const price =
                curr === 'EUR'
                  ? `${p.priceEur} €`
                  : curr === 'USD'
                    ? `$${p.priceUsd}`
                    : `${Number(p.priceXof || 0).toLocaleString('fr-FR')} FCFA`;
              return (
                <Card
                  key={code}
                  className={`p-4 space-y-3 flex flex-col justify-between ${
                    isCurrent ? 'border-2 border-[var(--brand-primary)]' : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-sm">{String(locale === 'fr' ? p.nameFr : p.nameEn)}</h4>
                      <Badge tone={isCurrent ? 'success' : 'sand'}>
                        {isCurrent ? (locale === 'fr' ? 'Actuel' : 'Current') : String(locale === 'fr' ? p.badgeFr : p.badgeEn)}
                      </Badge>
                    </div>
                    <p className="text-xl font-extrabold text-[var(--brand-forest)]">
                      {price}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        /{locale === 'fr' ? 'mois' : 'mo'}
                      </span>
                    </p>
                    <ul className="space-y-1 text-xs text-[var(--text-muted)]">
                      {((locale === 'fr' ? p.featuresFr : p.featuresEn) as string[] || []).map((f) => (
                        <li key={f}>✓ {f}</li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    size="sm"
                    variant={isCurrent ? 'outline' : 'primary'}
                    onClick={() => setSubPlanChoice(code)}
                  >
                    {locale === 'fr' ? 'Choisir ce forfait' : 'Select plan'}
                  </Button>
                </Card>
              );
            })}
          </div>

          {session?.role.isOwner && (
            <Card className="p-5 max-w-xl space-y-4">
              <h3 className="font-bold text-base">
                {locale === 'fr' ? 'Demander un changement ou renouvellement d’abonnement' : 'Request Subscription Change or Renewal'}
              </h3>
              {billingData && (
                <p className="text-xs text-[var(--text-muted)]">
                  {locale === 'fr' ? billingData.paymentInstructionsFr : billingData.paymentInstructionsEn}
                </p>
              )}
              <form onSubmit={submitUpgradeRequest} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label={locale === 'fr' ? 'Forfait souhaité' : 'Desired Plan'}>
                    <Select
                      value={subPlanChoice}
                      onChange={(e) => setSubPlanChoice(e.target.value as 'free' | 'starter' | 'pro' | 'enterprise')}
                    >
                      <option value="starter">Starter</option>
                      <option value="pro">Pro Multi-Espèces</option>
                      <option value="enterprise">Entreprise</option>
                    </Select>
                  </Field>
                  <Field label={locale === 'fr' ? 'Périodicité' : 'Billing Cycle'}>
                    <Select
                      value={subInterval}
                      onChange={(e) => setSubInterval(e.target.value as 'monthly' | 'yearly')}
                    >
                      <option value="monthly">{locale === 'fr' ? 'Mensuel' : 'Monthly'}</option>
                      <option value="yearly">{locale === 'fr' ? 'Annuel (2 mois offerts)' : 'Yearly (2 months free)'}</option>
                    </Select>
                  </Field>
                  <Field label={locale === 'fr' ? 'Moyen de paiement' : 'Payment Method'}>
                    <Select value={subPayMethod} onChange={(e) => setSubPayMethod(e.target.value)}>
                      <option value="mobile_money">Mobile Money (Wave / Orange / MTN)</option>
                      <option value="bank_transfer">{locale === 'fr' ? 'Virement bancaire' : 'Bank Transfer'}</option>
                      <option value="card">{locale === 'fr' ? 'Carte bancaire' : 'Credit / Debit Card'}</option>
                    </Select>
                  </Field>
                  <Field label={locale === 'fr' ? 'Référence de paiement (optionnel)' : 'Payment Reference (optional)'}>
                    <Input
                      value={subPayRef}
                      onChange={(e) => setSubPayRef(e.target.value)}
                      placeholder="Ex : WAVE-2026-8812"
                    />
                  </Field>
                </div>
                <Button type="submit" disabled={subSubmitting}>
                  {subSubmitting
                    ? dict.common.saving
                    : locale === 'fr'
                      ? 'Envoyer ma demande d’abonnement'
                      : 'Submit subscription request'}
                </Button>
              </form>
            </Card>
          )}
        </Tabs.Content>

        <Tabs.Content value="security" className="space-y-4">
          <Card className="p-5 max-w-xl space-y-3">
            <h3 className="font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--brand-primary)]" /> {dict.settings.enableMfa}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              MFA : <strong>{session?.user.mfaEnabled ? 'Activée' : 'Désactivée'}</strong>
            </p>
            {!mfaSecret ? (
              <Button variant="outline" onClick={() => void startMfa()}>
                {dict.settings.enableMfa}
              </Button>
            ) : (
              <form onSubmit={confirmMfa} className="space-y-3">
                <p className="text-xs font-mono bg-[var(--bg-canvas)] p-2 rounded">Clé TOTP : {mfaSecret}</p>
                <Field label={dict.auth.totpCode} required>
                  <Input required maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
                </Field>
                <Button type="submit">{dict.common.confirm}</Button>
              </form>
            )}
          </Card>

          <Card className="p-5 max-w-xl space-y-3">
            {(() => {
              const allSessions = (sessionsData?.sessions || []) as Array<Record<string, unknown>>;
              const activeSessions = allSessions.filter((s) => !s.revoked_at);
              const revokedSessions = allSessions.filter((s) => Boolean(s.revoked_at));
              const displayedSessions = showRevokedSessions ? [...activeSessions, ...revokedSessions] : activeSessions;
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-base">{dict.settings.activeSessions}</h3>
                    <Badge tone="success">
                      {activeSessions.length} {locale === 'fr' ? (activeSessions.length > 1 ? 'actives' : 'active') : 'active'}
                    </Badge>
                  </div>
                  {displayedSessions.map((s) => {
                    const isCurrent = s.id === sessionsData?.currentSessionId;
                    return (
                      <div key={String(s.id)} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold">{String(s.device_label)}</p>
                            {isCurrent && (
                              <Badge tone="success">{locale === 'fr' ? 'Cet appareil' : 'This device'}</Badge>
                            )}
                          </div>
                          <p className="text-[var(--text-muted)]">
                            {String(s.ip_address || 'local')} •{' '}
                            {s.revoked_at
                              ? locale === 'fr' ? 'Révoquée' : 'Revoked'
                              : locale === 'fr' ? 'Active' : 'Active'}
                          </p>
                        </div>
                        {!s.revoked_at && !isCurrent && (
                          <Button size="sm" variant="danger" onClick={() => void revokeSess(String(s.id))}>
                            <Trash2 className="w-3.5 h-3.5" /> {dict.settings.revokeSession}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                  {revokedSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowRevokedSessions((v) => !v)}
                      className="text-xs font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer pt-1"
                    >
                      {showRevokedSessions
                        ? locale === 'fr'
                          ? 'Masquer les sessions révoquées'
                          : 'Hide revoked sessions'
                        : locale === 'fr'
                          ? `Afficher ${revokedSessions.length} session(s) révoquée(s)`
                          : `Show ${revokedSessions.length} revoked session(s)`}
                    </button>
                  )}
                </>
              );
            })()}
          </Card>
        </Tabs.Content>
      </Tabs.Root>

      {/* Interactive Member Access & Species Scope Modal */}
      <Modal
        open={!!editingMember}
        onOpenChange={(o) => !o && setEditingMember(null)}
        title={dict.settings.manageAccess}
      >
        {editingMember && (
          <form onSubmit={saveMemberAccess} className="space-y-4">
            <div className="text-sm">
              <p className="font-bold">{String(editingMember.full_name)}</p>
              <p className="text-xs text-[var(--text-muted)]">{String(editingMember.email)}</p>
            </div>
            <Field label="Rôle">
              <Select value={editRoleId} onChange={(e) => setEditRoleId(e.target.value)}>
                {(rolesData?.roles || []).map((r: Record<string, unknown>) => (
                  <option key={String(r.id)} value={String(r.id)}>
                    {locale === 'fr' ? String(r.name_fr) : String(r.name_en)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={dict.common.status}>
              <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')}>
                <option value="active">{dict.settings.memberActive}</option>
                <option value="suspended">{dict.settings.memberSuspended}</option>
              </Select>
            </Field>
            <Field label={dict.livestock.species} hint={dict.settings.allSpeciesAccess}>
              <div className="flex flex-wrap gap-2 pt-1">
                {speciesList.map((sp) => {
                  const spId = String(sp.id);
                  const checked = editSpeciesIds.includes(spId);
                  return (
                    <label
                      key={spId}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setEditSpeciesIds((prev) =>
                            e.target.checked ? [...prev, spId] : prev.filter((x) => x !== spId),
                          )
                        }
                      />
                      <SpeciesIcon species={String(sp.code)} className="w-3.5 h-3.5" />
                      <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingMember(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.save}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Employee Access Card Modal */}
      <Modal
        open={!!printCard}
        onOpenChange={(o) => !o && setPrintCard(null)}
        title={dict.ux.printEmployeeCard}
      >
        {printCard && (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-[var(--brand-forest)] bg-white text-[#174B3A] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#DFD8C8] pb-2.5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#52635B]">
                    {session?.organization.name || 'FermaOne'}
                  </p>
                  <h3 className="text-lg font-bold mt-0.5">{printCard.fullName}</h3>
                </div>
                <span className="rounded-full bg-[#E7F4ED] text-[#174B3A] px-2.5 py-1 text-xs font-bold">
                  {printCard.role}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-[#F8F7F2] p-3">
                  <p className="text-[10px] font-bold uppercase text-[#52635B]">{dict.auth.username}</p>
                  <p className="font-mono text-base font-bold mt-0.5">{printCard.username}</p>
                </div>
                <div className="rounded-xl bg-[#F8F7F2] p-3">
                  <p className="text-[10px] font-bold uppercase text-[#52635B]">
                    {printCard.password ? dict.settings.initialPassword : dict.livestock.species}
                  </p>
                  <p className="font-mono text-sm font-bold mt-0.5">
                    {printCard.password
                      ? printCard.password
                      : printCard.speciesLabels.length > 0
                        ? printCard.speciesLabels.join(', ')
                        : dict.settings.allSpeciesAccess}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-[#52635B]">
                Connexion : <span className="font-mono font-semibold">{typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login'}</span>
              </p>
            </div>
            <div className="no-print flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPrintCard(null)}>{dict.common.close}</Button>
              <Button onClick={() => window.print()}>
                <Printer className="w-4 h-4" /> Imprimer / Print
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
