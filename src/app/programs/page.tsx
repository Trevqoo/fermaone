'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Copy, GitBranch, Package, Pause, Play, Plus, ShieldAlert, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';

interface StarterTemplate {
  key: string;
  speciesCode: string;
  category: 'feeding' | 'health' | 'routine';
  nameFr: string;
  nameEn: string;
  qtyPerAnimal: string;
  unit: string;
  frequency: 'once' | 'daily' | 'weekly';
  horizonDays: number;
  reminderOffsets: string;
  instructionsFr: string;
  instructionsEn: string;
}

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: 'pig-feed',
    speciesCode: 'pig',
    category: 'feeding',
    nameFr: 'Ration quotidienne Porcs (modèle)',
    nameEn: 'Daily Pig Feed Ration (template)',
    qtyPerAnimal: '1.5',
    unit: 'kg',
    frequency: 'daily',
    horizonDays: 7,
    reminderOffsets: '0,1',
    instructionsFr: "Vérifier l'aliment porc indiqué.\nNettoyer les auges.\nDistribuer la ration matin et soir.\nSaisir la quantité réelle.",
    instructionsEn: 'Verify pig feed.\nClean troughs.\nDistribute morning and evening.\nRecord actual quantity.',
  },
  {
    key: 'poultry-feed',
    speciesCode: 'poultry',
    category: 'feeding',
    nameFr: 'Ration quotidienne Volailles (modèle)',
    nameEn: 'Daily Poultry Feed Ration (template)',
    qtyPerAnimal: '0.12',
    unit: 'kg',
    frequency: 'daily',
    horizonDays: 7,
    reminderOffsets: '0',
    instructionsFr: "Contrôler les mangeoires et abreuvoirs.\nDistribuer l'aliment volaille.\nSignaler toute baisse d'appétit.",
    instructionsEn: 'Check feeders and drinkers.\nDistribute poultry feed.\nReport low appetite.',
  },
  {
    key: 'cattle-check',
    speciesCode: 'cattle',
    category: 'routine',
    nameFr: 'Contrôle hebdomadaire Bovins (modèle)',
    nameEn: 'Weekly Cattle Checkup (template)',
    qtyPerAnimal: '',
    unit: 'kg',
    frequency: 'weekly',
    horizonDays: 28,
    reminderOffsets: '0,1',
    instructionsFr: "Vérifier l'état corporel et les sabots.\nContrôler l'abreuvement.\nSignaler tout animal isolé.",
    instructionsEn: 'Check body condition and hooves.\nCheck water availability.\nFlag any isolated animal.',
  },
  {
    key: 'pig-health',
    speciesCode: 'pig',
    category: 'health',
    nameFr: 'Contrôle sanitaire / vaccin [Modèle à valider véto]',
    nameEn: 'Health / vaccine check [Vet approval required]',
    qtyPerAnimal: '',
    unit: 'dose',
    frequency: 'once',
    horizonDays: 1,
    reminderOffsets: '0,1,3',
    instructionsFr: "Vérifier la validation vétérinaire avant soin.\nPréparer les doses pour le lot ciblé.\nConfirmer le nombre exact d'animaux traités.",
    instructionsEn: 'Confirm vet approval before treatment.\nPrepare doses for the target lot.\nConfirm exact count treated.',
  },
  {
    key: 'pig-fattening',
    speciesCode: 'pig',
    category: 'feeding',
    nameFr: 'Programme Engraissement & Pesée (modèle)',
    nameEn: 'Fattening & Weigh-in Program (template)',
    qtyPerAnimal: '2.2',
    unit: 'kg',
    frequency: 'daily',
    horizonDays: 14,
    reminderOffsets: '0,1,3',
    instructionsFr: "Distribuer la ration d'engraissement en 2 passages.\nContrôler l'abreuvement.\nEffectuer une pesée échantillon chaque semaine.",
    instructionsEn: 'Distribute fattening ration twice daily.\nVerify fresh water.\nRecord sample weighing weekly.',
  },
];

export default function ProgramsPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['programs'],
    queryFn: async () => {
      const res = await fetch('/api/programs');
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    enabled: !!session,
  });

  const { data: catalog } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  const { data: lotsData } = useQuery({
    queryKey: ['lots-overview'],
    queryFn: async () => (await fetch('/api/lots')).json(),
    enabled: !!session,
  });

  const { data: teamData } = useQuery({
    queryKey: ['team-members'],
    queryFn: async () => {
      const res = await fetch('/api/team/members');
      return res.ok ? res.json() : { members: [] };
    },
    enabled: !!session && (hasPermission('tasks.assign') || hasPermission('users.manage') || hasPermission('users.invite')),
  });

  const { data: invData } = useQuery({
    queryKey: ['inventory-products-list'],
    queryFn: async () => {
      const res = await fetch('/api/inventory/products');
      return res.ok ? res.json() : { products: [] };
    },
    enabled: !!session,
  });

  const [speciesFilter, setSpeciesFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'' | 'feeding' | 'health' | 'routine'>('');
  const [showStarters, setShowStarters] = useState(true);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [speciesId, setSpeciesId] = useState('');
  const [category, setCategory] = useState<'feeding' | 'health' | 'routine'>('feeding');
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<'once' | 'daily' | 'weekly'>('daily');
  const [horizonDays, setHorizonDays] = useState(5);
  const [qtyPerAnimal, setQtyPerAnimal] = useState('1.5');
  const [unit, setUnit] = useState('kg');
  const [productId, setProductId] = useState('');
  const [instructionsText, setInstructionsText] = useState(
    "Vérifier l'aliment indiqué.\nDistribuer dans les auges propres.\nSaisir la quantité réellement donnée.",
  );
  const [assigneeId, setAssigneeId] = useState('');
  const [reminderOffsets, setReminderOffsets] = useState('0,1');
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [requiresPhoto, setRequiresPhoto] = useState(false);

  const [assignModal, setAssignModal] = useState<Record<string, unknown> | null>(null);
  const [selectedAssignLotIds, setSelectedAssignLotIds] = useState<string[]>([]);
  const [assignResult, setAssignResult] = useState('');
  const [versionModal, setVersionModal] = useState<Record<string, unknown> | null>(null);
  const [impactPreview, setImpactPreview] = useState<{ futureTasksCount: number; preservedCompletedCount: number } | null>(null);
  const [newSummary, setNewSummary] = useState('Ajustement de la ration');
  const [newInstructions, setNewInstructions] = useState('');
  const [err, setErr] = useState('');

  const speciesList = (catalog?.species || []) as Array<Record<string, unknown>>;
  const effectiveSpeciesId = speciesId || String(speciesList[0]?.id || '');
  const selectedSpecies = speciesList.find((s) => String(s.id) === effectiveSpeciesId);
  const selectedSpeciesCode = String(selectedSpecies?.code || '');
  const assignments = (data?.assignments || []) as Array<Record<string, unknown>>;

  const wizardCompatibleProducts = ((invData?.products || []) as Array<Record<string, unknown>>).filter((pr) => {
    const pCat = String(pr.category);
    if (category === 'feeding' && pCat !== 'feed') return false;
    if (category === 'health' && !['vaccine', 'veterinary'].includes(pCat)) return false;
    if (category === 'routine' && !['supplies', 'equipment'].includes(pCat)) return false;
    const targets = Array.isArray(pr.target_species_codes) ? (pr.target_species_codes as string[]) : [];
    return targets.length === 0 || (selectedSpeciesCode && targets.includes(selectedSpeciesCode));
  });

  const assignCompatibleLots = assignModal
    ? ((lotsData?.lots || []) as Array<Record<string, unknown>>).filter(
        (l) => String(l.species_id) === String(assignModal.species_id),
      )
    : [];

  const assignedLotIdsForModal = assignModal
    ? new Set(
        assignments
          .filter((a) => String(a.program_template_id) === String(assignModal.id) && a.status === 'active')
          .map((a) => String(a.lot_id)),
      )
    : new Set<string>();

  const filteredTemplates = ((data?.templates || []) as Array<Record<string, unknown>>).filter((p) => {
    if (speciesFilter && String(p.species_code) !== speciesFilter) return false;
    if (categoryFilter && String(p.category) !== categoryFilter) return false;
    return true;
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['programs'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
  }

  function openStarterTemplate(tpl: StarterTemplate) {
    const sp = speciesList.find((s) => String(s.code) === tpl.speciesCode);
    setErr('');
    setSpeciesId(sp ? String(sp.id) : '');
    setCategory(tpl.category);
    setName(locale === 'fr' ? tpl.nameFr : tpl.nameEn);
    setFrequency(tpl.frequency);
    setHorizonDays(tpl.horizonDays);
    setQtyPerAnimal(tpl.qtyPerAnimal);
    setUnit(tpl.unit);
    setProductId('');
    setReminderOffsets(tpl.reminderOffsets);
    setInstructionsText(locale === 'fr' ? tpl.instructionsFr : tpl.instructionsEn);
    setStep(2);
    setWizardOpen(true);
  }

  function openAssignModal(prog: Record<string, unknown>) {
    setAssignModal(prog);
    setAssignResult('');
    setErr('');
    const compat = ((lotsData?.lots || []) as Array<Record<string, unknown>>).filter(
      (l) => String(l.species_id) === String(prog.species_id),
    );
    const activeIds = new Set(
      assignments
        .filter((a) => String(a.program_template_id) === String(prog.id) && a.status === 'active')
        .map((a) => String(a.lot_id)),
    );
    const unassigned = compat.filter((l) => !activeIds.has(String(l.id))).map((l) => String(l.id));
    setSelectedAssignLotIds(unassigned.length > 0 ? [unassigned[0]] : compat[0] ? [String(compat[0].id)] : []);
  }

  async function submitWizard() {
    setErr('');
    const taskType = category === 'feeding' ? 'feeding' : category === 'health' ? 'health' : 'checkup';
    const res = await fetch('/api/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: session?.activeFarmId || null,
        category,
        speciesId: effectiveSpeciesId,
        name,
        rules: {
          activity: category,
          taskType,
          title: name,
          instructions: instructionsText.split('\n').map((s) => s.trim()).filter(Boolean),
          productId: productId || null,
          quantityPerAnimal: category === 'feeding' && qtyPerAnimal ? Number(qtyPerAnimal) : null,
          unit,
          frequency,
          horizonDays: Number(horizonDays),
          defaultAssigneeUserId: assigneeId || null,
          reminderOffsetsDays: reminderOffsets.split(',').map((n) => Number(n.trim())).filter((n) => !Number.isNaN(n)),
          requiresApproval,
          requiresPhoto,
          requiresQuantity: category === 'feeding',
        },
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setWizardOpen(false);
    setStep(1);
    setName('');
    setProductId('');
    await refresh();
  }

  async function openVersionModal(prog: Record<string, unknown>) {
    setVersionModal(prog);
    setErr('');
    const rules = (prog.rules_json || {}) as Record<string, unknown>;
    setNewInstructions(Array.isArray(rules.instructions) ? rules.instructions.join('\n') : '');
    const res = await fetch(`/api/programs/${prog.id}/versions/preview`);
    if (res.ok) setImpactPreview(await res.json());
  }

  async function submitNewVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!versionModal) return;
    const oldRules = (versionModal.rules_json || {}) as Record<string, unknown>;
    const res = await fetch(`/api/programs/${versionModal.id}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        changeSummary: newSummary,
        rules: {
          ...oldRules,
          instructions: newInstructions.split('\n').map((s) => s.trim()).filter(Boolean),
        },
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setVersionModal(null);
    await refresh();
  }

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModal) return;
    setErr('');
    setAssignResult('');
    if (selectedAssignLotIds.length === 0) {
      setErr(dict.programs.noCompatibleLots);
      return;
    }

    let totalTasks = 0;
    for (const lotId of selectedAssignLotIds) {
      const res = await fetch(`/api/programs/${assignModal.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lotId }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur');
        return;
      }
      totalTasks += Number(d.createdTasks || 0);
    }

    setAssignResult(`${selectedAssignLotIds.length} lot(s) mis à jour • ${totalTasks} tâches générées.`);
    await refresh();
  }

  const wizardStepLabels = [
    dict.programs.wizardSteps.s1,
    dict.programs.wizardSteps.s2,
    dict.programs.wizardSteps.s3,
    dict.programs.wizardSteps.s4,
    dict.programs.wizardSteps.s5,
    dict.programs.wizardSteps.s6,
    dict.programs.wizardSteps.s7,
    dict.programs.wizardSteps.s8,
    dict.programs.wizardSteps.s9,
  ];

  const categoryLabel = (cat: string) =>
    cat === 'feeding'
      ? dict.programs.feedingCategory
      : cat === 'health'
        ? dict.programs.healthCategory
        : dict.programs.routineCategory;

  const categoryTone = (cat: string): 'success' | 'danger' | 'sand' =>
    cat === 'feeding' ? 'success' : cat === 'health' ? 'danger' : 'sand';

  const statusLabel = (st: string) =>
    st === 'active' ? dict.programs.active : st === 'paused' ? dict.programs.paused : dict.programs.archived;

  return (
    <AppShell requiredPermission="programs.manage">
      <PageHeader
        title={dict.programs.title}
        subtitle={dict.programs.subtitle}
        actions={
          <Button onClick={() => { setStep(1); setErr(''); setProductId(''); setWizardOpen(true); }} data-testid="create-program-btn">
            <Plus className="w-4 h-4" /> {dict.programs.createProgram}
          </Button>
        }
      />

      {/* 3-Step Visual Beginner Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
        {[
          { step: dict.guide.programsGuideStep1, bg: 'bg-[var(--bg-surface)]' },
          { step: dict.guide.programsGuideStep2, bg: 'bg-[var(--bg-surface)]' },
          { step: dict.guide.programsGuideStep3, bg: 'bg-[var(--status-success-bg)]/50 border-[var(--brand-primary)]/30' },
        ].map((item) => (
          <div
            key={item.step}
            className={`rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs font-semibold text-[var(--brand-forest)] ${item.bg}`}
          >
            {item.step}
          </div>
        ))}
      </div>

      <div className="mb-4 rounded-xl bg-[var(--bg-sand)]/60 px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
        <span>{dict.programs.historyPreservedNote}</span>
        <button
          type="button"
          onClick={() => setShowStarters((s) => !s)}
          className="font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
        >
          {dict.programs.starterLibrary} {showStarters ? '▲' : '▼'}
        </button>
      </div>

      {/* Reusable Starter Templates Library — filtered strictly to active farm species */}
      {showStarters && (() => {
        const activeSpeciesCodes = new Set(speciesList.map((s) => String(s.code)));
        const matchingStarters =
          activeSpeciesCodes.size > 0
            ? STARTER_TEMPLATES.filter((tpl) => activeSpeciesCodes.has(tpl.speciesCode))
            : STARTER_TEMPLATES;
        if (matchingStarters.length === 0) return null;
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
            {matchingStarters.map((tpl) => (
              <Card key={tpl.key} className="p-3.5 bg-[var(--bg-canvas)] space-y-2 flex flex-col justify-between">
                <div className="flex items-start gap-2">
                  <SpeciesIcon species={tpl.speciesCode} withBadge className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-xs leading-snug">{locale === 'fr' ? tpl.nameFr : tpl.nameEn}</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{categoryLabel(tpl.category)}</p>
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => openStarterTemplate(tpl)} className="w-full">
                  <Sparkles className="w-3.5 h-3.5" /> {dict.programs.useTemplate}
                </Button>
              </Card>
            ))}
          </div>
        );
      })()}

      {/* Anti-mixing separation filters: Species + Category */}
      <div className="space-y-2.5 mb-5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSpeciesFilter('')}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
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
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
              { id: 'feeding', label: dict.programs.feedingCategory },
              { id: 'health', label: dict.programs.healthCategory },
              { id: 'routine', label: dict.programs.routineCategory },
            ] as const
          ).map((c) => (
            <button
              key={c.id || 'all'}
              type="button"
              onClick={() => setCategoryFilter(c.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                categoryFilter === c.id
                  ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-[var(--text-muted)]">{dict.common.loading}</Card>
      ) : filteredTemplates.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--text-muted)]">{dict.common.noResults}</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTemplates.map((p) => {
            const rules = (p.rules_json || {}) as Record<string, unknown>;
            const reminders = Array.isArray(rules.reminderOffsetsDays)
              ? (rules.reminderOffsetsDays as number[]).map((d) => `J-${d}`).join(', ')
              : 'J-0';
            const activeLots = assignments.filter(
              (a) => String(a.program_template_id) === String(p.id) && a.status === 'active',
            );
            return (
              <Card key={String(p.id)} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <SpeciesIcon species={String(p.species_code)} withBadge className="w-6 h-6 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="font-bold text-base">{String(p.name)}</h2>
                        <Badge tone="sand">v{String(p.current_version)}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <Badge tone={categoryTone(String(p.category))}>{categoryLabel(String(p.category))}</Badge>
                        <span className="text-xs text-[var(--text-muted)] font-medium">
                          {locale === 'fr' ? String(p.species_name_fr) : String(p.species_name_en)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Badge tone={p.status === 'active' ? 'success' : 'warning'} className="shrink-0">
                    {statusLabel(String(p.status))}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  {Boolean(p.linked_product_name) && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-canvas)] px-2 py-1 font-medium text-[var(--text-primary)]">
                      <Package className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                      {String(p.linked_product_name)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-canvas)] px-2 py-1">
                    <Bell className="w-3.5 h-3.5" />
                    {dict.tasks.remindersLabel}: {reminders}
                  </span>
                </div>

                {activeLots.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[var(--text-muted)]">{dict.programs.assignedLots} :</span>
                    {activeLots.map((a) => (
                      <Badge key={String(a.id)} tone="neutral">
                        {String(a.lot_code)}
                      </Badge>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => openAssignModal(p)}>
                    <Sparkles className="w-3.5 h-3.5" /> {dict.programs.assignToLot}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void openVersionModal(p)}>
                    <GitBranch className="w-3.5 h-3.5" /> {dict.programs.publishVersion}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await fetch(`/api/programs/${p.id}/duplicate`, { method: 'POST' });
                      await refresh();
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" /> {dict.common.duplicate}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await fetch(`/api/programs/${p.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: p.status === 'active' ? 'paused' : 'active' }),
                      });
                      await refresh();
                    }}
                  >
                    {p.status === 'active' ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        {locale === 'fr' ? 'Mettre en pause' : 'Pause'}
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        {locale === 'fr' ? 'Reprendre' : 'Resume'}
                      </>
                    )}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* 9-Step Guided Program Wizard */}
      <Modal open={wizardOpen} onOpenChange={setWizardOpen} title={dict.programs.createProgram} maxWidth="max-w-2xl">
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--brand-primary)]">
            <span>{wizardStepLabels[step - 1]}</span>
            <span>{step} / 9</span>
          </div>
          <div className="grid grid-cols-9 gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Step ${n}`}
                onClick={() => setStep(n)}
                className={`h-2 rounded-full cursor-pointer transition-colors ${n <= step ? 'bg-[var(--brand-primary)]' : 'bg-[var(--bg-sand)]'}`}
              />
            ))}
          </div>

          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}

          {step === 1 && (
            <Field label={dict.livestock.species} required>
              <Select
                value={effectiveSpeciesId}
                onChange={(e) => {
                  setSpeciesId(e.target.value);
                  setProductId('');
                }}
              >
                {speciesList.map((s) => (
                  <option key={String(s.id)} value={String(s.id)}>
                    {locale === 'fr' ? String(s.name_fr) : String(s.name_en)}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <Field label="Catégorie" required>
                <Select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as 'feeding' | 'health' | 'routine';
                    setCategory(nextCat);
                    setProductId('');
                    if (nextCat === 'health') setUnit('dose');
                    else if (nextCat === 'feeding') setUnit('kg');
                  }}
                >
                  <option value="feeding">{dict.programs.feedingCategory}</option>
                  <option value="health">{dict.programs.healthCategory}</option>
                  <option value="routine">{dict.programs.routineCategory}</option>
                </Select>
              </Field>
              <Field label="Nom du programme" required>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Ration croissance porcs" required />
              </Field>

              {(category === 'feeding' || category === 'health') && (
                <Field
                  label={
                    category === 'feeding'
                      ? `${dict.inventory.categories.feed} (${locale === 'fr' ? String(selectedSpecies?.name_fr || '') : String(selectedSpecies?.name_en || '')})`
                      : `${dict.inventory.categories.vaccine} / ${dict.inventory.categories.veterinary} (${locale === 'fr' ? String(selectedSpecies?.name_fr || '') : String(selectedSpecies?.name_en || '')})`
                  }
                >
                  <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                    <option value="">{dict.common.none}</option>
                    {wizardCompatibleProducts.map((pr) => (
                      <option key={String(pr.id)} value={String(pr.id)}>
                        {String(pr.name)} ({String(pr.unit)})
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              {category === 'feeding' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Quantité / animal">
                    <Input type="number" step="0.1" value={qtyPerAnimal} onChange={(e) => setQtyPerAnimal(e.target.value)} />
                  </Field>
                  <Field label="Unité">
                    <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
                  </Field>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Fréquence">
                <Select value={frequency} onChange={(e) => setFrequency(e.target.value as 'once' | 'daily' | 'weekly')}>
                  <option value="daily">Quotidien / Daily</option>
                  <option value="weekly">Hebdomadaire / Weekly</option>
                  <option value="once">Ponctuel / Once</option>
                </Select>
              </Field>
              <Field label="Horizon généré (jours)">
                <Input type="number" min={1} max={90} value={horizonDays} onChange={(e) => setHorizonDays(Number(e.target.value))} />
              </Field>
            </div>
          )}

          {step === 4 && (
            <Field label={dict.tasks.instructions} hint="Une étape par ligne">
              <textarea
                rows={4}
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm"
              />
            </Field>
          )}

          {step === 5 && (
            <Field label="Responsable par défaut">
              <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                <option value="">{dict.common.none}</option>
                {(teamData?.members || []).map((m: Record<string, unknown>) => (
                  <option key={String(m.user_id)} value={String(m.user_id)}>
                    {String(m.full_name)} ({String(m.role_name_fr)})
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {step === 6 && (
            <Field
              label={locale === 'fr' ? 'Rappels avant échéance' : 'Reminders before due date'}
              hint={
                locale === 'fr'
                  ? 'Classés automatiquement selon Nourriture / Vaccin / Routine'
                  : 'Automatically grouped under Feeding / Vaccine / Routine alerts'
              }
            >
              <div className="flex flex-wrap gap-2 pt-1">
                {[0, 1, 3, 7].map((d) => {
                  const selected = reminderOffsets
                    .split(',')
                    .map((n) => Number(n.trim()))
                    .filter((n) => !Number.isNaN(n));
                  const active = selected.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        const next = active ? selected.filter((x) => x !== d) : [...selected, d].sort((a, b) => a - b);
                        setReminderOffsets(next.join(','));
                      }}
                      className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {d === 0 ? (locale === 'fr' ? 'Jour J' : 'Same day') : `J-${d}`}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={requiresApproval} onChange={(e) => setRequiresApproval(e.target.checked)} />
                Validation responsable requise
              </label>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={requiresPhoto} onChange={(e) => setRequiresPhoto(e.target.checked)} />
                Photo preuve demandée
              </label>
            </div>
          )}

          {step === 8 && (
            <Card className="p-4 bg-[var(--bg-canvas)] space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">{name || 'Nouveau programme'}</p>
                <Badge tone={categoryTone(category)}>{categoryLabel(category)}</Badge>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'fr' ? String(selectedSpecies?.name_fr || '') : String(selectedSpecies?.name_en || '')} • {frequency} • {horizonDays} jours •{' '}
                {dict.tasks.remindersLabel} :{' '}
                {reminderOffsets
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean)
                  .map((d) => (d === '0' ? (locale === 'fr' ? 'Jour J' : 'Same day') : `J-${d}`))
                  .join(', ') || dict.common.none}
              </p>
              <ul className="list-disc list-inside text-xs space-y-1">
                {instructionsText.split('\n').filter(Boolean).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </Card>
          )}

          {step === 9 && (
            <p className="text-sm">
              {locale === 'fr'
                ? 'Cliquez sur Confirmer pour enregistrer et activer ce modèle réutilisable.'
                : 'Click Confirm to save and activate this reusable program template.'}
            </p>
          )}

          <div className="flex justify-between pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="outline" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>
              {dict.common.back}
            </Button>
            {step < 9 ? (
              <Button
                onClick={() => {
                  if (step === 2 && !name.trim()) {
                    setErr(
                      locale === 'fr'
                        ? 'Veuillez donner un nom clair à votre programme avant de continuer.'
                        : 'Please enter a clear program name before continuing.',
                    );
                    return;
                  }
                  setErr('');
                  setStep((s) => s + 1);
                }}
              >
                {dict.common.next}
              </Button>
            ) : (
              <Button onClick={() => void submitWizard()}>{dict.common.confirm}</Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Interactive Multi-Lot Assign Modal — Strictly Filtered by Species */}
      <Modal open={!!assignModal} onOpenChange={(o) => !o && setAssignModal(null)} title={dict.programs.assignToLot}>
        <form onSubmit={submitAssign} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          {assignResult && <div className="rounded-lg bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm">{assignResult}</div>}

          {assignModal && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-sand)]/60 px-3 py-2 text-xs font-medium">
              <span className="flex items-center gap-2">
                <SpeciesIcon species={String(assignModal.species_code)} className="w-4 h-4 shrink-0" />
                <span>
                  {dict.programs.compatibleLotsOnly} :{' '}
                  <strong>{locale === 'fr' ? String(assignModal.species_name_fr) : String(assignModal.species_name_en)}</strong>
                </span>
              </span>
              {assignCompatibleLots.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedAssignLotIds(assignCompatibleLots.map((l) => String(l.id)))}
                  className="font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
                >
                  {dict.programs.selectAllLots}
                </button>
              )}
            </div>
          )}

          {assignCompatibleLots.length === 0 ? (
            <div className="rounded-xl bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] p-3 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{dict.programs.noCompatibleLots}</span>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {assignCompatibleLots.map((l) => {
                const lId = String(l.id);
                const checked = selectedAssignLotIds.includes(lId);
                const already = assignedLotIdsForModal.has(lId);
                return (
                  <label
                    key={lId}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs cursor-pointer ${
                      checked ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)]/30' : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedAssignLotIds((prev) =>
                            e.target.checked ? [...prev, lId] : prev.filter((x) => x !== lId),
                          )
                        }
                      />
                      <span className="font-mono font-bold">{String(l.code)}</span>
                      <span className="truncate">{String(l.name)}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {already && <Badge tone="sand">{dict.programs.alreadyAssigned}</Badge>}
                      <span className="font-bold tabular-nums">{String(l.living_count)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAssignModal(null)}>{dict.common.close}</Button>
            <Button type="submit" disabled={assignCompatibleLots.length === 0 || selectedAssignLotIds.length === 0}>
              {dict.common.confirm}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Version Update Modal */}
      <Modal open={!!versionModal} onOpenChange={(o) => !o && setVersionModal(null)} title={dict.programs.publishVersion}>
        <form onSubmit={submitNewVersion} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          {impactPreview && (
            <div className="rounded-xl bg-[var(--bg-sand)] p-3 text-xs space-y-1">
              <p><strong>{impactPreview.futureTasksCount}</strong> tâche(s) future(s) seront recalculée(s).</p>
              <p><strong>{impactPreview.preservedCompletedCount}</strong> tâche(s) déjà effectuée(s) restent intactes.</p>
            </div>
          )}
          <Field label="Résumé du changement" required>
            <Input required value={newSummary} onChange={(e) => setNewSummary(e.target.value)} />
          </Field>
          <Field label={dict.tasks.instructions}>
            <textarea
              rows={4}
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVersionModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
