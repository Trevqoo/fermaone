'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle,
  CheckCircle2,
  Plus,
  ShieldAlert,
  Skull,
  Syringe,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  SkeletonCards,
} from '@/components/ui/primitives';
import { PhotoThumb } from '@/components/ui/PhotoLightbox';
import { useToast } from '@/components/ui/Toaster';
import { formatDateTime, toLocalDateTimeInput } from '@/lib/format/dates';

export default function HealthPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const { data, isLoading } = useQuery({
    queryKey: ['health-overview', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/health/overview?farmId=${farmId}` : '/api/health/overview');
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    enabled: !!session,
  });

  const { data: lotsData } = useQuery({
    queryKey: ['lots-overview', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/lots?farmId=${farmId}` : '/api/lots');
      return res.json();
    },
    enabled: !!session,
  });

  const { data: catalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  const { data: buildingsData } = useQuery({
    queryKey: ['buildings', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/buildings?farmId=${farmId}` : '/api/buildings');
      return res.ok ? res.json() : { buildings: [] };
    },
    enabled: !!session,
  });

  const { data: invData } = useQuery({
    queryKey: ['health-inventory-products'],
    queryFn: async () => {
      const res = await fetch('/api/inventory/products');
      return res.ok ? res.json() : { products: [], locations: [] };
    },
    enabled: !!session && hasPermission('stock.read'),
  });

  const [speciesFilter, setSpeciesFilter] = useState('');
  const [actionFilter, setActionFilter] = useState<'' | 'vaccination' | 'treatment' | 'deworming' | 'checkup'>('');

  const [modal, setModal] = useState<'case' | 'schedule' | 'administer' | 'recover' | 'isolateCase' | 'lossCase' | 'vaxStep' | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<Record<string, unknown> | null>(null);
  const [selectedCase, setSelectedCase] = useState<Record<string, unknown> | null>(null);
  const [selectedIsolation, setSelectedIsolation] = useState<Record<string, unknown> | null>(null);

  // Case / schedule state
  const [lotId, setLotId] = useState('');
  const [schedLotId, setSchedLotId] = useState('');
  const [schedProtocolId, setSchedProtocolId] = useState('');
  const [schedActionType, setSchedActionType] = useState<'vaccination' | 'treatment' | 'deworming' | 'checkup'>('vaccination');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => toLocalDateTimeInput(new Date(Date.now() + 86400_000)));
  const [schedRequiresVet, setSchedRequiresVet] = useState(true);
  const [title, setTitle] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [affectedCount, setAffectedCount] = useState(1);

  // Administer + booster + stock deduction state
  const [treatedCount, setTreatedCount] = useState(10);
  const [withdrawalDays, setWithdrawalDays] = useState(0);
  const [scheduleBooster, setScheduleBooster] = useState(true);
  const [deductStock, setDeductStock] = useState(false);
  const [stockProdId, setStockProdId] = useState('');
  const [stockLocId, setStockLocId] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [notes, setNotes] = useState('');

  // Case 1-click isolate / loss state
  const [caseQty, setCaseQty] = useState(1);
  const [isoBldId, setIsoBldId] = useState('');

  // Vaccination Plan Step modal state
  const [stepSpeciesId, setStepSpeciesId] = useState('');
  const [stepNameFr, setStepNameFr] = useState('');
  const [stepActionType, setStepActionType] = useState<'vaccination' | 'treatment' | 'deworming' | 'checkup'>('vaccination');
  const [stepAgeDay, setStepAgeDay] = useState('14');
  const [stepWithdrawal, setStepWithdrawal] = useState('0');
  const [stepRequiresVet, setStepRequiresVet] = useState(true);
  const [stepNotes, setStepNotes] = useState('');

  const [err, setErr] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const n = params.get('new');
      if (n === 'case' && hasPermission('health.record')) {
        setErr('');
        setModal('case');
        window.history.replaceState({}, '', '/health');
      } else if (n === 'schedule' && hasPermission('health.plan')) {
        setErr('');
        setSchedProtocolId('');
        setModal('schedule');
        window.history.replaceState({}, '', '/health');
      }
    }, 0);
    const onQuick = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: string }>).detail;
      if (detail?.target === 'health-case' && hasPermission('health.record')) {
        setErr('');
        setModal('case');
      }
    };
    window.addEventListener('ferma:quick-open', onQuick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('ferma:quick-open', onQuick);
    };
  }, [hasPermission]);

  const lots = (lotsData?.lots || []) as Array<Record<string, unknown>>;
  const protocols = (data?.protocols || []) as Array<Record<string, unknown>>;
  const speciesList = (catalogData?.species || []) as Array<Record<string, unknown>>;
  const allBuildings = (buildingsData?.buildings || []) as Array<Record<string, unknown>>;
  const stockProducts = ((invData?.products || []) as Array<Record<string, unknown>>).filter((p) =>
    ['vaccine', 'veterinary'].includes(String(p.category)),
  );
  const stockLocations = (invData?.locations || []) as Array<Record<string, unknown>>;

  const selectedSchedLot = lots.find((l) => String(l.id) === (schedLotId || String(lots[0]?.id || '')));
  const compatibleProtocols = protocols.filter(
    (p) => !selectedSchedLot || String(p.species_id) === String(selectedSchedLot.species_id),
  );

  const schedules = ((data?.schedules || []) as Array<Record<string, unknown>>).filter((sc) => {
    if (speciesFilter && String(sc.species_code) !== speciesFilter) return false;
    if (actionFilter && String(sc.action_type) !== actionFilter) return false;
    return true;
  });

  const isolations = ((data?.isolations || []) as Array<Record<string, unknown>>).filter((iso) => {
    if (speciesFilter && String(iso.species_code) !== speciesFilter) return false;
    return true;
  });

  const cases = ((data?.cases || []) as Array<Record<string, unknown>>).filter((c) => {
    if (speciesFilter && String(c.species_code) !== speciesFilter) return false;
    return true;
  });

  const planSteps = ((data?.vaccinationPlanSteps || []) as Array<Record<string, unknown>>).filter((st) => {
    if (speciesFilter && String(st.species_code) !== speciesFilter) return false;
    return true;
  });

  const activeAdminSpeciesCode = String(
    selectedSchedule?.species_code || selectedCase?.species_code || '',
  );
  const compatibleVetProducts = stockProducts.filter((p) => {
    const targets = Array.isArray(p.target_species_codes) ? (p.target_species_codes as string[]) : [];
    return targets.length === 0 || !activeAdminSpeciesCode || targets.includes(activeAdminSpeciesCode);
  });

  const caseIsolationBuildings = selectedCase
    ? allBuildings.filter((b) => {
        if (!b.is_isolation) return false;
        const compat = Array.isArray(b.compatible_species_codes) ? (b.compatible_species_codes as string[]) : [];
        return compat.length === 0 || compat.includes(String(selectedCase.species_code));
      })
    : [];

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['health-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['health-inventory-products'] });
  }

  async function approveSchedule(id: string) {
    const res = await fetch(`/api/health/schedules/${id}/approve`, { method: 'POST' });
    if (res.ok) {
      toast.success(dict.health.approveSchedule);
      await refresh();
    }
  }

  async function submitCase(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const targetLot = lotId || lots[0]?.id;
    const res = await fetch('/api/health/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lotId: targetLot, title, symptoms, affectedCount: Number(affectedCount) }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setTitle('');
    setSymptoms('');
    toast.success(locale === 'fr' ? 'Cas sanitaire enregistré.' : 'Health case reported.');
    await refresh();
  }

  async function submitSchedule(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const targetLot = schedLotId || String(lots[0]?.id || '');
    if (!targetLot) return;
    const res = await fetch('/api/health/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lotId: targetLot,
        protocolId: schedProtocolId || null,
        title: schedTitle,
        actionType: schedActionType,
        scheduledFor: new Date(schedDate).toISOString(),
        requiresVetApproval: schedRequiresVet,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setSchedTitle('');
    setSchedProtocolId('');
    toast.success(locale === 'fr' ? 'Soin planifié avec rappels automatiques J-3 / J-1 / J0.' : 'Scheduled with automatic D-3 / D-1 / D0 reminders.');
    await refresh();
  }

  async function submitAdminister(e: React.FormEvent) {
    e.preventDefault();
    const targetLotId = String(selectedSchedule?.lot_id || selectedCase?.lot_id || '');
    if (!targetLotId) return;
    setErr('');
    const schedPath = selectedSchedule ? String(selectedSchedule.id) : 'direct';
    const res = await fetch(`/api/health/schedules/${schedPath}/administer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lotId: targetLotId,
        healthCaseId: selectedCase ? String(selectedCase.id) : null,
        treatedCount: Number(treatedCount),
        withdrawalDays: Number(withdrawalDays),
        outcomeNote: notes,
        scheduleBooster: Boolean(selectedSchedule && Number(selectedSchedule.interval_days || 0) > 0 && scheduleBooster),
        deductStock,
        productId: deductStock ? stockProdId || String(compatibleVetProducts[0]?.id || '') || null : null,
        stockLocationId: deductStock ? stockLocId || String(stockLocations[0]?.id || '') || null : null,
        stockQty: deductStock ? Math.max(0.01, Number(stockQty || 1)) : null,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setSelectedSchedule(null);
    setSelectedCase(null);
    toast.success(
      d.boosterScheduleId
        ? locale === 'fr'
          ? 'Soin administré et rappel automatique planifié.'
          : 'Treatment administered and booster scheduled.'
        : locale === 'fr'
          ? 'Soin administré.'
          : 'Treatment administered.',
    );
    await refresh();
  }

  async function submitRecover(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIsolation) return;
    setErr('');
    const res = await fetch(`/api/isolation/${selectedIsolation.id}/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recoveryNotes: notes || 'Guérison validée après contrôle' }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    toast.success(locale === 'fr' ? 'Animaux réintégrés.' : 'Animals recovered.');
    await refresh();
  }

  async function submitIsolateCase(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCase) return;
    setErr('');
    const targetBld = isoBldId || String(caseIsolationBuildings[0]?.id || '');
    if (!targetBld) {
      setErr(locale === 'fr' ? 'Aucune zone d’isolement compatible trouvée.' : 'No compatible isolation zone found.');
      return;
    }
    const res = await fetch(`/api/lots/${selectedCase.lot_id}/isolate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quantity: Number(caseQty),
        isolationBuildingId: targetBld,
        reason: String(selectedCase.title),
        symptoms: String(selectedCase.symptoms || ''),
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setSelectedCase(null);
    toast.success(locale === 'fr' ? 'Animaux isolés en quarantaine.' : 'Animals isolated.');
    await refresh();
  }

  async function submitLossCase(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCase) return;
    setErr('');
    const res = await fetch(`/api/lots/${selectedCase.lot_id}/mortality`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quantity: Number(caseQty),
        cause: `${String(selectedCase.title)} — ${notes || String(selectedCase.symptoms || '')}`.slice(0, 200),
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setSelectedCase(null);
    toast.info(locale === 'fr' ? 'Perte enregistrée et rations ajustées.' : 'Loss recorded and rations recalculated.');
    await refresh();
  }

  async function resolveCaseRecovered(c: Record<string, unknown>) {
    const res = await fetch(`/api/health/cases/${c.id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome: 'recovered', resolutionNote: 'Guérison constatée' }),
    });
    if (res.ok) {
      toast.success(dict.brain.caseResolvedMsg);
      await refresh();
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(String(d.message || 'Erreur'));
    }
  }

  async function submitVaxPlanStep(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const spId = stepSpeciesId || String(speciesList[0]?.id || '');
    if (!spId) return;
    const res = await fetch('/api/health/vaccination-plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        speciesId: spId,
        nameFr: stepNameFr,
        actionType: stepActionType,
        ageDay: Number(stepAgeDay),
        withdrawalDays: Number(stepWithdrawal || 0),
        requiresVetApproval: stepRequiresVet,
        notes: stepNotes,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setStepNameFr('');
    setStepNotes('');
    toast.success(
      locale === 'fr'
        ? `Jalon J+${stepAgeDay} ajouté (${d.syncedSchedulesCount || 0} lot(s) synchronisés).`
        : `Milestone D+${stepAgeDay} added (${d.syncedSchedulesCount || 0} lot(s) synced).`,
    );
    await refresh();
  }

  async function deleteVaxStep(id: string) {
    const res = await fetch(`/api/health/vaccination-plans/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.info(locale === 'fr' ? 'Jalon supprimé.' : 'Milestone deleted.');
      await refresh();
    }
  }

  return (
    <AppShell requiredPermission="health.read">
      <PageHeader
        title={dict.health.title}
        subtitle={dict.health.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('health.plan') && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setErr('');
                    setStepSpeciesId(String(speciesList[0]?.id || ''));
                    setStepAgeDay('14');
                    setModal('vaxStep');
                  }}
                >
                  <CalendarClock className="w-4 h-4" /> {dict.brain.addVaccinationStep}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setErr('');
                    setSchedProtocolId('');
                    setModal('schedule');
                  }}
                >
                  <CalendarPlus className="w-4 h-4" /> {dict.health.newSchedule}
                </Button>
              </>
            )}
            {hasPermission('health.record') && (
              <Button onClick={() => { setErr(''); setModal('case'); }}>
                <Plus className="w-4 h-4" /> {dict.health.newCase}
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-4 rounded-xl border border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] p-3.5 text-xs leading-relaxed">
        {dict.health.disclaimer}
      </div>

      {/* Species & Action Type separation bar */}
      <div className="space-y-2.5 mb-5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSpeciesFilter('')}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border cursor-pointer ${
              speciesFilter === ''
                ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {dict.common.all} ({dict.livestock.species})
          </button>
          {speciesList.map((sp) => (
            <button
              key={String(sp.id)}
              type="button"
              onClick={() => setSpeciesFilter(String(sp.code))}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                speciesFilter === String(sp.code)
                  ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <SpeciesIcon species={String(sp.code)} className="w-3.5 h-3.5" />
              <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: '', label: dict.tasks.allCategories },
              { id: 'vaccination', label: dict.health.actionTypes.vaccination },
              { id: 'treatment', label: dict.health.actionTypes.treatment },
              { id: 'deworming', label: dict.health.actionTypes.deworming },
              { id: 'checkup', label: dict.health.actionTypes.checkup },
            ] as const
          ).map((act) => (
            <button
              key={act.id || 'all-act'}
              type="button"
              onClick={() => setActionFilter(act.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                actionFilter === act.id
                  ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {act.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <SkeletonCards count={4} cols="grid-cols-1 lg:grid-cols-2" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Planned Schedules */}
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Syringe className="w-4 h-4 text-[var(--brand-primary)]" />
              {locale === 'fr' ? 'Soins & vaccinations planifiés' : 'Planned treatments & checks'}
            </h2>
            {schedules.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
            ) : (
              schedules.map((sc) => (
                <div key={String(sc.id)} className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <SpeciesIcon species={String(sc.species_code || 'custom')} withBadge className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-sm leading-snug">{String(sc.title)}</p>
                          <Badge tone="sand">
                            {dict.health.actionTypes[String(sc.action_type) as keyof typeof dict.health.actionTypes] ||
                              String(sc.action_type)}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {locale === 'fr' ? String(sc.species_name_fr || '') : String(sc.species_name_en || '')} •{' '}
                          {String(sc.lot_code)} — {String(sc.lot_name)} • {formatDateTime(String(sc.scheduled_for), locale)}
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={sc.status === 'completed' ? 'success' : sc.status === 'partially_completed' ? 'warning' : 'neutral'}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {dict.health.statuses[String(sc.status) as keyof typeof dict.health.statuses] || String(sc.status)}
                    </Badge>
                  </div>
                  <p className="text-xs">
                    {dict.health.treatedCount}: <strong className="tabular-nums">{String(sc.treated_count)} / {String(sc.planned_count)}</strong>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {sc.status === 'planned' && hasPermission('health.approve') && (
                      <Button size="sm" variant="secondary" onClick={() => void approveSchedule(String(sc.id))}>
                        <CheckCircle className="w-3.5 h-3.5" /> {dict.health.approveSchedule}
                      </Button>
                    )}
                    {sc.status !== 'completed' && sc.status !== 'cancelled' && hasPermission('health.record') && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedSchedule(sc);
                          setSelectedCase(null);
                          setTreatedCount(Math.max(1, Number(sc.planned_count) - Number(sc.treated_count)));
                          setWithdrawalDays(Number(sc.withdrawal_days || 0));
                          setScheduleBooster(Number(sc.interval_days || 0) > 0);
                          setDeductStock(false);
                          setNotes('');
                          setErr('');
                          setModal('administer');
                        }}
                      >
                        {dict.health.administerTreatment}
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>

          {/* Active Isolations */}
          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-base flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--status-danger)]" />
              {dict.health.isolationsActive}
            </h2>
            {isolations.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
            ) : (
              isolations.map((iso) => (
                <div key={String(iso.id)} className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-2">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <SpeciesIcon species={String(iso.species_code || 'custom')} withBadge className="w-5 h-5 shrink-0" />
                      <div>
                        <p className="font-semibold text-sm">
                          {String(iso.isolation_lot_code)} ({String(iso.current_isolated_count)} / {String(iso.quantity)})
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {locale === 'fr' ? String(iso.species_name_fr || '') : String(iso.species_name_en || '')} •{' '}
                          Origine : {String(iso.origin_lot_code)} • {String(iso.isolation_building_name)}
                        </p>
                        <p className="text-xs mt-1">{String(iso.reason)}</p>
                      </div>
                    </div>
                    <Badge tone={iso.status === 'active' ? 'danger' : 'success'} className="shrink-0">
                      {iso.status === 'active' ? dict.livestock.isolated : locale === 'fr' ? 'Réintégré' : 'Recovered'}
                    </Badge>
                  </div>
                  {iso.status === 'active' && hasPermission('health.record') && (
                    <Button size="sm" variant="outline" onClick={() => { setSelectedIsolation(iso); setNotes(''); setErr(''); setModal('recover'); }}>
                      {dict.livestock.recoverAnimals}
                    </Button>
                  )}
                </div>
              ))
            )}
          </Card>

          {/* Health Cases with 1-Click Workflow & Lightbox Photo */}
          <Card className="p-5 space-y-3 lg:col-span-2">
            <h2 className="font-bold text-base">{locale === 'fr' ? 'Cas sanitaires & observations' : 'Health cases & observations'}</h2>
            {cases.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cases.map((c) => {
                  const isOpen = !['recovered', 'closed_loss'].includes(String(c.status));
                  return (
                    <div key={String(c.id)} className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap justify-between items-start gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {Boolean(c.photo_file_id) ? (
                            <PhotoThumb
                              fileId={String(c.photo_file_id)}
                              label={dict.worker.viewPhoto}
                              caption={`${String(c.lot_code)} — ${String(c.title)}`}
                              meta={`${c.reported_by_name ? `${String(c.reported_by_name)} • ` : ''}${formatDateTime(String(c.opened_at), locale)}`}
                              size="md"
                            />
                          ) : (
                            <SpeciesIcon species={String(c.species_code || 'custom')} withBadge className="w-5 h-5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-sm leading-snug">{String(c.title)}</p>
                            <p className="text-xs text-[var(--text-muted)]">
                              {locale === 'fr' ? String(c.species_name_fr || '') : String(c.species_name_en || '')} •{' '}
                              {String(c.lot_code)} • {String(c.affected_count)} {locale === 'fr' ? (Number(c.affected_count) > 1 ? 'animaux' : 'animal') : Number(c.affected_count) > 1 ? 'animals' : 'animal'}
                            </p>
                          </div>
                        </div>
                        <Badge tone={c.status === 'recovered' ? 'success' : c.status === 'closed_loss' ? 'danger' : 'warning'} className="shrink-0">
                          {c.status === 'recovered'
                            ? locale === 'fr' ? 'Rétabli' : 'Recovered'
                            : c.status === 'in_treatment'
                              ? locale === 'fr' ? 'En traitement' : 'In treatment'
                              : dict.livestock.observation}
                        </Badge>
                      </div>
                      <p className="text-xs">{String(c.symptoms)}</p>

                      {isOpen && hasPermission('health.record') && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--border-subtle)]/60">
                          {!c.lot_is_isolated && Number(c.lot_living_count || 0) > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-[32px] px-2.5 text-xs"
                              onClick={() => {
                                setSelectedCase(c);
                                setCaseQty(Math.min(Number(c.affected_count || 1), Number(c.lot_living_count || 1)));
                                setIsoBldId('');
                                setErr('');
                                setModal('isolateCase');
                              }}
                            >
                              <ShieldAlert className="w-3.5 h-3.5 text-[var(--status-danger)]" /> {dict.brain.caseIsolateBtn}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-[32px] px-2.5 text-xs"
                            onClick={() => {
                              setSelectedCase(c);
                              setSelectedSchedule(null);
                              setTreatedCount(Math.min(Number(c.affected_count || 1), Math.max(1, Number(c.lot_living_count || 1))));
                              setWithdrawalDays(7);
                              setScheduleBooster(false);
                              setDeductStock(false);
                              setNotes('');
                              setErr('');
                              setModal('administer');
                            }}
                          >
                            <Syringe className="w-3.5 h-3.5 text-[var(--brand-primary)]" /> {dict.brain.caseTreatBtn}
                          </Button>
                          {hasPermission('animals.death.record') && Number(c.lot_living_count || 0) > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-[32px] px-2.5 text-xs"
                              onClick={() => {
                                setSelectedCase(c);
                                setCaseQty(1);
                                setNotes('');
                                setErr('');
                                setModal('lossCase');
                              }}
                            >
                              <Skull className="w-3.5 h-3.5 text-[var(--status-danger)]" /> {dict.brain.caseLossBtn}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            className="min-h-[32px] px-2.5 text-xs ml-auto"
                            onClick={() => void resolveCaseRecovered(c)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--brand-forest)]" /> {dict.brain.caseResolveBtn}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Age-Milestone Vaccination Plan Section */}
          <Card className="p-5 space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[var(--brand-primary)]" />
                  {dict.brain.vaccinationPlanTitle}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">{dict.brain.vaccinationPlanSubtitle}</p>
              </div>
              {hasPermission('health.plan') && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setErr('');
                    setStepSpeciesId(String(speciesList[0]?.id || ''));
                    setStepAgeDay('14');
                    setModal('vaxStep');
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> {dict.brain.addVaccinationStep}
                </Button>
              )}
            </div>
            {planSteps.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {planSteps.map((st) => (
                  <div key={String(st.id)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="success">J+{String(st.age_day)}</Badge>
                        <SpeciesIcon species={String(st.species_code)} className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-semibold text-[var(--text-muted)]">
                          {locale === 'fr' ? String(st.species_name_fr) : String(st.species_name_en)}
                        </span>
                      </div>
                      <p className="font-bold text-xs leading-snug">
                        {locale === 'fr' ? String(st.name_fr) : String(st.name_en)}
                      </p>
                      {Number(st.withdrawal_days || 0) > 0 && (
                        <p className="text-[11px] text-[var(--status-warning-text)]">
                          {dict.health.withdrawalDays}: {String(st.withdrawal_days)} j
                        </p>
                      )}
                    </div>
                    {hasPermission('health.plan') && (
                      <button
                        type="button"
                        onClick={() => void deleteVaxStep(String(st.id))}
                        aria-label={dict.common.delete}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Plan a Vaccine / Treatment Schedule Modal */}
      <Modal open={modal === 'schedule'} onOpenChange={(o) => !o && setModal(null)} title={dict.health.newSchedule}>
        <form onSubmit={submitSchedule} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.livestock.lotName} required>
            <Select
              value={schedLotId || String(lots[0]?.id || '')}
              onChange={(e) => {
                setSchedLotId(e.target.value);
                setSchedProtocolId('');
              }}
            >
              {lots.map((l) => (
                <option key={String(l.id)} value={String(l.id)}>
                  {String(l.code)} — {String(l.name)} ({locale === 'fr' ? String(l.species_name_fr) : String(l.species_name_en)} • {String(l.living_count)})
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Type d’intervention">
              <Select
                value={schedActionType}
                onChange={(e) => setSchedActionType(e.target.value as 'vaccination' | 'treatment' | 'deworming' | 'checkup')}
              >
                <option value="vaccination">{dict.health.actionTypes.vaccination}</option>
                <option value="treatment">{dict.health.actionTypes.treatment}</option>
                <option value="deworming">{dict.health.actionTypes.deworming}</option>
                <option value="checkup">{dict.health.actionTypes.checkup}</option>
              </Select>
            </Field>
            <Field label={dict.common.date} required>
              <Input type="datetime-local" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} required />
            </Field>
          </div>
          <Field
            label={locale === 'fr' ? 'Protocole de l’espèce (optionnel)' : 'Species protocol (optional)'}
            hint={
              selectedSchedLot
                ? `${dict.programs.compatibleLotsOnly} : ${locale === 'fr' ? String(selectedSchedLot.species_name_fr) : String(selectedSchedLot.species_name_en)}`
                : undefined
            }
          >
            <Select value={schedProtocolId} onChange={(e) => setSchedProtocolId(e.target.value)}>
              <option value="">{dict.common.none}</option>
              {compatibleProtocols.map((pr) => (
                <option key={String(pr.id)} value={String(pr.id)}>
                  {locale === 'fr' ? String(pr.name_fr) : String(pr.name_en)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Titre du soin / vaccin" required>
            <Input required value={schedTitle} onChange={(e) => setSchedTitle(e.target.value)} placeholder="Ex : Rappel vaccin Peste Porcine" />
          </Field>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={schedRequiresVet} onChange={(e) => setSchedRequiresVet(e.target.checked)} />
            {dict.health.approveSchedule}
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'case'} onOpenChange={(o) => !o && setModal(null)} title={dict.health.newCase}>
        <form onSubmit={submitCase} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.livestock.lotName} required>
            <Select value={lotId || String(lots[0]?.id || '')} onChange={(e) => setLotId(e.target.value)}>
              {lots.map((l) => (
                <option key={String(l.id)} value={String(l.id)}>
                  {String(l.code)} — {String(l.name)} ({locale === 'fr' ? String(l.species_name_fr) : String(l.species_name_en)} • {String(l.living_count)})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Titre" required>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={dict.health.symptoms} required>
            <Input required value={symptoms} onChange={(e) => setSymptoms(e.target.value)} />
          </Field>
          <Field label={dict.livestock.livingCount} required>
            <Input type="number" min={1} value={affectedCount} onChange={(e) => setAffectedCount(Number(e.target.value))} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      {/* Administer Treatment Modal with Auto-Booster & Optional Stock Deduction */}
      <Modal open={modal === 'administer'} onOpenChange={(o) => !o && setModal(null)} title={dict.health.administerTreatment}>
        <form onSubmit={submitAdminister} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <p className="text-xs text-[var(--text-muted)]">{dict.health.partialWarning}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.health.treatedCount} required>
              <Input type="number" min={1} value={treatedCount} onChange={(e) => setTreatedCount(Number(e.target.value))} />
            </Field>
            <Field
              label={dict.health.withdrawalDays}
              tooltip={{ label: dict.ux.tooltips.withdrawalTitle, text: dict.ux.tooltips.withdrawalText }}
            >
              <Input type="number" min={0} value={withdrawalDays} onChange={(e) => setWithdrawalDays(Number(e.target.value))} />
            </Field>
          </div>

          {selectedSchedule && Number(selectedSchedule.interval_days || 0) > 0 && (
            <label className="flex items-center gap-2 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--status-success-bg)]/45 p-3 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={scheduleBooster}
                onChange={(e) => setScheduleBooster(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
              <span>
                {dict.brain.scheduleBoosterLabel} {String(selectedSchedule.interval_days)} {dict.livestock.days}
              </span>
            </label>
          )}

          {compatibleVetProducts.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                <span>{dict.brain.deductStockLabel}</span>
              </label>
              {deductStock && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select value={stockProdId || String(compatibleVetProducts[0]?.id || '')} onChange={(e) => setStockProdId(e.target.value)}>
                    {compatibleVetProducts.map((pr) => (
                      <option key={String(pr.id)} value={String(pr.id)}>
                        {String(pr.name)} ({String(pr.availableQty)} {String(pr.unit)})
                      </option>
                    ))}
                  </Select>
                  <Select value={stockLocId || String(stockLocations[0]?.id || '')} onChange={(e) => setStockLocId(e.target.value)}>
                    {stockLocations.map((loc) => (
                      <option key={String(loc.id)} value={String(loc.id)}>{String(loc.name)}</option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    placeholder={dict.brain.stockQtyLabel}
                  />
                </div>
              )}
            </div>
          )}

          <Field label={dict.common.notes}>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'recover'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.recoverAnimals}>
        <form onSubmit={submitRecover} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.common.notes} required>
            <Input required value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contrôle vétérinaire favorable" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      {/* 1-Click Isolate from Case Modal */}
      <Modal open={modal === 'isolateCase'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.isolateAnimals}>
        {selectedCase && (
          <form onSubmit={submitIsolateCase} className="space-y-4">
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">{String(selectedCase.lot_code)} — {String(selectedCase.title)}</p>
            <Field label={dict.farmMap.isolationZone} required>
              <Select value={isoBldId || String(caseIsolationBuildings[0]?.id || '')} onChange={(e) => setIsoBldId(e.target.value)} required>
                {caseIsolationBuildings.map((b) => (
                  <option key={String(b.id)} value={String(b.id)}>
                    {String(b.name)} ({String(b.occupancy)}/{String(b.max_capacity)})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={dict.livestock.livingCount} required>
              <Input type="number" min={1} max={Number(selectedCase.lot_living_count || 1)} value={caseQty} onChange={(e) => setCaseQty(Number(e.target.value))} required />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.confirm}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* 1-Click Loss from Case Modal */}
      <Modal open={modal === 'lossCase'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.recordDeath}>
        {selectedCase && (
          <form onSubmit={submitLossCase} className="space-y-4">
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">{String(selectedCase.lot_code)} — {String(selectedCase.title)}</p>
            <Field label={dict.livestock.livingCount} required>
              <Input type="number" min={1} max={Number(selectedCase.lot_living_count || 1)} value={caseQty} onChange={(e) => setCaseQty(Number(e.target.value))} required />
            </Field>
            <Field label={dict.common.notes}>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit" variant="danger">{dict.common.confirm}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Age-Milestone Vaccination Plan Step Modal */}
      <Modal open={modal === 'vaxStep'} onOpenChange={(o) => !o && setModal(null)} title={dict.brain.addVaccinationStep}>
        <form onSubmit={submitVaxPlanStep} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.species} required>
              <Select value={stepSpeciesId || String(speciesList[0]?.id || '')} onChange={(e) => setStepSpeciesId(e.target.value)}>
                {speciesList.map((sp) => (
                  <option key={String(sp.id)} value={String(sp.id)}>
                    {locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={dict.brain.ageDayLabel} required>
              <Input type="number" min={0} max={3650} required value={stepAgeDay} onChange={(e) => setStepAgeDay(e.target.value)} />
            </Field>
          </div>
          <Field label="Nom du vaccin / soin" required>
            <Input required value={stepNameFr} onChange={(e) => setStepNameFr(e.target.value)} placeholder="Ex : Vaccin Gumboro J+14" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={stepActionType} onChange={(e) => setStepActionType(e.target.value as typeof stepActionType)}>
                <option value="vaccination">{dict.health.actionTypes.vaccination}</option>
                <option value="deworming">{dict.health.actionTypes.deworming}</option>
                <option value="treatment">{dict.health.actionTypes.treatment}</option>
                <option value="checkup">{dict.health.actionTypes.checkup}</option>
              </Select>
            </Field>
            <Field label={dict.health.withdrawalDays}>
              <Input type="number" min={0} value={stepWithdrawal} onChange={(e) => setStepWithdrawal(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={stepRequiresVet} onChange={(e) => setStepRequiresVet(e.target.checked)} />
            <span>{dict.health.approveSchedule}</span>
          </label>
          <Field label={dict.common.notes}>
            <Input value={stepNotes} onChange={(e) => setStepNotes(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
