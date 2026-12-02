'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Baby,
  CheckCircle2,
  Edit3,
  Heart,
  Plus,
  QrCode,
  Scale,
  Scissors,
  ShieldAlert,
  Skull,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, InfoTooltip, Input, Modal, PageHeader, Select, SkeletonCards } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { useChartTheme } from '@/components/ui/chart-theme';
import { formatDate, formatDateOnly, formatDateTime, toLocalDateInput } from '@/lib/format/dates';
import { computeDynamicAgeDays, formatAgeLabel } from '@/lib/format/age';
import { computeExpectedBirthDate, formatWithdrawalCountdown, getSpeciesGestationDays } from '@/lib/format/withdrawal';

type WeightLogRow = {
  id: string;
  measured_at: string;
  sample_size: number;
  average_weight_g: number;
  min_weight_g: number | null;
  max_weight_g: number | null;
  notes: string;
  recorded_by_name: string | null;
};

type LotWeightsResponse = {
  weights: WeightLogRow[];
  metrics: {
    latestAverageWeightKg: number | null;
    adgGramsPerDay: number | null;
    totalFeedKg: number;
    fcr: number | null;
    measurementCount: number;
    targetWeightKg?: number | null;
    targetSaleDate?: string | null;
    progressToTargetPct?: number | null;
    projectedDaysToTarget?: number | null;
    isReadyForSale?: boolean;
    isSlowGrowth?: boolean;
  };
};

export default function LotDetailPage({ params }: { params: Promise<{ lotId: string }> }) {
  const { lotId } = use(params);
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const chartTheme = useChartTheme();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['lot-detail', lotId],
    queryFn: async () => {
      const res = await fetch(`/api/lots/${lotId}`);
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    enabled: !!session,
  });

  const { data: buildingsData } = useQuery({
    queryKey: ['buildings'],
    queryFn: async () => {
      const res = await fetch('/api/buildings');
      return res.json() as Promise<{ buildings: Array<{ id: string; name: string; compatible_species_codes: string[]; max_capacity: number; occupancy: number; is_isolation: boolean }> }>;
    },
    enabled: !!session,
  });

  const { data: weightsData } = useQuery({
    queryKey: ['lot-weights', lotId],
    queryFn: async () => {
      const res = await fetch(`/api/lots/${lotId}/weights`);
      if (!res.ok) return { weights: [], metrics: { latestAverageWeightKg: null, adgGramsPerDay: null, totalFeedKg: 0, fcr: null, measurementCount: 0 } };
      return res.json() as Promise<LotWeightsResponse>;
    },
    enabled: !!session,
  });

  const { data: speciesCatalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  const [modal, setModal] = useState<'move' | 'confirmMove' | 'split' | 'isolate' | 'mortality' | 'edit' | 'sex' | 'target' | 'mating' | 'birth' | 'individual' | 'qr' | 'weight' | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState('');
  const [qty, setQty] = useState(10);
  const [destBuildingId, setDestBuildingId] = useState('');
  const [subgroupName, setSubgroupName] = useState('');
  const [reason, setReason] = useState('');
  const [departedQty, setDepartedQty] = useState(10);
  const [arrivedQty, setArrivedQty] = useState(10);
  const [discrepancyReason, setDiscrepancyReason] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [indSex, setIndSex] = useState<'male' | 'female' | 'unknown'>('female');
  const [editAge, setEditAge] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editPhaseId, setEditPhaseId] = useState('');
  const [editAgeUnknown, setEditAgeUnknown] = useState(false);
  const [sexM, setSexM] = useState(0);
  const [sexF, setSexF] = useState(0);
  const [targetWeightKgInput, setTargetWeightKgInput] = useState('');
  const [targetSaleDateInput, setTargetSaleDateInput] = useState('');
  const [reproAnimal, setReproAnimal] = useState<Record<string, unknown> | null>(null);
  const [matingDate, setMatingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bornAlive, setBornAlive] = useState(8);
  const [stillborn, setStillborn] = useState(0);
  const [offspringM, setOffspringM] = useState(0);
  const [offspringF, setOffspringF] = useState(0);
  const [offspringBldId, setOffspringBldId] = useState('');
  const [reproNotes, setReproNotes] = useState('');
  const [qrView, setQrView] = useState<{ lot: { code: string; name: string; building_name: string | null }; svg: string } | null>(null);
  const [weightAvgKg, setWeightAvgKg] = useState('');
  const [weightSampleSize, setWeightSampleSize] = useState('10');
  const [weightMinKg, setWeightMinKg] = useState('');
  const [weightMaxKg, setWeightMaxKg] = useState('');
  const [weightMeasuredAt, setWeightMeasuredAt] = useState('');
  const [weightNotes, setWeightNotes] = useState('');

  const lot = data?.lot as Record<string, unknown> | undefined;
  const buildings = buildingsData?.buildings || [];

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ['lot-detail', lotId] });
    await queryClient.invalidateQueries({ queryKey: ['lot-weights', lotId] });
    await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['buildings'] });
  }

  async function submitWeight(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const avgKgNum = Number(weightAvgKg.replace(',', '.'));
    if (!Number.isFinite(avgKgNum) || avgKgNum <= 0) {
      setErr(locale === 'fr' ? 'Poids moyen invalide' : 'Invalid average weight');
      return;
    }
    const minKgNum = weightMinKg.trim() ? Number(weightMinKg.replace(',', '.')) : null;
    const maxKgNum = weightMaxKg.trim() ? Number(weightMaxKg.replace(',', '.')) : null;
    const res = await fetch(`/api/lots/${lotId}/weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        averageWeightG: Math.round(avgKgNum * 1000),
        sampleSize: Math.max(1, Number(weightSampleSize) || 1),
        minWeightG: minKgNum && Number.isFinite(minKgNum) ? Math.round(minKgNum * 1000) : null,
        maxWeightG: maxKgNum && Number.isFinite(maxKgNum) ? Math.round(maxKgNum * 1000) : null,
        measuredAt: weightMeasuredAt ? new Date(weightMeasuredAt).toISOString() : undefined,
        notes: weightNotes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    toast.success(locale === 'fr' ? 'Pesée enregistrée.' : 'Weight recorded.');
    await refreshAll();
  }

  async function handleAction(url: string, body: unknown, successMessage?: string) {
    setErr('');
    const res = await fetch(url, {
      method: url.includes('/api/lots/') && !url.endsWith('subgroups') && !url.endsWith('isolate') && !url.endsWith('mortality') && !url.endsWith('individuals') && !url.endsWith('reproduction') ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return false;
    }
    setModal(null);
    toast.success(successMessage || (locale === 'fr' ? 'Opération enregistrée.' : 'Action saved.'));
    await refreshAll();
    return true;
  }

  async function assignRecommendedFeedProgram(programId: string) {
    const res = await fetch(`/api/programs/${programId}/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lotId }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(String(d.message || 'Erreur'));
      return;
    }
    toast.success(locale === 'fr' ? 'Programme d’alimentation appliqué au lot.' : 'Feed program assigned to lot.');
    await refreshAll();
  }

  async function openLotQr() {
    const res = await fetch(`/api/lots/${lotId}/label`);
    if (res.ok) {
      setQrView(await res.json());
      setModal('qr');
    }
  }

  if (isLoading || !lot) {
    return (
      <AppShell requiredPermission="animals.read">
        <SkeletonCards count={4} />
      </AppShell>
    );
  }

  const familyLots = (data.familyLots || []) as Array<Record<string, unknown>>;
  const reproductionEvents = (data.reproductionEvents || []) as Array<Record<string, unknown>>;
  const recommendedStageFeedPrograms = (data.recommendedStageFeedPrograms || []) as Array<Record<string, unknown>>;
  const familyTotalLiving = familyLots.reduce((s, f) => s + Number(f.living_count || 0), 0);
  const speciesCode = String(lot.species_code || '');
  const supportsGestation = getSpeciesGestationDays(speciesCode) !== null;
  const withdrawalCountdown = formatWithdrawalCountdown(lot.withdrawal_until as string | null, locale);
  const speciesPhases = (((speciesCatalogData?.species || []) as Array<Record<string, unknown>>).find(
    (s) => String(s.id) === String(lot.species_id),
  )?.phases || []) as Array<Record<string, unknown>>;
  const dynAgeDays =
    typeof lot.current_age_days === 'number'
      ? lot.current_age_days
      : computeDynamicAgeDays(lot as Parameters<typeof computeDynamicAgeDays>[0]);
  // Strictly restrict Move/Split buildings to species-compatible buildings ONLY!
  const normalBuildings = buildings.filter(
    (b) => !b.is_isolation && (b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(speciesCode)),
  );
  const isolationBuildings = buildings.filter(
    (b) => b.is_isolation && (b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(speciesCode)),
  );
  const totalLiving = Number(lot.living_count || 0);
  const clampedSplitQty = Math.min(Math.max(1, qty), Math.max(1, totalLiving));
  const remainingAfterSplit = Math.max(0, totalLiving - clampedSplitQty);
  const splitNewPct = totalLiving > 0 ? Math.round((clampedSplitQty / totalLiving) * 100) : 0;
  const weightLogs = [...(weightsData?.weights || [])].sort(
    (a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime(),
  );
  const weightMetrics = weightsData?.metrics;
  const dateCountMap = new Map<string, number>();
  for (const w of weightLogs) {
    const dayKey = new Date(w.measured_at).toISOString().slice(0, 10);
    dateCountMap.set(dayKey, (dateCountMap.get(dayKey) || 0) + 1);
  }
  const weightChartData = weightLogs.map((w) => {
    const dt = new Date(w.measured_at);
    const dayKey = dt.toISOString().slice(0, 10);
    const shortDate = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    }).format(dt);
    const needsTime = (dateCountMap.get(dayKey) || 0) > 1;
    const timeStr = needsTime
      ? ` ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
      : '';
    return {
      dateLabel: `${shortDate}${timeStr}`,
      fullDate: formatDateTime(w.measured_at, locale),
      weightKg: Number((Number(w.average_weight_g) / 1000).toFixed(2)),
      sampleSize: w.sample_size,
    };
  });

  function openWeightModal() {
    setErr('');
    setWeightAvgKg(
      weightMetrics?.latestAverageWeightKg !== null && weightMetrics?.latestAverageWeightKg !== undefined
        ? String(weightMetrics.latestAverageWeightKg)
        : lot?.average_weight_g
          ? String(Number((Number(lot.average_weight_g) / 1000).toFixed(2)))
          : '',
    );
    setWeightSampleSize(String(Math.min(Math.max(1, totalLiving), 20)));
    setWeightMinKg('');
    setWeightMaxKg('');
    setWeightMeasuredAt(new Date().toISOString().slice(0, 10));
    setWeightNotes('');
    setModal('weight');
  }

  return (
    <AppShell requiredPermission="animals.read">
      <div className="mb-4">
        <Link href={`/animals/${lot.species_code}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--brand-primary)] hover:underline">
          <ArrowLeft className="w-4 h-4" />
          {locale === 'fr' ? String(lot.species_name_fr) : String(lot.species_name_en)}
        </Link>
      </div>

      <PageHeader
        title={`${lot.code} — ${lot.name}`}
        subtitle={`${lot.building_name || dict.common.notSpecified} • ${locale === 'fr' ? lot.phase_name_fr || '-' : lot.phase_name_en || '-'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void openLotQr()}>
              <QrCode className="w-4 h-4" /> {dict.livestock.printLotQr}
            </Button>
            {(hasPermission('animals.update') || hasPermission('tasks.complete')) && (
              <Button variant="outline" size="sm" onClick={openWeightModal}>
                <Scale className="w-4 h-4" /> {dict.livestock.weights.recordWeight}
              </Button>
            )}
            {hasPermission('animals.update') && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditAge(dynAgeDays !== null ? String(dynAgeDays) : '');
                    setEditBirthDate(lot.birth_date ? String(lot.birth_date).slice(0, 10) : '');
                    setEditPhaseId(String(lot.lifecycle_phase_id || ''));
                    setEditAgeUnknown(Boolean(lot.age_unknown));
                    setErr('');
                    setModal('edit');
                  }}
                >
                  <Edit3 className="w-4 h-4" /> {dict.livestock.adjustAge}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSexM(Number(lot.male_count || 0));
                    setSexF(Number(lot.female_count || 0));
                    setErr('');
                    setModal('sex');
                  }}
                >
                  <Users className="w-4 h-4" /> {dict.brain.quickSexing}
                </Button>
              </>
            )}
            {hasPermission('animals.update') && totalLiving > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQty(Math.max(1, Math.floor(totalLiving / 2)));
                  setDestBuildingId('');
                  setErr('');
                  setModal('split');
                }}
              >
                <Scissors className="w-4 h-4" /> {dict.livestock.splitLot}
              </Button>
            )}
            {hasPermission('animals.move.request') && (
              <Button size="sm" onClick={() => { setDestBuildingId(normalBuildings[0]?.id || ''); setQty(Math.min(10, totalLiving)); setErr(''); setModal('move'); }}>
                <ArrowRightLeft className="w-4 h-4" /> {dict.livestock.moveAnimals}
              </Button>
            )}
            {hasPermission('health.record') && !lot.is_isolated && (
              <Button variant="secondary" size="sm" onClick={() => { setDestBuildingId(isolationBuildings[0]?.id || ''); setQty(Math.min(5, totalLiving)); setErr(''); setModal('isolate'); }}>
                <ShieldAlert className="w-4 h-4" /> {dict.livestock.isolateAnimals}
              </Button>
            )}
            {hasPermission('animals.death.record') && (
              <Button variant="danger" size="sm" onClick={() => { setQty(1); setErr(''); setModal('mortality'); }}>
                <Skull className="w-4 h-4" /> {dict.livestock.recordDeath}
              </Button>
            )}
          </div>
        }
      />

      {withdrawalCountdown && (
        <div className="mb-4 rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3.5 text-sm font-medium border border-[var(--status-danger)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{withdrawalCountdown}</strong> ({dict.livestock.withdrawalBanner}{' '}
              {formatDateTime(String(lot.withdrawal_until), locale)})
            </span>
          </div>
          <InfoTooltip
            label={dict.ux.tooltips.withdrawalTitle}
            text={dict.ux.tooltips.withdrawalText}
          />
        </div>
      )}

      {/* Recommended Stage Feed Program Suggestion */}
      {recommendedStageFeedPrograms.length > 0 && hasPermission('programs.manage') && (
        <Card className="mb-4 p-3.5 border-[var(--brand-primary)]/40 bg-[var(--status-success-bg)]/45 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
            <span>
              <strong>{dict.brain.recommendedStageFeed} :</strong>{' '}
              {String(recommendedStageFeedPrograms[0].name)}
            </span>
          </div>
          <Button
            size="sm"
            onClick={() => void assignRecommendedFeedProgram(String(recommendedStageFeedPrograms[0].id))}
          >
            {dict.brain.applyRecommendedFeed}
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Card className="p-4">
          <p className="text-xs text-[var(--text-muted)]">{dict.livestock.livingCount}</p>
          <p className="text-2xl font-bold tabular-nums text-[var(--brand-forest)] mt-1">{String(lot.living_count)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--text-muted)]">{dict.livestock.males} / {dict.livestock.females} / {dict.livestock.unknownSex}</p>
          <p className="text-lg font-bold tabular-nums mt-1">
            {String(lot.male_count)} / {String(lot.female_count)} / {String(lot.unknown_sex_count)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--text-muted)]">{dict.livestock.age}</p>
          <p className="text-lg font-bold mt-1">
            {formatAgeLabel(dynAgeDays, speciesCode, locale)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--text-muted)]">{dict.livestock.healthStatus}</p>
          <div className="mt-1">
            <Badge tone={lot.is_isolated ? 'danger' : 'success'}>
              {lot.is_isolated ? dict.livestock.isolated : dict.livestock.healthy}
            </Badge>
          </div>
        </Card>
      </div>

      {/* Weight Tracking, Growth Curve & Real ADG / FCR Metrics */}
      <Card className="p-5 mb-6 space-y-4" data-testid="lot-weights-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--brand-primary)]" />
                {dict.livestock.weights.title}
              </h2>
              {weightMetrics?.isReadyForSale && (
                <Badge tone="success">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {dict.brain.readyForSaleBadge}
                </Badge>
              )}
              {weightMetrics?.isSlowGrowth && (
                <Badge tone="warning">
                  <AlertTriangle className="w-3.5 h-3.5" /> {dict.brain.slowGrowthBadge}
                </Badge>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{dict.livestock.weights.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasPermission('animals.update') && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTargetWeightKgInput(
                    weightMetrics?.targetWeightKg != null ? String(weightMetrics.targetWeightKg) : '',
                  );
                  setTargetSaleDateInput(weightMetrics?.targetSaleDate || '');
                  setErr('');
                  setModal('target');
                }}
              >
                <Target className="w-4 h-4" /> {dict.brain.fatteningTitle}
              </Button>
            )}
            {(hasPermission('animals.update') || hasPermission('tasks.complete')) && (
              <Button size="sm" onClick={openWeightModal}>
                <Plus className="w-4 h-4" /> {dict.livestock.weights.recordWeight}
              </Button>
            )}
          </div>
        </div>

        {/* Fattening Target Progress Bar */}
        {weightMetrics?.targetWeightKg != null && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                {dict.brain.progressToTarget} :{' '}
                <strong>
                  {weightMetrics.latestAverageWeightKg != null
                    ? `${weightMetrics.latestAverageWeightKg.toFixed(2)} kg`
                    : '—'}{' '}
                  / {weightMetrics.targetWeightKg} kg
                </strong>
              </span>
              <span className="text-[var(--text-muted)] tabular-nums">
                {weightMetrics.progressToTargetPct != null ? `${weightMetrics.progressToTargetPct}%` : ''}
                {weightMetrics.projectedDaysToTarget != null && weightMetrics.projectedDaysToTarget > 0
                  ? ` • ${dict.brain.estimatedDaysToTarget} : ~${weightMetrics.projectedDaysToTarget} j`
                  : ''}
                {weightMetrics.targetSaleDate ? ` • ${formatDateOnly(weightMetrics.targetSaleDate, locale)}` : ''}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--bg-sand)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  weightMetrics.isReadyForSale
                    ? 'bg-[var(--brand-primary)]'
                    : weightMetrics.isSlowGrowth
                      ? 'bg-[var(--status-warning)]'
                      : 'bg-[var(--brand-forest)]'
                }`}
                style={{ width: `${weightMetrics.progressToTargetPct ?? 0}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-xs text-[var(--text-muted)]">{dict.livestock.weights.latestWeightLabel}</p>
            <p className="text-xl font-bold tabular-nums text-[var(--brand-forest)] mt-1">
              {weightMetrics?.latestAverageWeightKg !== null && weightMetrics?.latestAverageWeightKg !== undefined
                ? `${weightMetrics.latestAverageWeightKg.toFixed(2)} kg`
                : dict.common.insufficientData}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
              <span>{dict.livestock.weights.adgLabel}</span>
              <InfoTooltip label={dict.ux.tooltips.adgTitle} text={dict.ux.tooltips.adgText} />
            </p>
            <p className="text-xl font-bold tabular-nums text-[var(--brand-primary)] mt-1">
              {weightMetrics?.adgGramsPerDay !== null && weightMetrics?.adgGramsPerDay !== undefined
                ? `${weightMetrics.adgGramsPerDay} ${dict.livestock.weights.gramsPerDayUnit}`
                : dict.common.insufficientData}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
              <span>{dict.livestock.weights.fcrLabel}</span>
              <InfoTooltip label={dict.ux.tooltips.fcrTitle} text={dict.ux.tooltips.fcrText} />
            </p>
            <p className="text-xl font-bold tabular-nums text-[var(--text-primary)] mt-1">
              {weightMetrics?.fcr !== null && weightMetrics?.fcr !== undefined
                ? weightMetrics.fcr.toFixed(2)
                : dict.common.insufficientData}
            </p>
            {weightMetrics && weightMetrics.totalFeedKg > 0 && (
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {dict.livestock.weights.totalFeedLabel} : {weightMetrics.totalFeedKg} kg
              </p>
            )}
          </div>
        </div>

        {weightChartData.length > 0 ? (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightChartData} margin={{ top: 10, right: 16, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                <XAxis dataKey="dateLabel" tick={chartTheme.axisTick} interval="preserveStartEnd" />
                <YAxis tick={chartTheme.axisTick} unit=" kg" width={54} />
                <Tooltip
                  contentStyle={chartTheme.tooltipStyle}
                  itemStyle={chartTheme.tooltipItemStyle}
                  labelStyle={chartTheme.tooltipLabelStyle}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as { fullDate?: string; dateLabel?: string } | undefined;
                    return row?.fullDate || row?.dateLabel || '';
                  }}
                  formatter={(v) => [`${String(v)} kg`, dict.livestock.averageWeightKg]}
                />
                <Line
                  type="monotone"
                  dataKey="weightKg"
                  stroke={chartTheme.primary}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                  dot={{ r: 4, fill: chartTheme.accent }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 text-center space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">{dict.livestock.weights.noWeightsYet}</p>
            <p className="text-xs text-[var(--text-muted)]">{dict.livestock.weights.insufficientDataHint}</p>
          </div>
        )}

        {weightLogs.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {[...weightLogs]
              .reverse()
              .slice(0, 5)
              .map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold tabular-nums text-[var(--brand-forest)]">
                      {(Number(w.average_weight_g) / 1000).toFixed(2)} kg
                    </span>
                    <Badge tone="sand">{w.sample_size} {locale === 'fr' ? 'animaux pesés' : 'weighed'}</Badge>
                    {(w.min_weight_g || w.max_weight_g) && (
                      <span className="text-[var(--text-muted)] tabular-nums">
                        ({w.min_weight_g ? `${(w.min_weight_g / 1000).toFixed(1)}` : '?'} –{' '}
                        {w.max_weight_g ? `${(w.max_weight_g / 1000).toFixed(1)}` : '?'} kg)
                      </span>
                    )}
                    {w.notes && <span className="text-[var(--text-muted)]">— {w.notes}</span>}
                  </div>
                  <span className="text-[var(--text-muted)]">
                    {formatDateTime(w.measured_at, locale)}
                    {w.recorded_by_name ? ` • ${w.recorded_by_name}` : ''}
                  </span>
                </div>
              ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lineage / Reconciliation */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base">
              {locale === 'fr' ? 'Lignée & Réconciliation des groupes' : 'Lot Lineage & Reconciliation'}
            </h2>
            <Badge tone="success">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {familyTotalLiving} {dict.livestock.livingCount.toLowerCase()}
            </Badge>
          </div>
          <div className="space-y-2">
            {familyLots.map((f) => (
              <Link
                key={String(f.id)}
                href={`/animals/lots/${f.id}`}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 hover:bg-[var(--bg-subtle)]"
              >
                <div className="flex items-center gap-2.5">
                  <SpeciesIcon species={String(lot.species_code)} className="w-5 h-5" />
                  <div>
                    <p className="text-sm font-semibold">
                      {String(f.code)} — {String(f.name)}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">{String(f.building_name || '-')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {Boolean(f.is_isolated) && <Badge tone="danger">{dict.livestock.isolated}</Badge>}
                  <span className="font-bold tabular-nums">{String(f.living_count)}</span>
                </div>
              </Link>
            ))}
          </div>
        </Card>

        {/* Movements */}
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-base">{dict.livestock.plannedMovements}</h2>
          {(data.movements || []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
          ) : (
            <div className="space-y-2.5">
              {(data.movements as Array<Record<string, unknown>>).map((mv) => (
                <div key={String(mv.id)} className="rounded-xl border border-[var(--border-subtle)] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {String(mv.planned_qty)} animaux → {String(mv.destination_building_name || '-')}
                    </span>
                    <Badge tone={mv.status === 'confirmed' ? 'success' : mv.status === 'cancelled' ? 'neutral' : 'warning'}>
                      {dict.livestock.movementStatuses[String(mv.status) as keyof typeof dict.livestock.movementStatuses] ||
                        String(mv.status)}
                    </Badge>
                  </div>
                  {mv.status === 'confirmed' && (
                    <p className="text-xs text-[var(--text-muted)]">
                      Sortis: {String(mv.departed_qty)} • Arrivés: {String(mv.arrived_qty)} • Écart: {String(mv.discrepancy_qty)}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {mv.status === 'planned' && hasPermission('animals.move.confirm') && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelectedMovement(mv);
                          setDepartedQty(Number(mv.planned_qty));
                          setArrivedQty(Number(mv.planned_qty));
                          setModal('confirmMove');
                        }}
                      >
                        {dict.livestock.confirmMovement}
                      </Button>
                    )}
                    {mv.status === 'planned' && hasPermission('animals.move.request') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleAction(`/api/movements/${mv.id}/cancel`, { reason: 'Annulé par responsable' })}
                      >
                        {dict.livestock.cancelMovement}
                      </Button>
                    )}
                    {mv.status === 'confirmed' && mv.movement_type !== 'correction' && hasPermission('animals.update') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleAction(`/api/movements/${mv.id}/correct`, { reason: 'Correction auditée' })}
                      >
                        {dict.livestock.correctMovement}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Individual animals */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base">{dict.livestock.individualTracking}</h2>
            {hasPermission('animals.update') && (
              <Button size="sm" variant="outline" onClick={() => setModal('individual')}>
                + {dict.livestock.addIndividual}
              </Button>
            )}
          </div>
          {(data.individuals || []).length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(data.individuals as Array<Record<string, unknown>>).map((ind) => (
                <div key={String(ind.id)} className="rounded-lg border border-[var(--border-subtle)] p-2.5 text-sm space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold">{String(ind.tag_number)}</span>
                        {Boolean(ind.name) && <span className="font-medium">{String(ind.name)}</span>}
                        {ind.sex === 'female' && (
                          <Badge tone="sand">{locale === 'fr' ? 'Femelle' : 'Female'}</Badge>
                        )}
                        {ind.sex === 'male' && (
                          <Badge tone="neutral">{locale === 'fr' ? 'Mâle' : 'Male'}</Badge>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] truncate">QR: {String(ind.qr_code)}</p>
                    </div>
                    <Badge tone={ind.status === 'deceased' ? 'danger' : 'success'} className="shrink-0">
                      {dict.livestock.individualStatuses[String(ind.status) as keyof typeof dict.livestock.individualStatuses] ||
                        String(ind.status)}
                    </Badge>
                  </div>
                  {supportsGestation && ind.sex === 'female' && ind.status !== 'deceased' && hasPermission('animals.update') && (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[30px] text-xs px-2.5"
                        onClick={() => {
                          setReproAnimal(ind);
                          setMatingDate(toLocalDateInput());
                          setReproNotes('');
                          setErr('');
                          setModal('mating');
                        }}
                      >
                        <Heart className="w-3 h-3 text-[var(--status-danger)]" /> {dict.brain.recordMating}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[30px] text-xs px-2.5"
                        onClick={() => {
                          setReproAnimal(ind);
                          setMatingDate(toLocalDateInput());
                          setBornAlive(8);
                          setStillborn(0);
                          setOffspringM(0);
                          setOffspringF(0);
                          setOffspringBldId(String(lot.building_id || normalBuildings[0]?.id || ''));
                          setReproNotes('');
                          setErr('');
                          setModal('birth');
                        }}
                      >
                        <Baby className="w-3 h-3 text-[var(--brand-primary)]" /> {dict.brain.recordBirth}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {reproductionEvents.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 space-y-1.5">
              <p className="text-xs font-bold text-[var(--brand-forest)]">{dict.brain.reproductionTitle}</p>
              {reproductionEvents.slice(0, 5).map((re) => (
                <div key={String(re.id)} className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg bg-[var(--bg-canvas)] px-2.5 py-1.5">
                  <span>
                    <strong className="font-mono">{String(re.tag_number)}</strong> •{' '}
                    {re.event_type === 'mating'
                      ? `${locale === 'fr' ? 'Saillie enregistrée' : 'Mating recorded'}${re.expected_birth_date ? ` → ${dict.brain.expectedBirthLabel} : ${formatDateOnly(String(re.expected_birth_date), locale)}` : ''}`
                      : `${locale === 'fr' ? 'Mise bas enregistrée' : 'Birth recorded'} (${String(re.born_alive ?? 0)} ${dict.brain.bornAliveLabel.toLowerCase()}${re.offspring_lot_code ? ` • ${String(re.offspring_lot_code)}` : ''})`}
                  </span>
                  <span className="text-[var(--text-muted)]">{formatDate(String(re.occurred_at), locale)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Events / Audit */}
        <Card className="p-5 space-y-3">
          <h2 className="font-bold text-base">{locale === 'fr' ? 'Historique récent' : 'Recent History'}</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(data.events as Array<Record<string, unknown>>).map((ev) => (
              <div key={String(ev.id)} className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs">
                <div>
                  <span className="font-semibold">
                    {dict.livestock.eventTypes[String(ev.event_type) as keyof typeof dict.livestock.eventTypes] ||
                      String(ev.event_type)}
                  </span>
                  <span className="text-[var(--text-muted)] ml-2">{String(ev.actor_name || '')}</span>
                </div>
                <span className="text-[var(--text-muted)]">{formatDateTime(String(ev.occurred_at), locale)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Move Modal */}
      <Modal open={modal === 'move'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.moveAnimals}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction('/api/movements', {
              sourceLotId: lotId,
              destinationBuildingId: destBuildingId,
              plannedQty: Number(qty),
              notes: reason,
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.livestock.building} required>
            <Select value={destBuildingId} onChange={(e) => setDestBuildingId(e.target.value)} required>
              {normalBuildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.occupancy}/{b.max_capacity})
                </option>
              ))}
            </Select>
          </Field>
          <Field label={dict.livestock.livingCount} required>
            <Input type="number" min={1} max={totalLiving} value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
          </Field>
          <Field label={dict.common.notes}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'confirmMove'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.confirmMovement}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedMovement) return;
            void handleAction(`/api/movements/${selectedMovement.id}/confirm`, {
              departedQty: Number(departedQty),
              arrivedQty: Number(arrivedQty),
              discrepancyReason,
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={dict.livestock.departedQty} required>
              <Input type="number" min={0} value={departedQty} onChange={(e) => setDepartedQty(Number(e.target.value))} />
            </Field>
            <Field label={dict.livestock.arrivedQty} required>
              <Input type="number" min={0} value={arrivedQty} onChange={(e) => setArrivedQty(Number(e.target.value))} />
            </Field>
          </div>
          {departedQty > arrivedQty && (
            <Field label={dict.livestock.discrepancyReason} required>
              <Input required value={discrepancyReason} onChange={(e) => setDiscrepancyReason(e.target.value)} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.livestock.confirmMovement}</Button>
          </div>
        </form>
      </Modal>

      {/* Interactive Split Lot Modal with Visual Slider Preview */}
      <Modal open={modal === 'split'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.splitLot}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction(`/api/lots/${lotId}/subgroups`, {
              subgroupName,
              quantity: Number(clampedSplitQty),
              destinationBuildingId: destBuildingId || null,
              reason,
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.livestock.lotName} required>
            <Input required value={subgroupName} onChange={(e) => setSubgroupName(e.target.value)} placeholder="Ex : Sous-groupe Croissance" />
          </Field>

          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{dict.livestock.sourceRemaining} : <strong className="text-[var(--brand-forest)] tabular-nums">{remainingAfterSplit}</strong></span>
              <span>{dict.livestock.newSubgroupQty} : <strong className="text-[var(--brand-primary)] tabular-nums">{clampedSplitQty}</strong></span>
            </div>
            <div className="h-3 rounded-full bg-[var(--bg-sand)] overflow-hidden flex">
              <div className="h-full bg-[var(--brand-forest)]" style={{ width: `${100 - splitNewPct}%` }} />
              <div className="h-full bg-[var(--status-warning)]" style={{ width: `${splitNewPct}%` }} />
            </div>
            {totalLiving > 1 && (
              <input
                type="range"
                aria-label={dict.livestock.newSubgroupQty}
                min={1}
                max={totalLiving - 1}
                value={clampedSplitQty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full accent-[var(--brand-primary)] cursor-pointer"
              />
            )}
            <Field label={dict.livestock.newSubgroupQty} required>
              <Input
                type="number"
                min={1}
                max={Math.max(1, totalLiving - 1)}
                value={clampedSplitQty}
                onChange={(e) => setQty(Number(e.target.value))}
              />
            </Field>
          </div>

          <Field label={dict.livestock.building}>
            <Select value={destBuildingId} onChange={(e) => setDestBuildingId(e.target.value)}>
              <option value="">{String(lot.building_name || dict.common.none)}</option>
              {normalBuildings.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.occupancy}/{b.max_capacity})</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'isolate'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.isolateAnimals}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction(`/api/lots/${lotId}/isolate`, {
              quantity: Number(qty),
              isolationBuildingId: destBuildingId,
              reason: reason || 'Symptômes observés',
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.farmMap.isolationZone} required>
            <Select value={destBuildingId} onChange={(e) => setDestBuildingId(e.target.value)} required>
              {isolationBuildings.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.occupancy}/{b.max_capacity})</option>
              ))}
            </Select>
          </Field>
          <Field label={dict.livestock.livingCount} required>
            <Input type="number" min={1} max={totalLiving} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </Field>
          <Field label={dict.common.reason} required>
            <Input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Fièvre / toux / blessure" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'mortality'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.recordDeath}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction(`/api/lots/${lotId}/mortality`, {
              quantity: Number(qty),
              cause: reason,
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={dict.livestock.livingCount} required>
            <Input type="number" min={1} max={totalLiving} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </Field>
          <Field label={dict.common.reason}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Cause constatée si connue" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit" variant="danger">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'edit'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.adjustAge}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction(`/api/lots/${lotId}`, {
              ageUnknown: editAgeUnknown,
              birthDate: !editAgeUnknown && editBirthDate ? editBirthDate : null,
              approximateAgeDays: editAgeUnknown || editBirthDate || editAge === '' ? null : Number(editAge),
              lifecyclePhaseId: editPhaseId || undefined,
              reason: 'Mise à jour âge / étape',
            });
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={editAgeUnknown}
              onChange={(e) => setEditAgeUnknown(e.target.checked)}
              className="h-4 w-4"
            />
            {dict.livestock.ageUnknown}
          </label>
          {!editAgeUnknown && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={dict.livestock.approxAgeDays}>
                <Input
                  type="number"
                  min={0}
                  disabled={Boolean(editBirthDate)}
                  value={editAge}
                  onChange={(e) => setEditAge(e.target.value)}
                />
              </Field>
              <Field label={`${dict.livestock.birthDate} (${dict.common.optional})`}>
                <Input type="date" value={editBirthDate} onChange={(e) => setEditBirthDate(e.target.value)} />
              </Field>
            </div>
          )}
          {speciesPhases.length > 0 && (
            <Field label={dict.livestock.phase}>
              <Select value={editPhaseId} onChange={(e) => setEditPhaseId(e.target.value)}>
                {speciesPhases.map((p) => (
                  <option key={String(p.id)} value={String(p.id)}>
                    {locale === 'fr' ? String(p.name_fr) : String(p.name_en)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'individual'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.addIndividual}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAction(`/api/lots/${lotId}/individuals`, { tagNumber, sex: indSex });
          }}
          className="space-y-4"
        >
          <Field label={dict.livestock.tagNumber} required>
            <Input required value={tagNumber} onChange={(e) => setTagNumber(e.target.value)} placeholder="TAG-001" />
          </Field>
          <Field label={locale === 'fr' ? 'Sexe' : 'Sex'}>
            <Select value={indSex} onChange={(e) => setIndSex(e.target.value as 'male' | 'female' | 'unknown')}>
              <option value="female">{locale === 'fr' ? 'Femelle' : 'Female'}</option>
              <option value="male">{locale === 'fr' ? 'Mâle' : 'Male'}</option>
              <option value="unknown">{dict.livestock.unknownSex}</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      {/* Printable Lot QR Label Modal */}
      <Modal open={modal === 'qr'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.printLotQr}>
        {qrView && (
          <div className="flex flex-col items-center text-center gap-3 py-2">
            <div dangerouslySetInnerHTML={{ __html: qrView.svg }} className="border p-3 rounded-xl bg-white" />
            <div>
              <p className="font-bold text-base">{qrView.lot.code} — {qrView.lot.name}</p>
              <p className="text-xs text-[var(--text-muted)]">{qrView.lot.building_name || '-'}</p>
            </div>
            <Button variant="outline" onClick={() => window.print()}>Imprimer / Print</Button>
          </div>
        )}
      </Modal>

      {/* Record Weight Modal */}
      <Modal open={modal === 'weight'} onOpenChange={(o) => !o && setModal(null)} title={dict.livestock.weights.recordWeight}>
        <form onSubmit={submitWeight} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.weights.avgWeightKg} required>
              <Input
                type="number"
                step="0.01"
                min={0.01}
                required
                value={weightAvgKg}
                onChange={(e) => setWeightAvgKg(e.target.value)}
                placeholder="Ex : 42.5"
              />
            </Field>
            <Field label={dict.livestock.weights.sampleSize} required>
              <Input
                type="number"
                min={1}
                required
                value={weightSampleSize}
                onChange={(e) => setWeightSampleSize(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.livestock.weights.minWeightKg}>
              <Input
                type="number"
                step="0.01"
                min={0.01}
                value={weightMinKg}
                onChange={(e) => setWeightMinKg(e.target.value)}
              />
            </Field>
            <Field label={dict.livestock.weights.maxWeightKg}>
              <Input
                type="number"
                step="0.01"
                min={0.01}
                value={weightMaxKg}
                onChange={(e) => setWeightMaxKg(e.target.value)}
              />
            </Field>
          </div>
          <Field label={dict.livestock.weights.measuredAt}>
            <Input type="date" value={weightMeasuredAt} onChange={(e) => setWeightMeasuredAt(e.target.value)} />
          </Field>
          <Field label={dict.common.notes}>
            <Input value={weightNotes} onChange={(e) => setWeightNotes(e.target.value)} placeholder="Ex : Pesée de contrôle avant changement de phase" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>

      {/* Fattening Target Modal */}
      <Modal open={modal === 'target'} onOpenChange={(o) => !o && setModal(null)} title={dict.brain.fatteningTitle}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const targetKg = targetWeightKgInput.trim() ? Number(targetWeightKgInput.replace(',', '.')) : null;
            void handleAction(
              `/api/lots/${lotId}`,
              {
                targetWeightG: targetKg && Number.isFinite(targetKg) && targetKg > 0 ? Math.round(targetKg * 1000) : null,
                targetSaleDate: targetSaleDateInput || null,
                reason: 'Objectif d’engraissement',
              },
              locale === 'fr' ? 'Objectif d’engraissement enregistré.' : 'Fattening target saved.',
            );
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={dict.brain.targetWeightLabel}>
              <Input
                type="number"
                step="0.1"
                min="0.1"
                value={targetWeightKgInput}
                onChange={(e) => setTargetWeightKgInput(e.target.value)}
                placeholder="Ex : 95"
              />
            </Field>
            <Field label={dict.brain.targetSaleDateLabel}>
              <Input
                type="date"
                value={targetSaleDateInput}
                onChange={(e) => setTargetSaleDateInput(e.target.value)}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>

      {/* Quick Sexing & 1-Click Split M / F Modal */}
      <Modal open={modal === 'sex'} onOpenChange={(o) => !o && setModal(null)} title={dict.brain.quickSexing}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const unk = totalLiving - sexM - sexF;
            if (unk < 0) {
              setErr(locale === 'fr' ? 'La somme Mâles + Femelles dépasse l’effectif vivant.' : 'Males + Females exceeds living count.');
              return;
            }
            void handleAction(
              `/api/lots/${lotId}`,
              { maleCount: sexM, femaleCount: sexF, unknownSexCount: unk, reason: 'Sexage rapide' },
              dict.brain.sexingUpdated,
            );
          }}
          className="space-y-4"
        >
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-3 gap-3">
            <Field label={dict.livestock.males}>
              <Input
                type="number"
                min={0}
                max={totalLiving}
                value={sexM}
                onChange={(e) => {
                  const m = Math.min(totalLiving, Math.max(0, Number(e.target.value)));
                  setSexM(m);
                  if (m + sexF > totalLiving) setSexF(totalLiving - m);
                }}
              />
            </Field>
            <Field label={dict.livestock.females}>
              <Input
                type="number"
                min={0}
                max={totalLiving}
                value={sexF}
                onChange={(e) => {
                  const f = Math.min(totalLiving, Math.max(0, Number(e.target.value)));
                  setSexF(f);
                  if (sexM + f > totalLiving) setSexM(totalLiving - f);
                }}
              />
            </Field>
            <Field label={dict.livestock.unknownSex}>
              <Input readOnly value={Math.max(0, totalLiving - sexM - sexF)} className="bg-[var(--bg-subtle)]" />
            </Field>
          </div>
          {Number(lot.male_count) > 0 && Number(lot.female_count) > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">
                {String(lot.male_count)} M / {String(lot.female_count)} F
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  void handleAction(
                    `/api/lots/${lotId}/subgroups`,
                    {
                      subgroupName: `${String(lot.name)} (Mâles)`,
                      subgroupCode: `${String(lot.code)}-M`,
                      quantity: Number(lot.male_count),
                      sexSplit: { maleQty: Number(lot.male_count), femaleQty: 0, unknownSexQty: 0 },
                      destinationBuildingId: lot.building_id || null,
                      lifecyclePhaseId: lot.lifecycle_phase_id || null,
                      reason: 'Séparation Mâles / Femelles en 2 lots',
                    },
                    dict.brain.sexSplitDone,
                  )
                }
              >
                <Users className="w-3.5 h-3.5" /> {dict.brain.splitBySexAction}
              </Button>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>

      {/* Record Mating Modal */}
      <Modal open={modal === 'mating'} onOpenChange={(o) => !o && setModal(null)} title={dict.brain.recordMating}>
        {reproAnimal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAction(
                `/api/lots/${lotId}/reproduction`,
                {
                  type: 'mating',
                  individualAnimalId: String(reproAnimal.id),
                  matingDate,
                  notes: reproNotes,
                },
                dict.brain.matingRecorded,
              );
            }}
            className="space-y-4"
          >
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">{String(reproAnimal.tag_number)} — {String(reproAnimal.name || '-')}</p>
            <Field label={dict.common.date} required>
              <Input type="date" required value={matingDate} onChange={(e) => setMatingDate(e.target.value)} />
            </Field>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs">
              {dict.brain.expectedBirthLabel} :{' '}
              <strong className="text-[var(--brand-forest)]">
                {computeExpectedBirthDate(speciesCode, matingDate) || '—'}
              </strong>
            </div>
            <Field label={dict.common.notes}>
              <Input value={reproNotes} onChange={(e) => setReproNotes(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.confirm}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Record Birth Modal (Auto-creates linked offspring lot!) */}
      <Modal open={modal === 'birth'} onOpenChange={(o) => !o && setModal(null)} title={dict.brain.recordBirth}>
        {reproAnimal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAction(
                `/api/lots/${lotId}/reproduction`,
                {
                  type: 'birth',
                  individualAnimalId: String(reproAnimal.id),
                  birthDate: matingDate,
                  bornAlive: Number(bornAlive),
                  stillborn: Number(stillborn),
                  maleCount: Number(offspringM),
                  femaleCount: Number(offspringF),
                  buildingId: offspringBldId || null,
                  notes: reproNotes,
                },
                dict.brain.birthRecorded,
              );
            }}
            className="space-y-4"
          >
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">{String(reproAnimal.tag_number)} — {String(reproAnimal.name || '-')}</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label={dict.common.date} required>
                <Input type="date" required value={matingDate} onChange={(e) => setMatingDate(e.target.value)} />
              </Field>
              <Field label={dict.brain.bornAliveLabel} required>
                <Input type="number" min={0} required value={bornAlive} onChange={(e) => setBornAlive(Number(e.target.value))} />
              </Field>
              <Field label={dict.brain.stillbornLabel}>
                <Input type="number" min={0} value={stillborn} onChange={(e) => setStillborn(Number(e.target.value))} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={dict.livestock.males}>
                <Input type="number" min={0} max={bornAlive} value={offspringM} onChange={(e) => setOffspringM(Number(e.target.value))} />
              </Field>
              <Field label={dict.livestock.females}>
                <Input type="number" min={0} max={bornAlive} value={offspringF} onChange={(e) => setOffspringF(Number(e.target.value))} />
              </Field>
            </div>
            <Field label={dict.brain.offspringBuildingLabel}>
              <Select value={offspringBldId} onChange={(e) => setOffspringBldId(e.target.value)}>
                {normalBuildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.occupancy}/{b.max_capacity})</option>
                ))}
              </Select>
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.confirm}</Button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
