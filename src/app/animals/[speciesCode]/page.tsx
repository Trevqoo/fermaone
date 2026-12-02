'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Columns3,
  GripVertical,
  LayoutGrid,
  Lock,
  Settings2,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { LifecycleStageScene } from '@/components/livestock/LifecycleStageScene';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  SkeletonCards,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { computeDynamicAgeDays, findRecommendedPhaseForAge, formatAgeLabel } from '@/lib/format/age';
import { formatWithdrawalCountdown } from '@/lib/format/withdrawal';

interface LotItem {
  id: string;
  code: string;
  name: string;
  tracking_mode: string;
  living_count: number;
  male_count: number;
  female_count: number;
  unknown_sex_count: number;
  is_isolated: boolean;
  health_status: string;
  birth_date: string | null;
  approximate_age_days: number | null;
  age_recorded_at: string | null;
  created_at: string;
  current_age_days: number | null;
  age_unknown: boolean;
  building_id: string | null;
  building_name: string | null;
  lifecycle_phase_id: string | null;
  phase_name_fr: string | null;
  phase_name_en: string | null;
  phase_is_restricted?: boolean;
  target_age_days: number | null;
  withdrawal_until: string | null;
  open_health_cases_count?: number;
  is_ready_for_sale?: boolean;
  progress_to_target_pct?: number | null;
}

interface PhaseMeta {
  id: string;
  code: string;
  name_fr: string;
  name_en: string;
  sort_order: number;
  min_age_days: number;
  target_age_days: number | null;
  default_building_id: string | null;
  is_restricted?: boolean;
}

interface BuildingMeta {
  id: string;
  code: string;
  name: string;
  compatible_species_codes: string[];
  max_capacity: number;
  occupancy: number;
  is_isolation: boolean;
}

interface MovementItem {
  id: string;
  movement_type: string;
  status: string;
  source_lot_id: string;
  source_lot_code: string;
  source_lot_name: string;
  species_code: string;
  destination_building_name: string | null;
  destination_phase_name_fr: string | null;
  destination_phase_name_en: string | null;
  planned_qty: number;
  notes: string;
}

export default function SpeciesUniversePage({ params }: { params: Promise<{ speciesCode: string }> }) {
  const { speciesCode } = use(params);
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const [phaseFilter, setPhaseFilter] = useState<string>('');
  const [viewMode, setViewMode] = useState<'journey' | 'board' | 'cards'>('journey');

  // Interactive modals: migrate, age, sex, stages
  const [modal, setModal] = useState<'migrate' | 'age' | 'sex' | 'stages' | null>(null);
  const [err, setErr] = useState('');

  // Drag & drop state for Parcours visuel
  const [dragLot, setDragLot] = useState<LotItem | null>(null);
  const [dropPhaseId, setDropPhaseId] = useState<string | null>(null);

  // Migration modal state
  const [migLot, setMigLot] = useState<LotItem | null>(null);
  const [migKind, setMigKind] = useState<'full' | 'subgroup' | 'sex' | 'merge'>('full');
  const [migQty, setMigQty] = useState(1);
  const [migSexM, setMigSexM] = useState(0);
  const [migSexF, setMigSexF] = useState(0);
  const [migSexU, setMigSexU] = useState(0);
  const [migMergeLotId, setMigMergeLotId] = useState('');
  const [migPhaseId, setMigPhaseId] = useState('');
  const [migBuildingId, setMigBuildingId] = useState('');
  const [migSubgroupName, setMigSubgroupName] = useState('');
  const [migMode, setMigMode] = useState<'confirm' | 'plan'>('confirm');
  const [migAssigneeId, setMigAssigneeId] = useState('');
  const [migNotes, setMigNotes] = useState('');
  const [migAckRisk, setMigAckRisk] = useState(false);

  // Quick Age Adjustment modal state
  const [ageLot, setAgeLot] = useState<LotItem | null>(null);
  const [ageMode, setAgeMode] = useState<'days' | 'birthDate' | 'unknown'>('days');
  const [ageValue, setAgeValue] = useState('30');
  const [ageUnit, setAgeUnit] = useState<'days' | 'weeks' | 'months'>('days');
  const [ageBirthDate, setAgeBirthDate] = useState('');
  const [agePhaseId, setAgePhaseId] = useState('');

  // Quick Sexing & Split M/F modal state
  const [sexLot, setSexLot] = useState<LotItem | null>(null);
  const [sexM, setSexM] = useState(0);
  const [sexF, setSexF] = useState(0);

  // Stage Configuration modal state
  const [stageEditId, setStageEditId] = useState('');
  const [stageCode, setStageCode] = useState('');
  const [stageNameFr, setStageNameFr] = useState('');
  const [stageNameEn, setStageNameEn] = useState('');
  const [stageSortOrder, setStageSortOrder] = useState(1);
  const [stageMinAge, setStageMinAge] = useState(0);
  const [stageTargetAge, setStageTargetAge] = useState('');
  const [stageDefaultBldId, setStageDefaultBldId] = useState('');
  const [stageRestricted, setStageRestricted] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['lots-species', speciesCode, farmId],
    queryFn: async () => {
      const qs = new URLSearchParams({ species: speciesCode });
      if (farmId) qs.set('farmId', farmId);
      const res = await fetch(`/api/lots?${qs.toString()}`);
      if (!res.ok) throw new Error('Failed');
      return res.json() as Promise<{
        universes: Array<{
          id: string;
          code: string;
          name_fr: string;
          name_en: string;
          livingCount: number;
          maleCount: number;
          femaleCount: number;
          unknownSexCount: number;
          isolatedCount: number;
        }>;
        lots: LotItem[];
      }>;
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
      return res.ok ? (res.json() as Promise<{ buildings: BuildingMeta[] }>) : { buildings: [] };
    },
    enabled: !!session,
  });

  const { data: movementsData } = useQuery({
    queryKey: ['species-movements', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/movements?farmId=${farmId}` : '/api/movements');
      return res.ok ? (res.json() as Promise<{ movements: MovementItem[] }>) : { movements: [] };
    },
    enabled: !!session,
  });

  const { data: teamData } = useQuery({
    queryKey: ['team-members-species'],
    queryFn: async () => {
      const res = await fetch('/api/team/members');
      return res.ok ? res.json() : { members: [] };
    },
    enabled: !!session && (hasPermission('tasks.assign') || hasPermission('users.manage') || hasPermission('users.invite')),
  });

  const universe = data?.universes.find((u) => u.code === speciesCode);
  const allLots = data?.lots || [];
  const speciesMeta = ((catalogData?.species || []) as Array<Record<string, unknown>>).find(
    (s) => String(s.code) === speciesCode,
  );
  const phases = ((speciesMeta?.phases || []) as PhaseMeta[]).slice().sort((a, b) => a.sort_order - b.sort_order);
  const normalPhases = phases.filter((p) => !p.is_restricted);
  const restrictedPhases = phases.filter((p) => Boolean(p.is_restricted));

  const allBuildings = buildingsData?.buildings || [];
  const compatibleNormalBuildings = allBuildings.filter(
    (b) => !b.is_isolation && (b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(speciesCode)),
  );
  const compatibleIsolationBuildings = allBuildings.filter(
    (b) => b.is_isolation && (b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(speciesCode)),
  );
  const members = (teamData?.members || []) as Array<Record<string, unknown>>;

  const pendingMovements = (movementsData?.movements || []).filter(
    (m) => m.species_code === speciesCode && ['recommended', 'planned', 'in_progress'].includes(m.status),
  );

  const getLotAge = (lot: LotItem): number | null => lot.current_age_days ?? computeDynamicAgeDays(lot);

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ['lots-species'] });
    await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['species-movements'] });
    await queryClient.invalidateQueries({ queryKey: ['buildings'] });
    await queryClient.invalidateQueries({ queryKey: ['species-catalog'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
  }

  function openMigrateModal(lot: LotItem, preselectedPhase?: PhaseMeta) {
    setErr('');
    setMigLot(lot);
    setMigKind('full');
    setMigQty(lot.living_count);
    setMigSexM(lot.male_count);
    setMigSexF(0);
    setMigSexU(0);
    const otherLots = allLots.filter((l) => l.id !== lot.id && !l.is_isolated && l.living_count > 0);
    setMigMergeLotId(otherLots[0]?.id || '');

    const currentIdx = normalPhases.findIndex((p) => p.id === lot.lifecycle_phase_id);
    const targetPhase =
      preselectedPhase ||
      (currentIdx >= 0 && currentIdx + 1 < normalPhases.length
        ? normalPhases[currentIdx + 1]
        : normalPhases[0] || phases[0]);

    setMigPhaseId(targetPhase?.id || lot.lifecycle_phase_id || '');
    setMigBuildingId(
      targetPhase?.default_building_id ||
        lot.building_id ||
        compatibleNormalBuildings[0]?.id ||
        '',
    );
    setMigSubgroupName(
      `${lot.name} (${locale === 'fr' ? targetPhase?.name_fr || 'Transfert' : targetPhase?.name_en || 'Transfer'})`,
    );
    setMigMode(hasPermission('animals.move.confirm') ? 'confirm' : 'plan');
    setMigAssigneeId('');
    setMigNotes('');
    setMigAckRisk(false);
    setModal('migrate');
  }

  function openAgeModal(lot: LotItem) {
    setErr('');
    setAgeLot(lot);
    const dynAge = getLotAge(lot);
    if (lot.age_unknown) {
      setAgeMode('unknown');
      setAgeValue('30');
      setAgeBirthDate('');
    } else if (lot.birth_date) {
      setAgeMode('birthDate');
      setAgeBirthDate(String(lot.birth_date).slice(0, 10));
      setAgeValue(String(dynAge ?? 30));
    } else {
      setAgeMode('days');
      setAgeValue(String(dynAge ?? 30));
      setAgeBirthDate('');
    }
    setAgeUnit('days');
    setAgePhaseId(lot.lifecycle_phase_id || normalPhases[0]?.id || '');
    setModal('age');
  }

  function openSexModal(lot: LotItem) {
    setErr('');
    setSexLot(lot);
    setSexM(lot.male_count);
    setSexF(lot.female_count);
    setModal('sex');
  }

  function openStagesModal() {
    setErr('');
    setStageEditId('');
    setStageCode('');
    setStageNameFr('');
    setStageNameEn('');
    setStageSortOrder(phases.length + 1);
    setStageMinAge(0);
    setStageTargetAge('');
    setStageDefaultBldId(compatibleNormalBuildings[0]?.id || '');
    setStageRestricted(false);
    setModal('stages');
  }

  async function validateRecommendedMovement(mv: MovementItem) {
    const res = await fetch(`/api/movements/${mv.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        departedQty: mv.planned_qty,
        arrivedQty: mv.planned_qty,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(String(d.message || 'Erreur'));
      return;
    }
    toast.success(`${mv.planned_qty} ${locale === 'fr' ? 'animaux déplacés.' : 'animals moved.'}`);
    await refreshAll();
  }

  async function dismissRecommendedMovement(mv: MovementItem) {
    const res = await fetch(`/api/movements/${mv.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Ignoré depuis le parcours visuel' }),
    });
    if (res.ok) {
      toast.info(locale === 'fr' ? 'Recommandation ignorée.' : 'Movement dismissed.');
      await refreshAll();
    }
  }

  const mergeCompatibleLots = migLot
    ? allLots.filter((l) => l.id !== migLot.id && !l.is_isolated && l.living_count > 0)
    : [];
  const selectedMergeLot = mergeCompatibleLots.find((l) => l.id === migMergeLotId) || null;
  const mergeAgeGapDays = (() => {
    if (!migLot || !selectedMergeLot) return null;
    const a1 = getLotAge(migLot);
    const a2 = getLotAge(selectedMergeLot);
    if (a1 === null || a2 === null) return null;
    return Math.abs(a1 - a2);
  })();

  const sexSplitSum = migSexM + migSexF + migSexU;
  const migLotHasBioRisk = Boolean(
    migLot &&
      ((migLot.open_health_cases_count || 0) > 0 ||
        (migLot.withdrawal_until && new Date(migLot.withdrawal_until) > new Date())),
  );

  const effectiveMigQty = migLot
    ? migKind === 'full'
      ? migLot.living_count
      : migKind === 'sex'
        ? Math.min(Math.max(0, sexSplitSum), migLot.living_count)
        : migKind === 'merge'
          ? Math.min(Math.max(1, migQty), migLot.living_count)
          : Math.min(Math.max(1, migQty), migLot.living_count)
    : 0;

  async function submitMigration(e: React.FormEvent) {
    e.preventDefault();
    if (!migLot) return;
    setErr('');

    if (migKind === 'sex' && sexSplitSum <= 0) {
      setErr(locale === 'fr' ? 'Sélectionnez au moins 1 animal par sexe.' : 'Select at least 1 animal.');
      return;
    }
    if (migKind === 'merge' && !selectedMergeLot) {
      setErr(dict.brain.noCompatibleMergeLot);
      return;
    }

    const destBldId =
      migKind === 'merge'
        ? selectedMergeLot?.building_id || migLot.building_id || compatibleNormalBuildings[0]?.id
        : migBuildingId || migLot.building_id || compatibleNormalBuildings[0]?.id;

    if (!destBldId) {
      setErr(locale === 'fr' ? 'Choisissez un bâtiment de destination' : 'Select a destination building');
      return;
    }

    const plannedQty = Math.max(1, effectiveMigQty);
    const isSubgroup = (migKind === 'subgroup' || migKind === 'sex') && plannedQty < migLot.living_count;

    const mvRes = await fetch('/api/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceLotId: migLot.id,
        destinationBuildingId: destBldId,
        destinationPhaseId: migKind === 'merge' ? selectedMergeLot?.lifecycle_phase_id || null : migPhaseId || null,
        destinationLotId: migKind === 'merge' ? selectedMergeLot?.id || null : null,
        movementType: migKind === 'merge' ? 'transfer' : isSubgroup ? 'split' : 'phase_transition',
        plannedQty,
        assignedToUserId: migMode === 'plan' && migAssigneeId ? migAssigneeId : null,
        acknowledgeHealthRisk: migAckRisk,
        notes: migNotes || undefined,
      }),
    });
    const mvData = await mvRes.json();
    if (!mvRes.ok) {
      setErr(mvData.message || 'Erreur lors de la migration');
      return;
    }

    if (migMode === 'confirm' && hasPermission('animals.move.confirm') && mvData.id) {
      const confRes = await fetch(`/api/movements/${mvData.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departedQty: plannedQty,
          arrivedQty: plannedQty,
          sexSplit: migKind === 'sex' ? { maleQty: migSexM, femaleQty: migSexF, unknownSexQty: migSexU } : undefined,
          destinationSubgroupName: isSubgroup ? migSubgroupName : undefined,
          notes: migNotes || undefined,
        }),
      });
      const confData = await confRes.json();
      if (!confRes.ok) {
        setErr(confData.message || 'Déplacement créé mais non confirmé');
        await refreshAll();
        return;
      }
      toast.success(
        migKind === 'merge'
          ? `${plannedQty} ${locale === 'fr' ? 'animaux fusionnés.' : 'animals merged.'}`
          : `${plannedQty} ${locale === 'fr' ? 'animaux migrés avec succès.' : 'animals migrated successfully.'}`,
      );
    } else {
      toast.info(`${locale === 'fr' ? 'Migration planifiée pour' : 'Migration scheduled for'} ${plannedQty} animaux.`);
    }

    setModal(null);
    await refreshAll();
  }

  async function submitAgeUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!ageLot) return;
    setErr('');

    const factor = ageUnit === 'weeks' ? 7 : ageUnit === 'months' ? 30 : 1;
    const computedDays = ageMode === 'days' ? Math.max(0, Math.round(Number(ageValue || 0) * factor)) : null;

    const payload =
      ageMode === 'unknown'
        ? {
            ageUnknown: true,
            approximateAgeDays: null,
            birthDate: null,
            lifecyclePhaseId: agePhaseId || undefined,
            reason: 'Réglage âge : inconnu',
          }
        : ageMode === 'birthDate'
          ? {
              ageUnknown: false,
              birthDate: ageBirthDate || null,
              approximateAgeDays: null,
              lifecyclePhaseId: agePhaseId || undefined,
              reason: `Réglage date de naissance (${ageBirthDate})`,
            }
          : {
              ageUnknown: false,
              birthDate: null,
              approximateAgeDays: computedDays,
              lifecyclePhaseId: agePhaseId || undefined,
              reason: `Réglage âge estimé (${computedDays} j)`,
            };

    const res = await fetch(`/api/lots/${ageLot.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    toast.success(locale === 'fr' ? 'Âge, étape et calendrier vaccinal mis à jour.' : 'Age, stage, and vaccination plan updated.');
    await refreshAll();
  }

  async function submitSexing(e: React.FormEvent) {
    e.preventDefault();
    if (!sexLot) return;
    setErr('');
    const unknown = sexLot.living_count - sexM - sexF;
    if (unknown < 0) {
      setErr(locale === 'fr' ? 'La somme Mâles + Femelles dépasse l’effectif vivant.' : 'Males + Females exceeds living count.');
      return;
    }
    const res = await fetch(`/api/lots/${sexLot.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        maleCount: sexM,
        femaleCount: sexF,
        unknownSexCount: unknown,
        reason: 'Sexage rapide',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    toast.success(dict.brain.sexingUpdated);
    await refreshAll();
  }

  async function splitSexLotInTwo() {
    if (!sexLot || sexLot.male_count <= 0 || sexLot.female_count <= 0) return;
    setErr('');
    const res = await fetch(`/api/lots/${sexLot.id}/subgroups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subgroupName: `${sexLot.name} (Mâles)`,
        subgroupCode: `${sexLot.code}-M`,
        quantity: sexLot.male_count,
        sexSplit: { maleQty: sexLot.male_count, femaleQty: 0, unknownSexQty: 0 },
        destinationBuildingId: sexLot.building_id,
        lifecyclePhaseId: sexLot.lifecycle_phase_id,
        reason: 'Séparation Mâles / Femelles en 2 lots',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    toast.success(dict.brain.sexSplitDone);
    await refreshAll();
  }

  async function submitStageSave(e: React.FormEvent) {
    e.preventDefault();
    if (!speciesMeta?.id) return;
    setErr('');
    const res = await fetch('/api/lifecycle-phases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: stageEditId || undefined,
        speciesId: String(speciesMeta.id),
        code: stageCode || `stage_${stageSortOrder}_${Date.now().toString().slice(-3)}`,
        nameFr: stageNameFr,
        nameEn: stageNameEn || stageNameFr,
        sortOrder: Number(stageSortOrder),
        minAgeDays: Number(stageMinAge),
        targetAgeDays: stageTargetAge !== '' ? Number(stageTargetAge) : null,
        defaultBuildingId: stageDefaultBldId || null,
        isRestricted: stageRestricted,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    toast.success(locale === 'fr' ? 'Étape enregistrée.' : 'Lifecycle stage saved.');
    await refreshAll();
  }

  const renderLotCard = (lot: LotItem) => {
    const dynAge = getLotAge(lot);
    const wdLabel = formatWithdrawalCountdown(lot.withdrawal_until, locale);
    return (
      <Card key={lot.id} className="p-5 hover:shadow-[var(--shadow-2)] transition-shadow space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <SpeciesIcon species={speciesCode} withBadge className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-sand)] shrink-0">
                  {lot.code}
                </span>
                <h3 className="font-bold text-base truncate">{lot.name}</h3>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                {lot.building_name || dict.common.notSpecified} •{' '}
                {locale === 'fr' ? lot.phase_name_fr || '-' : lot.phase_name_en || '-'}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-2xl font-bold tabular-nums text-[var(--brand-forest)]">{lot.living_count}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{dict.livestock.livingCount}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <Badge tone="neutral">{dict.livestock.males}: {lot.male_count}</Badge>
          <Badge tone="neutral">{dict.livestock.females}: {lot.female_count}</Badge>
          <Badge tone="neutral">{dict.livestock.unknownSex}: {lot.unknown_sex_count}</Badge>
          <Badge tone="sand">{formatAgeLabel(dynAge, speciesCode, locale)}</Badge>
          {lot.is_ready_for_sale && (
            <Badge tone="success">
              <CheckCircle2 className="w-3 h-3" /> {dict.brain.readyForSaleBadge}
            </Badge>
          )}
          {lot.is_isolated && (
            <Badge tone="danger">
              <ShieldAlert className="w-3 h-3" /> {dict.livestock.isolated}
            </Badge>
          )}
          {wdLabel && <Badge tone="danger">{wdLabel}</Badge>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {!lot.is_isolated && hasPermission('animals.move.request') && (
              <Button size="sm" variant="outline" onClick={() => openMigrateModal(lot)}>
                <ArrowRightLeft className="w-3.5 h-3.5" /> {dict.livestock.migrateOrchestrate}
              </Button>
            )}
            {hasPermission('animals.update') && (
              <>
                <Button size="sm" variant="outline" onClick={() => openAgeModal(lot)}>
                  <CalendarClock className="w-3.5 h-3.5" /> {dict.livestock.adjustAge}
                </Button>
                <Button size="sm" variant="outline" onClick={() => openSexModal(lot)}>
                  <Users className="w-3.5 h-3.5" /> {dict.brain.quickSexing}
                </Button>
              </>
            )}
          </div>
          <Link
            href={`/animals/lots/${lot.id}`}
            className="text-xs font-semibold text-[var(--brand-primary)] inline-flex items-center gap-1 hover:underline"
          >
            {locale === 'fr' ? 'Gérer ce lot' : 'Manage lot'} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </Card>
    );
  };

  const isolatedLots = allLots.filter((l) => l.is_isolated);
  const isolatedCount = isolatedLots.reduce((s, l) => s + l.living_count, 0);
  const filteredLots = allLots.filter((lot) => {
    if (!phaseFilter) return true;
    if (phaseFilter === '__isolated__') return lot.is_isolated;
    return !lot.is_isolated && lot.lifecycle_phase_id === phaseFilter;
  });

  const knownPhaseIds = new Set(phases.map((p) => p.id));
  const unmatchedLots = allLots.filter(
    (l) => !l.is_isolated && (!l.lifecycle_phase_id || !knownPhaseIds.has(l.lifecycle_phase_id)),
  );

  const activeDestBld = allBuildings.find((b) => b.id === migBuildingId);
  const isSameBuilding = Boolean(migLot?.building_id && activeDestBld && migLot.building_id === activeDestBld.id);
  const projectedDestOcc = activeDestBld ? activeDestBld.occupancy + (isSameBuilding ? 0 : effectiveMigQty) : 0;

  const previewAgeInModal =
    ageMode === 'birthDate'
      ? computeDynamicAgeDays({ birth_date: ageBirthDate || null })
      : ageMode === 'days'
        ? Math.max(0, Math.round(Number(ageValue || 0) * (ageUnit === 'weeks' ? 7 : ageUnit === 'months' ? 30 : 1)))
        : null;
  const suggestedPhaseInModal = findRecommendedPhaseForAge(phases, previewAgeInModal);

  const renderPhaseStageCard = (ph: PhaseMeta, phLots: LotItem[], showArrow: boolean) => {
    const phAnimals = phLots.reduce((s, l) => s + l.living_count, 0);
    const stageBuildingIds = new Set<string>(
      [ph.default_building_id, ...phLots.map((l) => l.building_id)].filter(Boolean) as string[],
    );
    const stageBuildings = allBuildings.filter((b) => stageBuildingIds.has(b.id));
    const capacityTotal = stageBuildings.reduce((s, b) => s + Number(b.max_capacity || 0), 0);
    const buildingNames = stageBuildings.map((b) => b.name);
    const isDropHere = dropPhaseId === ph.id && dragLot && dragLot.lifecycle_phase_id !== ph.id;

    return (
      <div key={ph.id} className="relative flex flex-col">
        <Card
          onDragOver={(e) => {
            if (!dragLot || dragLot.lifecycle_phase_id === ph.id) return;
            e.preventDefault();
            setDropPhaseId(ph.id);
          }}
          onDragLeave={() => {
            if (dropPhaseId === ph.id) setDropPhaseId(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDropPhaseId(null);
            if (!dragLot || dragLot.lifecycle_phase_id === ph.id) return;
            openMigrateModal(dragLot, ph);
            setDragLot(null);
          }}
          className={`p-4 space-y-3 h-full flex flex-col transition-all ${
            ph.is_restricted ? 'border-[var(--brand-forest)] bg-[var(--bg-sand)]/30' : 'bg-[var(--bg-surface)]'
          } ${isDropHere ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--status-success-bg)]/35 scale-[1.01]' : ''}`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="text-[11px] font-bold rounded-full bg-[var(--brand-forest)] text-white px-2 py-0.5 tabular-nums shrink-0">
                {ph.sort_order}
              </span>
              <h2 className="font-bold text-sm text-[var(--brand-forest)] leading-snug">
                {locale === 'fr' ? ph.name_fr : ph.name_en}
              </h2>
              {Boolean(ph.is_restricted) && (
                <Badge tone="neutral" className="shrink-0">
                  <Lock className="w-3 h-3" /> {locale === 'fr' ? 'Protégée' : 'Protected'}
                </Badge>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                {ph.min_age_days} {ph.target_age_days ? `→ ${ph.target_age_days}` : '+'} {dict.livestock.days}
              </p>
              <Badge tone="sand" className="whitespace-nowrap shrink-0">
                {phAnimals} {dict.livestock.livingCount.toLowerCase()}
              </Badge>
            </div>
          </div>

          <LifecycleStageScene
            speciesCode={speciesCode}
            stageCode={ph.code}
            sortOrder={ph.sort_order}
            isRestricted={Boolean(ph.is_restricted)}
            animalCount={phAnimals}
            lotsCount={phLots.length}
            buildingNames={buildingNames}
            capacityTotal={capacityTotal}
            emptyLabel={locale === 'fr' ? 'Espace libre' : 'Open space'}
          />

          <div className="space-y-2.5 flex-1">
            {phLots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                {dict.common.none}
              </div>
            ) : (
              phLots
                .slice()
                .sort((a, b) => (getLotAge(b) ?? -1) - (getLotAge(a) ?? -1))
                .map((l) => {
                  const dynAge = getLotAge(l);
                  const minD = ph.min_age_days;
                  const targetD = ph.target_age_days;
                  const ready = dynAge !== null && targetD !== null && dynAge >= targetD;
                  const pct =
                    dynAge !== null && targetD !== null && targetD > minD
                      ? Math.min(100, Math.max(4, Math.round(((dynAge - minD) / (targetD - minD)) * 100)))
                      : null;
                  const wdLabel = formatWithdrawalCountdown(l.withdrawal_until, locale);

                  return (
                    <div
                      key={l.id}
                      draggable={hasPermission('animals.move.request') && !l.is_isolated}
                      onDragStart={() => setDragLot(l)}
                      onDragEnd={() => {
                        setDragLot(null);
                        setDropPhaseId(null);
                      }}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2 transition-shadow hover:shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          {hasPermission('animals.move.request') && !l.is_isolated && (
                            <GripVertical className="w-3.5 h-3.5 text-[var(--text-muted)] mt-1 shrink-0 cursor-grab" />
                          )}
                          <div className="min-w-0">
                            <Link
                              href={`/animals/lots/${l.id}`}
                              className="font-bold text-sm hover:text-[var(--brand-primary)] hover:underline block truncate"
                            >
                              <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--bg-sand)] mr-1.5">
                                {l.code}
                              </span>
                              {l.name}
                            </Link>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                              {l.building_name || dict.common.notSpecified} • M:{l.male_count} F:{l.female_count}
                            </p>
                          </div>
                        </div>
                        <span className="font-bold text-sm tabular-nums text-[var(--brand-forest)] shrink-0">
                          {l.living_count}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{formatAgeLabel(dynAge, speciesCode, locale)}</Badge>
                        {ready && (
                          <Badge tone="warning">
                            <Sparkles className="w-3 h-3" /> {dict.livestock.readyNow}
                          </Badge>
                        )}
                        {l.is_ready_for_sale && (
                          <Badge tone="success">
                            <CheckCircle2 className="w-3 h-3" /> {dict.brain.readyForSaleBadge}
                          </Badge>
                        )}
                        {wdLabel && <Badge tone="danger">{wdLabel}</Badge>}
                      </div>

                      {pct !== null && (
                        <div className="space-y-1">
                          <div className="h-1.5 rounded-full bg-[var(--bg-sand)] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${ready ? 'bg-[var(--status-warning)]' : 'bg-[var(--brand-primary)]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {!ready && dynAge !== null && targetD !== null && (
                            <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
                              {Math.max(0, targetD - dynAge)} {dict.livestock.daysRemaining}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {hasPermission('animals.move.request') && (
                          <Button size="sm" variant="outline" onClick={() => openMigrateModal(l)} className="text-xs min-h-[32px] px-2.5">
                            <ArrowRightLeft className="w-3 h-3" /> {locale === 'fr' ? 'Migrer' : 'Migrate'}
                          </Button>
                        )}
                        {hasPermission('animals.update') && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => openAgeModal(l)} className="text-xs min-h-[32px] px-2.5">
                              <CalendarClock className="w-3 h-3" /> {locale === 'fr' ? 'Âge' : 'Age'}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => openSexModal(l)} className="text-xs min-h-[32px] px-2.5">
                              <Users className="w-3 h-3" /> {locale === 'fr' ? 'Sexe' : 'Sex'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </Card>

        {showArrow && (
          <div className="hidden xl:flex items-center justify-center absolute -right-3 top-16 z-10 w-6 h-6 rounded-full bg-[var(--brand-primary)] text-white shadow-xs">
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        )}
      </div>
    );
  };

  return (
    <AppShell requiredPermission="animals.read">
      <div className="mb-4">
        <Link href="/animals" className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--brand-primary)] hover:underline">
          <ArrowLeft className="w-4 h-4" />
          {dict.livestock.title}
        </Link>
      </div>

      <PageHeader
        title={
          universe
            ? `${locale === 'fr' ? universe.name_fr : universe.name_en} (${universe.livingCount})`
            : speciesCode.toUpperCase()
        }
        subtitle={dict.livestock.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission('settings.manage') && (
              <Button variant="outline" size="sm" onClick={openStagesModal}>
                <Settings2 className="w-3.5 h-3.5" /> {dict.livestock.configureStages}
              </Button>
            )}
            <div className="inline-flex rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode('journey')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'journey' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" /> {dict.livestock.journeyView}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'board' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" /> {dict.livestock.phasesBoardView}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'cards' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> {dict.livestock.cardsView}
              </button>
            </div>
          </div>
        }
      />

      {/* Recommended & Pending Movements Banner */}
      {pendingMovements.length > 0 && (
        <Card className="p-4 mb-5 border-[var(--status-warning)] bg-[var(--status-warning-bg)]/45 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--status-warning-text)] flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5" />
              {dict.brain.recommendedMovements} ({pendingMovements.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingMovements.map((mv) => (
              <div
                key={mv.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={mv.status === 'recommended' ? 'warning' : 'sand'}>
                      {mv.status === 'recommended'
                        ? locale === 'fr' ? 'Recommandé' : 'Recommended'
                        : mv.status === 'in_progress'
                          ? locale === 'fr' ? 'En cours' : 'In progress'
                          : locale === 'fr' ? 'Planifié' : 'Planned'}
                    </Badge>
                    <strong className="truncate">{mv.source_lot_code} — {mv.source_lot_name}</strong>
                  </div>
                  <p className="text-[var(--text-muted)] mt-1">
                    {mv.planned_qty} {dict.livestock.livingCount.toLowerCase()} →{' '}
                    {locale === 'fr' ? mv.destination_phase_name_fr || mv.destination_building_name || '-' : mv.destination_phase_name_en || mv.destination_building_name || '-'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {hasPermission('animals.move.confirm') && (
                    <Button size="sm" onClick={() => void validateRecommendedMovement(mv)} className="min-h-[32px] px-2.5">
                      <Check className="w-3.5 h-3.5" /> {dict.brain.validateNow}
                    </Button>
                  )}
                  {hasPermission('animals.move.request') && (
                    <Button size="sm" variant="outline" onClick={() => void dismissRecommendedMovement(mv)} className="min-h-[32px] px-2">
                      <X className="w-3.5 h-3.5" /> {dict.brain.dismissMovement}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Interactive Lifecycle Phase Filter Strip */}
      {allLots.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          <button
            type="button"
            onClick={() => setPhaseFilter('')}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border cursor-pointer ${
              phaseFilter === ''
                ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {dict.livestock.allPhases} ({allLots.reduce((s, l) => s + l.living_count, 0)})
          </button>
          {phases.map((ph) => {
            const phLots = allLots.filter((l) => !l.is_isolated && l.lifecycle_phase_id === String(ph.id));
            const phCount = phLots.reduce((s, l) => s + l.living_count, 0);
            return (
              <button
                key={String(ph.id)}
                type="button"
                onClick={() => {
                  setPhaseFilter(String(ph.id));
                  setViewMode('cards');
                }}
                className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                  phaseFilter === String(ph.id)
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {Boolean(ph.is_restricted) && <Lock className="w-3 h-3" />}
                {locale === 'fr' ? String(ph.name_fr) : String(ph.name_en)} ({phCount})
              </button>
            );
          })}
          {isolatedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setPhaseFilter('__isolated__');
                setViewMode('cards');
              }}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                phaseFilter === '__isolated__'
                  ? 'bg-[var(--status-danger)] text-white border-[var(--status-danger)]'
                  : 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border-[var(--status-danger)]/40'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" /> {dict.livestock.isolated} ({isolatedCount})
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <SkeletonCards count={3} cols="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      ) : allLots.length === 0 && viewMode !== 'journey' ? (
        <EmptyState
          icon={<SpeciesIcon species={speciesCode} className="w-10 h-10" />}
          title={dict.common.noResults}
          description={dict.livestock.subtitle}
        />
      ) : viewMode === 'journey' ? (
        <div className="space-y-5" data-testid="lifecycle-journey-view">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            {hasPermission('animals.move.request') && <span>{dict.ux.dragHint}</span>}
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--brand-primary)]" /> {dict.livestock.healthy}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-warning)]" /> {dict.livestock.readyNow}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-danger)]" /> {dict.livestock.isolated} / {dict.livestock.restricted}
              </span>
            </div>
          </div>
          <div
            className={`grid gap-4 ${
              session?.role.code === 'employee'
                ? 'grid-cols-1'
                : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
            }`}
          >
            {normalPhases.map((ph, idx) => {
              const phLots = allLots.filter(
                (l) =>
                  !l.is_isolated &&
                  (l.lifecycle_phase_id === ph.id || (idx === 0 && unmatchedLots.some((u) => u.id === l.id))),
              );
              return renderPhaseStageCard(ph, phLots, session?.role.code !== 'employee' && idx < normalPhases.length - 1);
            })}
          </div>

          {(restrictedPhases.length > 0 || isolatedLots.length > 0 || compatibleIsolationBuildings.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {restrictedPhases.map((ph) => {
                const phLots = allLots.filter((l) => !l.is_isolated && l.lifecycle_phase_id === ph.id);
                return renderPhaseStageCard(ph, phLots, false);
              })}

              {(isolatedLots.length > 0 || compatibleIsolationBuildings.length > 0) && (
                <Card className="p-4 space-y-3 border-[var(--status-danger)] bg-[var(--status-danger-bg)]/25">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-sm text-[var(--status-danger-text)] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" /> {dict.livestock.quarantineZone}
                    </h2>
                    <Badge tone="danger" className="whitespace-nowrap shrink-0">
                      {isolatedCount} {dict.livestock.livingCount.toLowerCase()}
                    </Badge>
                  </div>
                  <LifecycleStageScene
                    speciesCode={speciesCode}
                    isQuarantine
                    animalCount={isolatedCount}
                    lotsCount={isolatedLots.length}
                    buildingNames={compatibleIsolationBuildings.map((b) => b.name)}
                    capacityTotal={compatibleIsolationBuildings.reduce((s, b) => s + Number(b.max_capacity || 0), 0)}
                    emptyLabel={locale === 'fr' ? 'Espace libre' : 'Open space'}
                  />
                  {isolatedLots.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] text-center py-2">{dict.common.none}</p>
                  ) : (
                    <div className="space-y-2">
                      {isolatedLots.map((l) => (
                        <Link
                          key={l.id}
                          href={`/animals/lots/${l.id}`}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 hover:shadow-xs"
                        >
                          <div>
                            <p className="font-semibold text-sm">
                              <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--bg-sand)] mr-1.5">
                                {l.code}
                              </span>
                              {l.name}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">{l.building_name || '-'}</p>
                          </div>
                          <span className="font-bold text-sm tabular-nums text-[var(--status-danger-text)]">
                            {l.living_count}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}
        </div>
      ) : viewMode === 'board' ? (
        <div
          className={`grid gap-4 ${
            session?.role.code === 'employee'
              ? 'grid-cols-1'
              : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
          }`}
        >
          {phases.map((ph, idx) => {
            const phLots = allLots.filter(
              (l) =>
                !l.is_isolated &&
                (l.lifecycle_phase_id === ph.id || (idx === 0 && unmatchedLots.some((u) => u.id === l.id))),
            );
            const phAnimals = phLots.reduce((s, l) => s + l.living_count, 0);
            return (
              <Card key={String(ph.id)} className="p-4 space-y-3 bg-[var(--bg-subtle)]/50">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <div>
                    <h2 className="font-bold text-sm text-[var(--brand-forest)] flex items-center gap-1.5">
                      {Boolean(ph.is_restricted) && <Lock className="w-3.5 h-3.5" />}
                      {locale === 'fr' ? String(ph.name_fr) : String(ph.name_en)}
                    </h2>
                    <p className="text-[11px] text-[var(--text-muted)]">{phLots.length} lot(s)</p>
                  </div>
                  <Badge tone="sand" className="whitespace-nowrap shrink-0">
                    {phAnimals} {dict.livestock.livingCount.toLowerCase()}
                  </Badge>
                </div>
                {phLots.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3 text-center">{dict.common.none}</p>
                ) : (
                  <div className="space-y-2">
                    {phLots.map((l) => (
                      <Link
                        key={l.id}
                        href={`/animals/lots/${l.id}`}
                        className="block rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 hover:shadow-xs transition-shadow"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-sand)]">
                            {l.code}
                          </span>
                          <span className="font-bold text-sm tabular-nums text-[var(--brand-forest)]">
                            {l.living_count}
                          </span>
                        </div>
                        <p className="font-semibold text-sm mt-1.5">{l.name}</p>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {l.building_name || dict.common.notSpecified} • {formatAgeLabel(getLotAge(l), speciesCode, locale)}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : filteredLots.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--text-muted)]">{dict.common.noResults}</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{filteredLots.map(renderLotCard)}</div>
      )}

      {/* Smart Migration, Sex-Split & Merge Orchestration Modal */}
      <Modal
        open={modal === 'migrate'}
        onOpenChange={(o) => !o && setModal(null)}
        title={dict.livestock.migrateOrchestrate}
      >
        {migLot && (
          <form onSubmit={submitMigration} className="space-y-4">
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}

            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-sm">
              <p className="font-bold">{migLot.code} — {migLot.name}</p>
              <p className="text-xs text-[var(--text-muted)]">
                {migLot.living_count} {dict.livestock.livingCount.toLowerCase()} (M:{migLot.male_count} • F:{migLot.female_count} • ?:{migLot.unknown_sex_count}) •{' '}
                {formatAgeLabel(getLotAge(migLot), speciesCode, locale)}
              </p>
            </div>

            {/* Biosecurity warning if open cases or withdrawal */}
            {migLotHasBioRisk && (
              <div className="rounded-xl border border-[var(--status-danger)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger-text)] space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {dict.brain.biosecurityAlert}
                </p>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={migAckRisk}
                    onChange={(e) => setMigAckRisk(e.target.checked)}
                    className="h-4 w-4 accent-[var(--status-danger)]"
                  />
                  <span>{dict.brain.acknowledgeHealthRisk}</span>
                </label>
              </div>
            )}

            {/* 4 Intelligent Migration Modes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'full', label: dict.brain.migrationModes.full },
                  { id: 'subgroup', label: dict.brain.migrationModes.subgroup },
                  { id: 'sex', label: dict.brain.migrationModes.sex },
                  { id: 'merge', label: dict.brain.migrationModes.merge },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setMigKind(mode.id);
                    if (mode.id === 'full') setMigQty(migLot.living_count);
                    if (mode.id === 'subgroup') setMigQty(Math.max(1, Math.floor(migLot.living_count / 2)));
                    if (mode.id === 'sex') {
                      setMigSexM(migLot.male_count);
                      setMigSexF(0);
                      setMigSexU(0);
                    }
                    if (mode.id === 'merge') setMigQty(migLot.living_count);
                  }}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer px-2 ${
                    migKind === mode.id
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {migKind === 'subgroup' && migLot.living_count > 1 && (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="flex justify-between text-xs font-semibold">
                  <span>{dict.livestock.sourceRemaining}: {migLot.living_count - effectiveMigQty}</span>
                  <span className="text-[var(--brand-primary)]">{dict.livestock.newSubgroupQty}: {effectiveMigQty}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={migLot.living_count - 1}
                  value={effectiveMigQty}
                  onChange={(e) => setMigQty(Number(e.target.value))}
                  className="w-full accent-[var(--brand-primary)]"
                />
                <Field label={dict.livestock.lotName} required>
                  <Input required value={migSubgroupName} onChange={(e) => setMigSubgroupName(e.target.value)} />
                </Field>
              </div>
            )}

            {migKind === 'sex' && (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={migLot.male_count === 0}
                    onClick={() => {
                      setMigSexM(migLot.male_count);
                      setMigSexF(0);
                      setMigSexU(0);
                      setMigSubgroupName(`${migLot.name} (Mâles)`);
                    }}
                  >
                    {dict.brain.moveAllMales} ({migLot.male_count})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={migLot.female_count === 0}
                    onClick={() => {
                      setMigSexM(0);
                      setMigSexF(migLot.female_count);
                      setMigSexU(0);
                      setMigSubgroupName(`${migLot.name} (Femelles)`);
                    }}
                  >
                    {dict.brain.moveAllFemales} ({migLot.female_count})
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Field label={`${dict.livestock.males} (/${migLot.male_count})`}>
                    <Input
                      type="number"
                      min={0}
                      max={migLot.male_count}
                      value={migSexM}
                      onChange={(e) => setMigSexM(Math.min(migLot.male_count, Math.max(0, Number(e.target.value))))}
                    />
                  </Field>
                  <Field label={`${dict.livestock.females} (/${migLot.female_count})`}>
                    <Input
                      type="number"
                      min={0}
                      max={migLot.female_count}
                      value={migSexF}
                      onChange={(e) => setMigSexF(Math.min(migLot.female_count, Math.max(0, Number(e.target.value))))}
                    />
                  </Field>
                  <Field label={`${dict.livestock.unknownSex} (/${migLot.unknown_sex_count})`}>
                    <Input
                      type="number"
                      min={0}
                      max={migLot.unknown_sex_count}
                      value={migSexU}
                      onChange={(e) => setMigSexU(Math.min(migLot.unknown_sex_count, Math.max(0, Number(e.target.value))))}
                    />
                  </Field>
                </div>
                {sexSplitSum < migLot.living_count && (
                  <Field label={dict.livestock.lotName} required>
                    <Input required value={migSubgroupName} onChange={(e) => setMigSubgroupName(e.target.value)} />
                  </Field>
                )}
              </div>
            )}

            {migKind === 'merge' ? (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                {mergeCompatibleLots.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">{dict.brain.noCompatibleMergeLot}</p>
                ) : (
                  <>
                    <Field label={dict.brain.mergeTargetLot} required>
                      <Select value={migMergeLotId} onChange={(e) => setMigMergeLotId(e.target.value)}>
                        {mergeCompatibleLots.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.code} — {l.name} ({l.living_count} • {formatAgeLabel(getLotAge(l), speciesCode, locale)})
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={dict.livestock.livingCount} required>
                      <Input
                        type="number"
                        min={1}
                        max={migLot.living_count}
                        value={migQty}
                        onChange={(e) => setMigQty(Math.min(migLot.living_count, Math.max(1, Number(e.target.value))))}
                      />
                    </Field>
                    {mergeAgeGapDays !== null && mergeAgeGapDays > 14 && (
                      <div className="rounded-lg bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] p-2.5 text-xs flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{dict.brain.mergeAgeWarning} ({mergeAgeGapDays} {dict.livestock.days}).</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label={dict.livestock.targetPhase} required>
                    <Select
                      value={migPhaseId}
                      onChange={(e) => {
                        const pId = e.target.value;
                        setMigPhaseId(pId);
                        const ph = phases.find((p) => p.id === pId);
                        if (ph?.default_building_id) setMigBuildingId(ph.default_building_id);
                      }}
                    >
                      {phases.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sort_order}. {locale === 'fr' ? p.name_fr : p.name_en}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={dict.livestock.building} required>
                    <Select value={migBuildingId} onChange={(e) => setMigBuildingId(e.target.value)} required>
                      {compatibleNormalBuildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.occupancy}/{b.max_capacity})
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                {activeDestBld && (
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs space-y-2">
                    <p className="font-bold text-[var(--brand-forest)]">{dict.guide.beforeAfterTitle}</p>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                        <p className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">{dict.guide.beforeLabel}</p>
                        <p className="font-bold truncate">{migLot.code}</p>
                        <p className="tabular-nums text-[var(--text-muted)]">
                          {migLot.living_count} →{' '}
                          <strong className="text-[var(--text-primary)]">
                            {migKind === 'full' ? 0 : Math.max(0, migLot.living_count - effectiveMigQty)}
                          </strong>
                        </p>
                      </div>
                      <div className="flex flex-col items-center text-[var(--brand-primary)] font-bold">
                        <span className="text-[11px] tabular-nums">{effectiveMigQty}</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                        <p className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">{dict.guide.afterLabel}</p>
                        <p className="font-bold truncate">{activeDestBld.name}</p>
                        <p className={projectedDestOcc > activeDestBld.max_capacity ? 'text-[var(--status-danger-text)] font-bold tabular-nums' : 'text-[var(--brand-forest)] font-bold tabular-nums'}>
                          {activeDestBld.occupancy} → {projectedDestOcc} / {activeDestBld.max_capacity}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-2">
              {hasPermission('animals.move.confirm') && (
                <button
                  type="button"
                  onClick={() => setMigMode('confirm')}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer px-3 ${
                    migMode === 'confirm' ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]' : 'bg-[var(--bg-canvas)]'
                  }`}
                >
                  {dict.livestock.confirmNow}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMigMode('plan')}
                className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer px-3 ${
                  migMode === 'plan' ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]' : 'bg-[var(--bg-canvas)]'
                }`}
              >
                {dict.livestock.assignWorkerTask}
              </button>
            </div>

            {migMode === 'plan' && members.length > 0 && (
              <Field label={dict.livestock.assignWorkerTask}>
                <Select value={migAssigneeId} onChange={(e) => setMigAssigneeId(e.target.value)}>
                  <option value="">{dict.common.optional}</option>
                  {members.map((m) => (
                    <option key={String(m.user_id)} value={String(m.user_id)}>
                      {String(m.full_name)} {m.username ? `(@${String(m.username)})` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <Field label={dict.common.notes}>
              <Input value={migNotes} onChange={(e) => setMigNotes(e.target.value)} placeholder="Motif ou consigne..." />
            </Field>

            <div className="sticky bottom-0 bg-[var(--bg-surface)] pt-3 pb-1 border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.confirm}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Age Adjustment Modal */}
      <Modal
        open={modal === 'age'}
        onOpenChange={(o) => !o && setModal(null)}
        title={dict.livestock.adjustAge}
      >
        {ageLot && (
          <form onSubmit={submitAgeUpdate} className="space-y-4">
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">{ageLot.code} — {ageLot.name}</p>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'days', label: dict.livestock.ageModeDays },
                  { id: 'birthDate', label: dict.livestock.ageModeBirthDate },
                  { id: 'unknown', label: dict.livestock.ageModeUnknown },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAgeMode(m.id)}
                  className={`min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer px-2 ${
                    ageMode === m.id ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]' : 'bg-[var(--bg-canvas)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {ageMode === 'days' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={dict.livestock.age} required>
                  <Input
                    type="number"
                    min={0}
                    required
                    value={ageValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAgeValue(val);
                      const factor = ageUnit === 'weeks' ? 7 : ageUnit === 'months' ? 30 : 1;
                      const sug = findRecommendedPhaseForAge(phases, Math.round(Number(val || 0) * factor));
                      if (sug) setAgePhaseId(sug.id);
                    }}
                  />
                </Field>
                <Field label={locale === 'fr' ? 'Unité' : 'Unit'}>
                  <Select
                    value={ageUnit}
                    onChange={(e) => {
                      const u = e.target.value as 'days' | 'weeks' | 'months';
                      setAgeUnit(u);
                      const factor = u === 'weeks' ? 7 : u === 'months' ? 30 : 1;
                      const sug = findRecommendedPhaseForAge(phases, Math.round(Number(ageValue || 0) * factor));
                      if (sug) setAgePhaseId(sug.id);
                    }}
                  >
                    <option value="days">{dict.livestock.ageUnitDays}</option>
                    <option value="weeks">{dict.livestock.ageUnitWeeks}</option>
                    <option value="months">{dict.livestock.ageUnitMonths}</option>
                  </Select>
                </Field>
              </div>
            )}

            {ageMode === 'birthDate' && (
              <Field label={dict.livestock.birthDate} required>
                <Input
                  type="date"
                  required
                  value={ageBirthDate}
                  onChange={(e) => {
                    setAgeBirthDate(e.target.value);
                    const d = computeDynamicAgeDays({ birth_date: e.target.value });
                    const sug = findRecommendedPhaseForAge(phases, d);
                    if (sug) setAgePhaseId(sug.id);
                  }}
                />
              </Field>
            )}

            {ageMode === 'unknown' && (
              <p className="text-xs text-[var(--text-muted)] rounded-xl bg-[var(--bg-canvas)] p-2.5">
                {dict.brain.ageUnknownPlanHint}
              </p>
            )}

            <Field
              label={dict.livestock.phase}
              hint={
                suggestedPhaseInModal
                  ? `${locale === 'fr' ? 'Étape suggérée selon l’âge' : 'Suggested stage for age'} : ${
                      locale === 'fr' ? suggestedPhaseInModal.name_fr : suggestedPhaseInModal.name_en
                    }`
                  : undefined
              }
            >
              <Select value={agePhaseId} onChange={(e) => setAgePhaseId(e.target.value)}>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {locale === 'fr' ? p.name_fr : p.name_en} ({p.min_age_days}+ j)
                  </option>
                ))}
              </Select>
            </Field>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.save}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Sexing & 1-Click Split M / F Modal */}
      <Modal
        open={modal === 'sex'}
        onOpenChange={(o) => !o && setModal(null)}
        title={dict.brain.quickSexing}
      >
        {sexLot && (
          <form onSubmit={submitSexing} className="space-y-4">
            {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
            <p className="text-sm font-bold">
              {sexLot.code} — {sexLot.name} ({sexLot.living_count} {dict.livestock.livingCount.toLowerCase()})
            </p>
            <div className="grid grid-cols-3 gap-3">
              <Field label={dict.livestock.males}>
                <Input
                  type="number"
                  min={0}
                  max={sexLot.living_count}
                  value={sexM}
                  onChange={(e) => {
                    const m = Math.min(sexLot.living_count, Math.max(0, Number(e.target.value)));
                    setSexM(m);
                    if (m + sexF > sexLot.living_count) setSexF(sexLot.living_count - m);
                  }}
                />
              </Field>
              <Field label={dict.livestock.females}>
                <Input
                  type="number"
                  min={0}
                  max={sexLot.living_count}
                  value={sexF}
                  onChange={(e) => {
                    const f = Math.min(sexLot.living_count, Math.max(0, Number(e.target.value)));
                    setSexF(f);
                    if (sexM + f > sexLot.living_count) setSexM(sexLot.living_count - f);
                  }}
                />
              </Field>
              <Field label={dict.livestock.unknownSex}>
                <Input readOnly value={Math.max(0, sexLot.living_count - sexM - sexF)} className="bg-[var(--bg-subtle)]" />
              </Field>
            </div>

            {sexLot.male_count > 0 && sexLot.female_count > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {sexLot.male_count} M / {sexLot.female_count} F
                </span>
                <Button type="button" size="sm" variant="secondary" onClick={() => void splitSexLotInTwo()}>
                  <Users className="w-3.5 h-3.5" /> {dict.brain.splitBySexAction}
                </Button>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.save}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Configure Stages & Protected ("Secret") Stage Modal */}
      <Modal
        open={modal === 'stages'}
        onOpenChange={(o) => !o && setModal(null)}
        title={dict.livestock.configureStages}
      >
        <div className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {phases.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold">{p.sort_order}.</span>
                  <span className="font-semibold truncate">{locale === 'fr' ? p.name_fr : p.name_en}</span>
                  <span className="text-[var(--text-muted)]">({p.min_age_days}–{p.target_age_days ?? '∞'} j)</span>
                  {Boolean(p.is_restricted) && <Badge tone="neutral"><Lock className="w-3 h-3" /></Badge>}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setStageEditId(p.id);
                    setStageCode(p.code);
                    setStageNameFr(p.name_fr);
                    setStageNameEn(p.name_en);
                    setStageSortOrder(p.sort_order);
                    setStageMinAge(p.min_age_days);
                    setStageTargetAge(p.target_age_days !== null ? String(p.target_age_days) : '');
                    setStageDefaultBldId(p.default_building_id || '');
                    setStageRestricted(Boolean(p.is_restricted));
                  }}
                >
                  {dict.common.edit}
                </Button>
              </div>
            ))}
          </div>

          <form onSubmit={submitStageSave} className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nom (FR)" required>
                <Input required value={stageNameFr} onChange={(e) => setStageNameFr(e.target.value)} placeholder="Ex : Reproducteurs d’élite" />
              </Field>
              <Field label="Nom (EN)">
                <Input value={stageNameEn} onChange={(e) => setStageNameEn(e.target.value)} placeholder="Ex : Elite Breeders" />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Ordre" required>
                <Input type="number" min={1} required value={stageSortOrder} onChange={(e) => setStageSortOrder(Number(e.target.value))} />
              </Field>
              <Field label="Âge min (j)" required>
                <Input type="number" min={0} required value={stageMinAge} onChange={(e) => setStageMinAge(Number(e.target.value))} />
              </Field>
              <Field label="Âge passage (j)">
                <Input type="number" min={0} value={stageTargetAge} onChange={(e) => setStageTargetAge(e.target.value)} />
              </Field>
            </div>
            <Field label={dict.livestock.building}>
              <Select value={stageDefaultBldId} onChange={(e) => setStageDefaultBldId(e.target.value)}>
                <option value="">{dict.common.none}</option>
                {compatibleNormalBuildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={stageRestricted}
                onChange={(e) => setStageRestricted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--brand-forest)]"
              />
              <span className="text-xs">
                <strong className="block text-[var(--brand-forest)]">{dict.livestock.restrictedStage}</strong>
                <span className="text-[var(--text-muted)]">{dict.livestock.restrictedStageHint}</span>
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
              <Button type="submit">{dict.common.save}</Button>
            </div>
          </form>
        </div>
      </Modal>
    </AppShell>
  );
}
