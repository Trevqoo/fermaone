'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowRight, AlertTriangle, SlidersHorizontal, Check, EyeOff } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { formatNumber } from '@/lib/format/dates';
import { computeDynamicAgeDays, findRecommendedPhaseForAge } from '@/lib/format/age';

interface SpeciesUniverse {
  id: string;
  code: string;
  name_fr: string;
  name_en: string;
  icon_key: string;
  livingCount: number;
  maleCount: number;
  femaleCount: number;
  unknownSexCount: number;
  isolatedCount: number;
  lotsCount: number;
  readyForTransitionLots: number;
  scheduledMovements: number;
  recentLosses30d: number;
  phaseBreakdown?: Array<{
    phaseId: string;
    nameFr: string;
    nameEn: string;
    isRestricted: boolean;
    count: number;
  }>;
}

export default function AnimalsPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const { data, isLoading } = useQuery({
    queryKey: ['lots-overview', farmId],
    queryFn: async () => {
      const url = farmId ? `/api/lots?farmId=${farmId}` : '/api/lots';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to load lots');
      return res.json() as Promise<{ universes: SpeciesUniverse[]; lots: Array<Record<string, unknown>> }>;
    },
    enabled: !!session,
  });

  const { data: catalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => {
      const res = await fetch('/api/species');
      return res.json() as Promise<{ species: Array<{ id: string; code: string; name_fr: string; name_en: string; phases: Array<{ id: string; name_fr: string; name_en: string; min_age_days: number; target_age_days: number | null; is_restricted?: boolean }>; productionTypes: Array<{ id: string; name_fr: string; name_en: string }> }> }>;
    },
    enabled: !!session,
  });

  const [speciesMgrOpen, setSpeciesMgrOpen] = useState(false);
  const [customSpFr, setCustomSpFr] = useState('');
  const [customSpEn, setCustomSpEn] = useState('');
  const [speciesBusyId, setSpeciesBusyId] = useState<string | null>(null);

  const { data: allSpeciesData } = useQuery({
    queryKey: ['species-catalog-all'],
    queryFn: async () => {
      const res = await fetch('/api/species?includeInactive=1');
      return res.json() as Promise<{
        species: Array<{
          id: string;
          code: string;
          name_fr: string;
          name_en: string;
          icon_key: string;
          is_custom: boolean;
          is_active: boolean;
          livingCount: number;
        }>;
      }>;
    },
    enabled: !!session && speciesMgrOpen,
  });

  async function toggleSpecies(sp: { id: string; is_active: boolean; name_fr: string; name_en: string }) {
    setSpeciesBusyId(sp.id);
    try {
      const res = await fetch(`/api/species/${sp.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !sp.is_active }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(String(d.message || 'Erreur'));
        return;
      }
      const spName = locale === 'fr' ? sp.name_fr : sp.name_en;
      toast.success(
        !sp.is_active
          ? locale === 'fr'
            ? `${spName} activé dans votre ferme.`
            : `${spName} enabled in your farm.`
          : locale === 'fr'
            ? `${spName} masqué de votre ferme.`
            : `${spName} hidden from your farm.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['species-catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['species-catalog-all'] });
      await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
    } finally {
      setSpeciesBusyId(null);
    }
  }

  async function createNewSpecies(e: React.FormEvent) {
    e.preventDefault();
    const fr = customSpFr.trim();
    if (!fr) return;
    const en = customSpEn.trim() || fr;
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
    setCustomSpFr('');
    setCustomSpEn('');
    toast.success(locale === 'fr' ? `Catégorie « ${fr} » ajoutée et activée.` : `Species "${en}" added and activated.`);
    await queryClient.invalidateQueries({ queryKey: ['species-catalog'] });
    await queryClient.invalidateQueries({ queryKey: ['species-catalog-all'] });
    await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
  }

  const { data: buildingsData } = useQuery({
    queryKey: ['buildings', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/buildings?farmId=${farmId}` : '/api/buildings');
      return res.json() as Promise<{ buildings: Array<{ id: string; name: string; compatible_species_codes: string[]; max_capacity: number; occupancy: number; is_isolation: boolean }> }>;
    },
    enabled: !!session,
  });

  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === '1' && hasPermission('animals.create')) {
        setAddOpen(true);
        window.history.replaceState({}, '', '/animals');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hasPermission]);
  const [speciesId, setSpeciesId] = useState('');
  const [lotName, setLotName] = useState('');
  const [lotCode, setLotCode] = useState('');
  const [trackingMode, setTrackingMode] = useState<'group' | 'individual'>('group');
  const [livingCount, setLivingCount] = useState(50);
  const [maleCount, setMaleCount] = useState('');
  const [femaleCount, setFemaleCount] = useState('');
  const [ageUnknown, setAgeUnknown] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [approxAgeDays, setApproxAgeDays] = useState('30');
  const [buildingId, setBuildingId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedSpecies = catalogData?.species.find((s) => s.id === speciesId) || catalogData?.species[0];
  const compatibleBuildings = (buildingsData?.buildings || []).filter(
    (b) => !b.is_isolation && (!selectedSpecies || b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(selectedSpecies.code)),
  );
  const dynamicAgeForNew = ageUnknown
    ? null
    : computeDynamicAgeDays({
        birth_date: birthDate || null,
        approximate_age_days: birthDate ? null : Number(approxAgeDays || 0),
        age_unknown: ageUnknown,
      });
  const suggestedPhaseForNew = selectedSpecies
    ? findRecommendedPhaseForAge(selectedSpecies.phases || [], dynamicAgeForNew)
    : null;
  const effectivePhaseId = phaseId || suggestedPhaseForNew?.id || selectedSpecies?.phases?.[0]?.id || '';

  async function submitNewAnimals(e: React.FormEvent) {
    e.preventDefault();
    if (!farmId && !session?.farms[0]?.id) return;
    const targetFarm = farmId || session!.farms[0].id;
    const sp = selectedSpecies;
    if (!sp) return;
    setErr('');
    setSaving(true);
    try {
      const m = maleCount === '' ? null : Number(maleCount);
      const f = femaleCount === '' ? null : Number(femaleCount);
      const res = await fetch('/api/lots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmId: targetFarm,
          speciesId: sp.id,
          lifecyclePhaseId: effectivePhaseId || null,
          buildingId: buildingId || null,
          code: lotCode || undefined,
          name: lotName || `${locale === 'fr' ? sp.name_fr : sp.name_en} Lot`,
          trackingMode,
          livingCount: Number(livingCount),
          maleCount: m,
          femaleCount: f,
          ageUnknown,
          birthDate: !ageUnknown && birthDate ? birthDate : null,
          approximateAgeDays: ageUnknown || birthDate ? null : Number(approxAgeDays || 0),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur lors de la création');
        return;
      }
      setAddOpen(false);
      setLotName('');
      setLotCode('');
      setBirthDate('');
      setPhaseId('');
      await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['buildings'] });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell requiredPermission="animals.read">
      <PageHeader
        title={dict.livestock.title}
        subtitle={dict.livestock.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            {(hasPermission('settings.manage') || hasPermission('animals.create')) && (
              <Button
                variant="outline"
                onClick={() => setSpeciesMgrOpen(true)}
                data-testid="manage-species-btn"
              >
                <SlidersHorizontal className="w-4 h-4" />
                {locale === 'fr' ? 'Ajouter / Gérer mes espèces' : 'Add / Manage species'}
              </Button>
            )}
            {hasPermission('animals.create') && (
              <Button onClick={() => setAddOpen(true)} data-testid="add-animals-btn">
                <Plus className="w-4 h-4" />
                {dict.livestock.addAnimals}
              </Button>
            )}
          </div>
        }
      />

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-6 h-48 animate-pulse bg-[var(--bg-subtle)]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(data?.universes || []).map((u) => (
            <Link key={u.id} href={`/animals/${u.code}`} className="block group">
              <Card className="p-5 h-full transition-shadow hover:shadow-md flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SpeciesIcon species={u.icon_key} withBadge className="w-7 h-7" />
                    <div>
                      <h2 className="text-lg font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)]">
                        {locale === 'fr' ? u.name_fr : u.name_en}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        {u.lotsCount} {locale === 'fr' ? 'lot(s) actif(s)' : 'active lot(s)'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold tabular-nums text-[var(--brand-forest)]">
                      {formatNumber(u.livingCount, locale)}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">{dict.livestock.livingCount}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-[var(--bg-canvas)] rounded-xl p-2.5 text-xs">
                  <div>
                    <p className="font-semibold tabular-nums">{u.maleCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{dict.livestock.males}</p>
                  </div>
                  <div>
                    <p className="font-semibold tabular-nums">{u.femaleCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{dict.livestock.females}</p>
                  </div>
                  <div>
                    <p className="font-semibold tabular-nums">{u.unknownSexCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{dict.livestock.unknownSex}</p>
                  </div>
                </div>

                {/* Live Stage Breakdown Micro-Bar */}
                {Array.isArray(u.phaseBreakdown) && u.phaseBreakdown.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {u.phaseBreakdown.map((ph) => (
                        <span
                          key={ph.phaseId}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${
                            ph.count > 0
                              ? 'border-[var(--brand-primary)]/35 bg-[var(--status-success-bg)]/50 text-[var(--brand-forest)] font-semibold'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                          }`}
                        >
                          <span>{locale === 'fr' ? ph.nameFr : ph.nameEn}:</span>
                          <strong className="tabular-nums">{ph.count}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    {u.isolatedCount > 0 && (
                      <Badge tone="danger">
                        <AlertTriangle className="w-3 h-3" />
                        {u.isolatedCount} {dict.livestock.isolated.toLowerCase()}
                      </Badge>
                    )}
                    {u.readyForTransitionLots > 0 && (
                      <Badge tone="warning">
                        {u.readyForTransitionLots}{' '}
                        {locale === 'fr'
                          ? u.readyForTransitionLots > 1
                            ? 'lots prêts à changer de phase'
                            : 'lot prêt à changer de phase'
                          : dict.livestock.readyForTransition.toLowerCase()}
                      </Badge>
                    )}
                    {u.recentLosses30d > 0 && (
                      <Badge tone="neutral">
                        {u.recentLosses30d} {dict.livestock.recentLosses.toLowerCase()}
                      </Badge>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--brand-primary)] ml-auto">
                    {locale === 'fr' ? 'Ouvrir' : 'Open'} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Card>
            </Link>
          ))}
          {(hasPermission('settings.manage') || hasPermission('animals.create')) && (
            <button
              type="button"
              onClick={() => setSpeciesMgrOpen(true)}
              className="rounded-[14px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] hover:border-[var(--brand-primary)] p-5 min-h-[180px] flex flex-col items-center justify-center text-center gap-2 transition-colors cursor-pointer"
            >
              <span className="h-11 w-11 rounded-2xl bg-[var(--status-success-bg)] text-[var(--brand-primary)] inline-flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </span>
              <p className="font-bold text-sm text-[var(--brand-forest)]">
                {locale === 'fr' ? 'Ajouter une autre espèce' : 'Add another animal species'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-[240px]">
                {locale === 'fr'
                  ? 'Activez Volailles, Bovins, Moutons, Chèvres, Poissons ou créez une espèce personnalisée (Lapins, Pintades…).'
                  : 'Enable Poultry, Cattle, Sheep, Goats, Fish, or create a custom species (Rabbits, Guinea fowl…).'}
              </p>
            </button>
          )}
        </div>
      )}

      <Modal open={addOpen} onOpenChange={setAddOpen} title={dict.livestock.addAnimals}>
        <form onSubmit={submitNewAnimals} className="space-y-4">
          {err && (
            <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>
          )}
          <div className="space-y-1.5" role="group" aria-label={dict.livestock.species}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {dict.livestock.species} <span className="text-[var(--status-danger)]">*</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false);
                  setSpeciesMgrOpen(true);
                }}
                className="text-xs font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
              >
                + {locale === 'fr' ? 'Autre espèce ?' : 'Another species?'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(catalogData?.species || []).map((s) => {
                const active = selectedSpecies?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSpeciesId(s.id);
                      setPhaseId('');
                      setBuildingId('');
                    }}
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-semibold cursor-pointer transition-all ${
                      active
                        ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)]/60 text-[var(--brand-forest)] ring-1 ring-[var(--brand-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    <SpeciesIcon species={s.code} withBadge className="w-5 h-5 shrink-0" />
                    <span className="truncate">{locale === 'fr' ? s.name_fr : s.name_en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.lotName} required>
              <Input
                required
                value={lotName}
                onChange={(e) => setLotName(e.target.value)}
                placeholder="Ex : Porcs C"
              />
            </Field>
            <Field label={dict.livestock.lotCode} hint={dict.common.optional}>
              <Input value={lotCode} onChange={(e) => setLotCode(e.target.value)} placeholder="Auto si vide" />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.livingCount} required>
              <Input
                type="number"
                min={1}
                required
                value={livingCount}
                onChange={(e) => setLivingCount(Number(e.target.value))}
              />
            </Field>
            <Field label={dict.livestock.trackingMode}>
              <Select value={trackingMode} onChange={(e) => setTrackingMode(e.target.value as 'group' | 'individual')}>
                <option value="group">{dict.livestock.groupTracking}</option>
                <option value="individual">{dict.livestock.individualTracking}</option>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={`${dict.livestock.males} (${dict.common.optional})`}>
              <Input
                type="number"
                min={0}
                value={maleCount}
                onChange={(e) => setMaleCount(e.target.value)}
                placeholder="Inconnu"
              />
            </Field>
            <Field label={`${dict.livestock.females} (${dict.common.optional})`}>
              <Input
                type="number"
                min={0}
                value={femaleCount}
                onChange={(e) => setFemaleCount(e.target.value)}
                placeholder="Inconnu"
              />
            </Field>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="ageUnknownChk"
              type="checkbox"
              checked={ageUnknown}
              onChange={(e) => setAgeUnknown(e.target.checked)}
              className="h-4 w-4"
            />
            <label htmlFor="ageUnknownChk" className="text-sm font-medium">
              {dict.livestock.ageUnknown}
            </label>
          </div>

          {!ageUnknown && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={dict.livestock.approxAgeDays}>
                <Input
                  type="number"
                  min={0}
                  disabled={Boolean(birthDate)}
                  value={approxAgeDays}
                  onChange={(e) => {
                    setApproxAgeDays(e.target.value);
                    setPhaseId('');
                  }}
                />
              </Field>
              <Field label={`${dict.livestock.birthDate} (${dict.common.optional})`}>
                <Input
                  type="date"
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    setPhaseId('');
                  }}
                />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.building}>
              <Select value={buildingId} onChange={(e) => setBuildingId(e.target.value)}>
                <option value="">{dict.common.none}</option>
                {compatibleBuildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.occupancy}/{b.max_capacity})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={dict.livestock.phase}>
              <Select value={effectivePhaseId} onChange={(e) => setPhaseId(e.target.value)}>
                {(selectedSpecies?.phases || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {locale === 'fr' ? p.name_fr : p.name_en} ({p.min_age_days}+ j)
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {/* Live Creation Preview Summary */}
          {selectedSpecies && (() => {
            const pickedBld = compatibleBuildings.find((b) => b.id === buildingId);
            const pickedPhase = (selectedSpecies.phases || []).find((p) => p.id === effectivePhaseId);
            const projOcc = pickedBld ? Number(pickedBld.occupancy) + Number(livingCount || 0) : null;
            return (
              <div className="rounded-xl border border-[var(--brand-primary)]/35 bg-[var(--bg-canvas)] p-3 text-xs space-y-1">
                <p className="font-bold text-[var(--brand-forest)]">{dict.guide.liveSummaryTitle}</p>
                <p className="text-[var(--text-primary)]">
                  <strong>{livingCount || 0}</strong> {locale === 'fr' ? selectedSpecies.name_fr : selectedSpecies.name_en}
                  {pickedPhase ? ` • ${dict.livestock.phase} : ${locale === 'fr' ? pickedPhase.name_fr : pickedPhase.name_en}` : ''}
                </p>
                {pickedBld && projOcc !== null && (
                  <p className={projOcc > pickedBld.max_capacity ? 'text-[var(--status-danger-text)] font-semibold' : 'text-[var(--text-muted)]'}>
                    {pickedBld.name} : {pickedBld.occupancy} → <strong>{projOcc} / {pickedBld.max_capacity}</strong>
                  </p>
                )}
              </div>
            );
          })()}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? dict.common.saving : dict.common.confirm}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Active Species & Custom Category Manager Modal */}
      <Modal
        open={speciesMgrOpen}
        onOpenChange={setSpeciesMgrOpen}
        title={locale === 'fr' ? 'Espèces actives dans ma ferme' : 'Active species on my farm'}
        description={
          locale === 'fr'
            ? 'Affichez uniquement les catégories d’animaux que vous élevez. Vous pouvez en activer ou en créer d’autres à tout moment.'
            : 'Show only the animal categories you actually raise. Enable more or create custom ones anytime.'
        }
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {locale === 'fr' ? 'Catalogue de la ferme' : 'Farm species catalog'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(allSpeciesData?.species || []).map((sp) => {
                const label = locale === 'fr' ? sp.name_fr : sp.name_en;
                return (
                  <div
                    key={sp.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                      sp.is_active
                        ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)]/35'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-85'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SpeciesIcon species={sp.icon_key || sp.code} withBadge className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-xs truncate">{label}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {sp.livingCount > 0
                            ? `${sp.livingCount} ${locale === 'fr' ? 'vivants' : 'living'}`
                            : sp.is_active
                              ? locale === 'fr' ? 'Affichée' : 'Visible'
                              : locale === 'fr' ? 'Masquée' : 'Hidden'}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={sp.is_active ? 'outline' : 'primary'}
                      disabled={speciesBusyId === sp.id}
                      onClick={() => void toggleSpecies(sp)}
                      className="shrink-0"
                    >
                      {sp.is_active ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> {locale === 'fr' ? 'Masquer' : 'Hide'}
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" /> {locale === 'fr' ? 'Activer' : 'Enable'}
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          <form onSubmit={createNewSpecies} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {locale === 'fr' ? 'Créer une espèce personnalisée' : 'Create a custom species'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Field label={locale === 'fr' ? 'Nom (français)' : 'Name (French)'} required>
                <Input
                  required
                  value={customSpFr}
                  onChange={(e) => setCustomSpFr(e.target.value)}
                  placeholder="Ex : Lapins, Pintades, Cailles..."
                />
              </Field>
              <Field label={locale === 'fr' ? 'Nom (anglais, optionnel)' : 'Name (English, optional)'}>
                <Input
                  value={customSpEn}
                  onChange={(e) => setCustomSpEn(e.target.value)}
                  placeholder="e.g. Rabbits, Guinea fowl..."
                />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm">
                <Plus className="w-3.5 h-3.5" />
                {locale === 'fr' ? 'Ajouter cette espèce' : 'Add this species'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </AppShell>
  );
}
