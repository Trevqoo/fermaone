'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  HeartPulse,
  Package,
  PawPrint,
  Plus,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Wallet,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, SkeletonCards } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { useChartTheme } from '@/components/ui/chart-theme';
import { formatMoney } from '@/lib/format/money';
import { formatDateTime, formatNumber } from '@/lib/format/dates';

export default function DashboardPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const chartTheme = useChartTheme();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const [speciesFilter, setSpeciesFilter] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalMetric, setGoalMetric] = useState<'survival_rate' | 'task_completion_rate' | 'living_animals'>('survival_rate');
  const [goalTarget, setGoalTarget] = useState('97');
  const [checklistPref, setChecklistPref] = useState<'auto' | 'show' | 'hide'>(() => {
    if (typeof window === 'undefined') return 'auto';
    const stored = window.localStorage.getItem('fermaone_checklist_hidden');
    if (stored === '1') return 'hide';
    if (stored === '0') return 'show';
    return 'auto';
  });

  function toggleChecklistVisibility(hide: boolean) {
    setChecklistPref(hide ? 'hide' : 'show');
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fermaone_checklist_hidden', hide ? '1' : '0');
    }
  }

  async function quickApproveTask(taskId: string) {
    const res = await fetch(`/api/tasks/${taskId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', reason: '' }),
    });
    if (res.ok) {
      toast.success(dict.tasks.approveWork);
      await queryClient.invalidateQueries({ queryKey: ['dashboard-analytics'] });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } else {
      toast.error(locale === 'fr' ? 'Validation impossible.' : 'Approval failed.');
    }
  }

  async function quickApproveHealth(scheduleId: string) {
    const res = await fetch(`/api/health/schedules/${scheduleId}/approve`, { method: 'POST' });
    if (res.ok) {
      toast.success(dict.health.approveSchedule);
      await queryClient.invalidateQueries({ queryKey: ['dashboard-analytics'] });
      await queryClient.invalidateQueries({ queryKey: ['health-overview'] });
    } else {
      toast.error(locale === 'fr' ? 'Action impossible.' : 'Action failed.');
    }
  }

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-analytics', farmId, speciesFilter, buildingFilter],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (farmId) qs.set('farmId', farmId);
      if (speciesFilter) qs.set('species', speciesFilter);
      if (buildingFilter) qs.set('buildingId', buildingFilter);
      const res = await fetch(`/api/analytics/dashboard?${qs.toString()}`);
      if (!res.ok) throw new Error('Failed');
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
    queryFn: async () => (await fetch(farmId ? `/api/buildings?farmId=${farmId}` : '/api/buildings')).json(),
    enabled: !!session,
  });

  async function submitGoal(e: React.FormEvent) {
    e.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    const in60d = new Date(Date.now() + 60 * 86400_000).toISOString().slice(0, 10);
    const url = editingGoalId ? `/api/goals/${editingGoalId}` : '/api/goals';
    const method = editingGoalId ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: farmId || null,
        metricKey: goalMetric,
        title: goalTitle,
        targetValue: Number(goalTarget),
        unit: goalMetric === 'living_animals' ? '' : '%',
        periodStart: today,
        periodEnd: in60d,
      }),
    });
    if (res.ok) {
      setGoalOpen(false);
      setEditingGoalId(null);
      setGoalTitle('');
      toast.success(
        editingGoalId
          ? locale === 'fr' ? 'Objectif mis à jour.' : 'Goal updated.'
          : locale === 'fr' ? 'Objectif enregistré.' : 'Goal saved.',
      );
      await queryClient.invalidateQueries({ queryKey: ['dashboard-analytics'] });
    } else {
      toast.error(locale === 'fr' ? 'Erreur lors de l’enregistrement de l’objectif.' : 'Failed to save goal.');
    }
  }

  async function removeGoal(goalId: string) {
    const res = await fetch(`/api/goals/${goalId}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success(locale === 'fr' ? 'Objectif supprimé.' : 'Goal deleted.');
      await queryClient.invalidateQueries({ queryKey: ['dashboard-analytics'] });
    }
  }

  const kpis = data?.kpis;
  const cur = data?.financial?.currency || session?.organization.currency || 'XOF';
  const spChart = ((data?.charts?.populationBySpecies || []) as Array<{ code: string; nameFr: string; nameEn: string; count: number }>).map(
    (s) => ({
      name: locale === 'fr' ? s.nameFr : s.nameEn,
      count: s.count,
      code: s.code,
    }),
  );
  const bldChart = (data?.charts?.populationByBuilding || []) as Array<{ name: string; count: number }>;
  const taskChart = ((data?.charts?.taskStatusBreakdown || []) as Array<{ status: string; count: number }>).map(
    (t) => ({
      ...t,
      label: dict.tasks.statuses[t.status as keyof typeof dict.tasks.statuses] || t.status,
    }),
  );

  return (
    <AppShell requiredPermission="animals.read">
      <PageHeader
        title={dict.dashboard.title}
        subtitle={dict.dashboard.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            <Select
              aria-label={dict.livestock.species}
              value={speciesFilter}
              onChange={(e) => setSpeciesFilter(e.target.value)}
              className="w-auto min-w-[140px]"
            >
              <option value="">{dict.common.all} ({dict.livestock.species})</option>
              {(catalogData?.species || []).map((s: Record<string, unknown>) => (
                <option key={String(s.id)} value={String(s.code)}>
                  {locale === 'fr' ? String(s.name_fr) : String(s.name_en)}
                </option>
              ))}
            </Select>
            <Select
              aria-label={dict.livestock.building}
              value={buildingFilter}
              onChange={(e) => setBuildingFilter(e.target.value)}
              className="w-auto min-w-[150px]"
            >
              <option value="">{dict.common.all} ({dict.livestock.building})</option>
              {(buildingsData?.buildings || []).map((b: Record<string, unknown>) => (
                <option key={String(b.id)} value={String(b.id)}>
                  {String(b.name)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {isLoading || !kpis ? (
        <SkeletonCards count={4} />
      ) : (
        <div className="space-y-6">
          {/* Interactive Beginner Getting-Started Checklist (Owner / Farm Manager only) */}
          {data.onboardingChecklist && (session?.role.isOwner || session?.role.code === 'manager') && (() => {
            const ck = data.onboardingChecklist as {
              hasBuildings: boolean;
              hasLots: boolean;
              hasProgramsOrVaccines: boolean;
              hasTeamMembers: boolean;
              hasWeightsOrSales: boolean;
            };
            const steps = [
              { key: 'buildings', done: ck.hasBuildings, label: dict.guide.checklistSteps.buildings, href: '/farm-map' },
              { key: 'lots', done: ck.hasLots, label: dict.guide.checklistSteps.lots, href: '/animals' },
              { key: 'programs', done: ck.hasProgramsOrVaccines, label: dict.guide.checklistSteps.programs, href: '/programs' },
              { key: 'team', done: ck.hasTeamMembers, label: dict.guide.checklistSteps.team, href: '/settings' },
              { key: 'activity', done: ck.hasWeightsOrSales, label: dict.guide.checklistSteps.activity, href: '/sales' },
            ];
            const doneCount = steps.filter((s) => s.done).length;
            const pct = Math.round((doneCount / steps.length) * 100);
            const isCollapsed =
              checklistPref === 'hide' || (checklistPref === 'auto' && doneCount === steps.length);

            if (isCollapsed) {
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--brand-forest)]">
                    <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                    {doneCount === steps.length
                      ? locale === 'fr'
                        ? `Ferme configurée (${doneCount}/${steps.length})`
                        : `Farm setup complete (${doneCount}/${steps.length})`
                      : `${dict.guide.checklistTitle} (${doneCount}/${steps.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleChecklistVisibility(false)}
                    className="font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer shrink-0"
                  >
                    {dict.guide.checklistShow}
                  </button>
                </div>
              );
            }

            return (
              <Card className="p-4 sm:p-5 space-y-3 border-[var(--brand-primary)]/30 bg-[var(--bg-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-sm sm:text-base flex items-center gap-2 text-[var(--brand-forest)]">
                      <Sparkles className="w-4 h-4 text-[var(--brand-primary)]" />
                      {dict.guide.checklistTitle}
                      <Badge tone={doneCount === steps.length ? 'success' : 'sand'}>
                        {doneCount}/{steps.length}
                      </Badge>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {doneCount === steps.length ? dict.guide.checklistDone : dict.guide.checklistSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleChecklistVisibility(true)}
                    className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {dict.guide.checklistHide}
                  </button>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-sand)] overflow-hidden">
                  <div className="h-full rounded-full bg-[var(--brand-primary)] transition-all" style={{ width: `${pct}%` }} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  {steps.map((s) => (
                    <Link
                      key={s.key}
                      href={s.href}
                      className={`rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2 transition-colors ${
                        s.done
                          ? 'border-[var(--brand-primary)]/30 bg-[var(--status-success-bg)]/45 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {s.done ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                      )}
                      <span className={s.done ? 'font-medium' : 'font-semibold'}>{s.label}</span>
                    </Link>
                  ))}
                </div>
              </Card>
            );
          })()}

          {/* Morning Action Center — Actionable 1-Click Briefing */}
          {data.morningActions && (() => {
            const ma = data.morningActions as {
              tasksToApprove: Array<{ id: string; title: string; lot_code: string | null; assigned_to_name: string | null }>;
              healthSchedulesDue: Array<{ id: string; title: string; lot_code: string; requires_vet_approval: boolean; approved_by_user_id: string | null; status: string }>;
              lotsAttention: Array<{ id: string; code: string; name: string; speciesCode: string; livingCount: number; reason: 'ready_sale' | 'ready_stage' }>;
              lowStockItems: Array<{ id: string; name: string; unit: string; availableQty: number; minThreshold: number }>;
            };
            const totalItems =
              ma.tasksToApprove.length +
              ma.healthSchedulesDue.length +
              ma.lotsAttention.length +
              ma.lowStockItems.length;

            return (
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-base flex items-center gap-2 text-[var(--brand-forest)]">
                      <Sun className="w-4 h-4 text-[var(--status-warning)]" />
                      {dict.guide.morningTitle}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{dict.guide.morningSubtitle}</p>
                  </div>
                  <Badge tone={totalItems > 0 ? 'warning' : 'success'}>
                    {totalItems > 0 ? `${totalItems}` : dict.dashboard.allClear}
                  </Badge>
                </div>

                {totalItems === 0 ? (
                  <p className="text-xs text-[var(--brand-primary)] font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> {dict.guide.morningAllGood}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ma.tasksToApprove.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--status-warning-text)]">
                          {dict.guide.morningTasksToApprove} ({ma.tasksToApprove.length})
                        </p>
                        {ma.tasksToApprove.map((t) => (
                          <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                            <Link href="/tasks" className="min-w-0 truncate hover:underline font-medium">
                              {t.title}
                              {t.assigned_to_name ? ` — ${t.assigned_to_name}` : ''}
                            </Link>
                            <Button size="sm" className="min-h-[28px] px-2 text-[11px] shrink-0" onClick={() => void quickApproveTask(t.id)}>
                              <Check className="w-3 h-3" /> {dict.guide.approveQuick}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}

                    {ma.healthSchedulesDue.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--status-danger-text)]">
                          {dict.guide.morningHealthDue} ({ma.healthSchedulesDue.length})
                        </p>
                        {ma.healthSchedulesDue.map((hs) => (
                          <div key={hs.id} className="flex items-center justify-between gap-2 text-xs">
                            <Link href="/health" className="min-w-0 truncate hover:underline font-medium">
                              <strong>{hs.lot_code}</strong> — {hs.title}
                            </Link>
                            {hs.requires_vet_approval && !hs.approved_by_user_id && hasPermission('health.approve') ? (
                              <Button size="sm" variant="secondary" className="min-h-[28px] px-2 text-[11px] shrink-0" onClick={() => void quickApproveHealth(hs.id)}>
                                <Check className="w-3 h-3" /> {dict.guide.approveQuick}
                              </Button>
                            ) : (
                              <Link href="/health" className="text-[11px] font-semibold text-[var(--brand-primary)] shrink-0 hover:underline">
                                {locale === 'fr' ? 'Ouvrir →' : 'Open →'}
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {ma.lotsAttention.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--brand-forest)]">
                          {dict.guide.morningLotsAttention} ({ma.lotsAttention.length})
                        </p>
                        {ma.lotsAttention.map((l) => (
                          <Link
                            key={l.id}
                            href={l.reason === 'ready_sale' ? `/animals/lots/${l.id}` : `/animals/${l.speciesCode}`}
                            className="flex items-center justify-between gap-2 text-xs hover:text-[var(--brand-primary)]"
                          >
                            <span className="truncate font-medium">
                              <strong>{l.code}</strong> — {l.name} ({l.livingCount})
                            </span>
                            <Badge tone={l.reason === 'ready_sale' ? 'success' : 'warning'} className="shrink-0">
                              {l.reason === 'ready_sale' ? dict.brain.readyForSaleBadge : dict.livestock.readyNow}
                            </Badge>
                          </Link>
                        ))}
                      </div>
                    )}

                    {ma.lowStockItems.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--status-warning-text)]">
                          {dict.guide.morningLowStock} ({ma.lowStockItems.length})
                        </p>
                        {ma.lowStockItems.map((it) => (
                          <Link key={it.id} href="/inventory" className="flex items-center justify-between gap-2 text-xs hover:text-[var(--brand-primary)]">
                            <span className="truncate font-medium">{it.name}</span>
                            <span className="font-bold tabular-nums text-[var(--status-danger-text)] shrink-0">
                              {it.availableQty} / {it.minThreshold} {it.unit}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })()}

          {/* Quick Actions & Today Priorities Bar */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card className="p-4 xl:col-span-2 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {dict.dashboard.quickActionsTitle}
              </p>
              <div className="flex flex-wrap gap-2">
                {hasPermission('animals.create') && (
                  <Link
                    href="/animals?new=1"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] text-white px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:opacity-95"
                  >
                    <PawPrint className="w-3.5 h-3.5" /> {dict.livestock.addAnimals}
                  </Link>
                )}
                {hasPermission('tasks.assign') && (
                  <Link
                    href="/tasks?new=1"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-[var(--brand-forest)]" /> {dict.tasks.createTask}
                  </Link>
                )}
                {hasPermission('programs.manage') && (
                  <Link
                    href="/programs"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--brand-primary)]" /> {dict.nav.programs}
                  </Link>
                )}
                {hasPermission('health.plan') && (
                  <Link
                    href="/health?new=schedule"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <HeartPulse className="w-3.5 h-3.5 text-[var(--status-danger)]" /> {dict.health.newSchedule}
                  </Link>
                )}
                {hasPermission('stock.receive') && (
                  <Link
                    href="/inventory?new=receive"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <Package className="w-3.5 h-3.5 text-[var(--brand-forest)]" /> {dict.inventory.receiveStock}
                  </Link>
                )}
                {hasPermission('sales.create') && (
                  <Link
                    href="/sales?new=order"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-[var(--brand-primary)]" /> {dict.commerce.newOrder}
                  </Link>
                )}
              </div>
            </Card>

            <Card className="p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {dict.dashboard.prioritiesTitle}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {kpis.pendingApprovalCount > 0 && (
                  <Link href="/tasks">
                    <Badge tone="warning">
                      {locale === 'fr'
                        ? `${kpis.pendingApprovalCount} ${kpis.pendingApprovalCount > 1 ? 'tâches à valider' : 'tâche à valider'}`
                        : `${kpis.pendingApprovalCount} ${kpis.pendingApprovalCount > 1 ? 'tasks to approve' : 'task to approve'}`}
                    </Badge>
                  </Link>
                )}
                {kpis.overdueTasksCount > 0 && (
                  <Link href="/tasks">
                    <Badge tone="danger">
                      {locale === 'fr'
                        ? `${kpis.overdueTasksCount} ${kpis.overdueTasksCount > 1 ? 'tâches en retard' : 'tâche en retard'}`
                        : `${kpis.overdueTasksCount} ${kpis.overdueTasksCount > 1 ? 'overdue tasks' : 'overdue task'}`}
                    </Badge>
                  </Link>
                )}
                {kpis.lowStockCount > 0 && (
                  <Link href="/inventory">
                    <Badge tone="warning">
                      {locale === 'fr'
                        ? `${kpis.lowStockCount} ${kpis.lowStockCount > 1 ? 'produits en stock bas' : 'produit en stock bas'}`
                        : `${kpis.lowStockCount} ${kpis.lowStockCount > 1 ? 'low-stock items' : 'low-stock item'}`}
                    </Badge>
                  </Link>
                )}
                {kpis.isolatedAnimals > 0 && (
                  <Link href="/health">
                    <Badge tone="danger">
                      {locale === 'fr'
                        ? `${kpis.isolatedAnimals} ${kpis.isolatedAnimals > 1 ? 'animaux isolés' : 'animal isolé'}`
                        : `${kpis.isolatedAnimals} isolated ${kpis.isolatedAnimals > 1 ? 'animals' : 'animal'}`}
                    </Badge>
                  </Link>
                )}
                {kpis.pendingApprovalCount === 0 &&
                  kpis.overdueTasksCount === 0 &&
                  kpis.lowStockCount === 0 &&
                  kpis.isolatedAnimals === 0 && (
                    <Badge tone="success">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {dict.dashboard.allClear}
                    </Badge>
                  )}
              </div>
            </Card>
          </div>

          {/* Primary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{dict.livestock.livingCount}</p>
              <p className="text-3xl font-bold tabular-nums text-[var(--brand-forest)]">
                {formatNumber(kpis.totalLiving, locale)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                M: {kpis.totalMales} • F: {kpis.totalFemales} • {dict.common.unknown}: {kpis.totalUnknownSex}
              </p>
            </Card>

            <Card className="p-4 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">
                {locale === 'fr' ? 'Taux de survie' : 'Survival rate'}
              </p>
              <p className="text-3xl font-bold tabular-nums text-[var(--brand-primary)]">
                {kpis.survivalRatePct !== null ? `${kpis.survivalRatePct}%` : dict.common.insufficientData}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {locale === 'fr' ? 'Isolés :' : 'Isolated:'} {kpis.isolatedAnimals} • {locale === 'fr' ? 'Pertes :' : 'Losses:'} {kpis.totalMortality}
              </p>
            </Card>

            <Card className="p-4 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{dict.nav.tasks}</p>
              <p className="text-3xl font-bold tabular-nums">
                {kpis.taskCompletionRatePct !== null ? `${kpis.taskCompletionRatePct}%` : dict.common.insufficientData}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {dict.tasks.pendingApproval}: {kpis.pendingApprovalCount} • {dict.tasks.statuses.overdue}: {kpis.overdueTasksCount}
              </p>
            </Card>

            <Card className="p-4 space-y-1">
              <p className="text-xs text-[var(--text-muted)]">{dict.inventory.lowStock}</p>
              <p className="text-3xl font-bold tabular-nums text-[var(--status-warning-text)]">
                {kpis.lowStockCount}
              </p>
              <Link href="/inventory" className="text-[11px] font-semibold text-[var(--brand-primary)] hover:underline">
                {dict.nav.inventory} →
              </Link>
            </Card>
          </div>

          {/* Finance Row (only if finance.read) */}
          {data.financial && hasPermission('finance.read') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--text-muted)]">{dict.finance.salesRevenue}</p>
                  <p className="text-xl font-bold tabular-nums mt-1">
                    {formatMoney(data.financial.salesRevenueMinor, cur, locale)}
                  </p>
                </div>
                <Wallet className="w-6 h-6 text-[var(--brand-primary)]" />
              </Card>
              <Card className="p-4">
                <p className="text-xs text-[var(--text-muted)]">{dict.finance.collectedCash}</p>
                <p className="text-xl font-bold tabular-nums text-[var(--brand-primary)] mt-1">
                  {formatMoney(data.financial.collectedCashMinor, cur, locale)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-[var(--text-muted)]">{dict.finance.totalCosts}</p>
                <p className="text-xl font-bold tabular-nums text-[var(--status-danger-text)] mt-1">
                  {formatMoney(data.financial.totalCostsMinor, cur, locale)}
                </p>
              </Card>
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-5 space-y-2">
              <h2 className="font-bold text-base">{dict.livestock.title}</h2>
              <p className="text-xs text-[var(--text-muted)]">{dict.dashboard.chartExplanations.populationBySpecies}</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={spChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={chartTheme.axisTick} />
                    <YAxis tick={chartTheme.axisTick} />
                    <Tooltip
                      cursor={{ fill: chartTheme.cursorFill }}
                      contentStyle={chartTheme.tooltipStyle}
                      itemStyle={chartTheme.tooltipItemStyle}
                      labelStyle={chartTheme.tooltipLabelStyle}
                    />
                    <Bar dataKey="count" name={dict.livestock.livingCount} fill={chartTheme.primary} radius={[8, 8, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {spChart.map((s) => (
                  <Link
                    key={s.code}
                    href={`/animals/${s.code}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs hover:bg-[var(--bg-subtle)]"
                  >
                    <SpeciesIcon species={s.code} className="w-4 h-4" />
                    <span>{s.name}: <strong>{s.count}</strong></span>
                  </Link>
                ))}
              </div>
            </Card>

            <Card className="p-5 space-y-2">
              <h2 className="font-bold text-base">{dict.nav.tasks}</h2>
              <p className="text-xs text-[var(--text-muted)]">{dict.dashboard.chartExplanations.taskCompletion}</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={taskChart} dataKey="count" nameKey="label" cx="50%" cy="50%" outerRadius={84} label isAnimationActive={false}>
                      {taskChart.map((_, idx) => (
                        <Cell key={idx} fill={chartTheme.palette[idx % chartTheme.palette.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={chartTheme.tooltipStyle}
                      itemStyle={chartTheme.tooltipItemStyle}
                      labelStyle={chartTheme.tooltipLabelStyle}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {taskChart.map((t, idx) => (
                  <span
                    key={t.status}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: chartTheme.palette[idx % chartTheme.palette.length] }}
                    />
                    <span>
                      {t.label}:{' '}
                      <strong>{t.count}</strong>
                    </span>
                  </span>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Building distribution */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base">{dict.farmMap.title}</h2>
                <Link href="/farm-map" className="text-xs font-semibold text-[var(--brand-primary)] hover:underline">
                  {dict.nav.farmMap} →
                </Link>
              </div>
              <div className="space-y-2">
                {bldChart.map((b) => (
                  <Link
                    key={b.name}
                    href="/farm-map"
                    className="flex items-center justify-between rounded-lg bg-[var(--bg-canvas)] px-3 py-2 text-sm hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <span>{b.name}</span>
                    <strong className="tabular-nums">{b.count}</strong>
                  </Link>
                ))}
              </div>
            </Card>

            {/* Smart Goals */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Target className="w-4 h-4 text-[var(--brand-primary)]" />
                  {dict.dashboard.goalsTitle}
                </h2>
                {hasPermission('settings.manage') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingGoalId(null);
                      setGoalTitle('');
                      setGoalMetric('survival_rate');
                      setGoalTarget('97');
                      setGoalOpen(true);
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" /> {dict.dashboard.addGoal}
                  </Button>
                )}
              </div>
              <div className="space-y-2.5">
                {(data.goals || []).map((g: Record<string, unknown>) => {
                  const actual = g.actualValue as number | null;
                  const target = Number(g.targetValue);
                  const met = actual !== null && actual >= target;
                  return (
                    <div key={String(g.id)} className="rounded-xl border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{String(g.title)}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {actual !== null ? `${actual}${String(g.unit)}` : dict.common.insufficientData} / {target}{String(g.unit)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={actual === null ? 'neutral' : met ? 'success' : 'warning'}>
                          {actual === null ? dict.common.insufficientData : met ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                        </Badge>
                        {hasPermission('settings.manage') && (
                          <>
                            <button
                              type="button"
                              aria-label={`${dict.common.edit} ${String(g.title)}`}
                              onClick={() => {
                                setEditingGoalId(String(g.id));
                                setGoalTitle(String(g.title));
                                setGoalMetric(
                                  (String(g.metricKey || g.metric_key || 'survival_rate') as typeof goalMetric),
                                );
                                setGoalTarget(String(target));
                                setGoalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`${dict.common.delete} ${String(g.title)}`}
                              onClick={() => void removeGoal(String(g.id))}
                              className="p-1.5 rounded-lg text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]/60 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Live Farm Activity Feed */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                {dict.guide.recentActivityTitle}
              </h2>
              <Link href="/tasks" className="text-xs font-semibold text-[var(--brand-primary)] hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                {dict.nav.tasks} <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            {Array.isArray(data.recentActivity) && data.recentActivity.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(data.recentActivity as Array<{
                  id: string;
                  kind: string;
                  event_type: string;
                  subject: string;
                  actor_name: string | null;
                  occurred_at: string;
                  href: string;
                }>).map((ev) => {
                  const eventLabel =
                    dict.livestock.eventTypes[ev.event_type as keyof typeof dict.livestock.eventTypes] ||
                    (ev.event_type === 'task_completed'
                      ? locale === 'fr' ? 'Tâche terminée' : 'Task completed'
                      : ev.event_type === 'task_partially_completed'
                        ? locale === 'fr' ? 'Tâche partielle' : 'Partial task'
                        : ev.event_type === 'task_blocked'
                          ? locale === 'fr' ? 'Tâche bloquée' : 'Blocked task'
                          : ev.kind === 'health'
                            ? locale === 'fr' ? 'Cas sanitaire' : 'Health case'
                            : ev.event_type);
                  return (
                    <Link
                      key={`${ev.kind}-${ev.id}`}
                      href={ev.href}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate text-[var(--text-primary)]">
                          {eventLabel} — {ev.subject}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {ev.actor_name || session?.organization.name}
                        </p>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                        {formatDateTime(ev.occurred_at, locale)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">{dict.guide.recentActivityEmpty}</p>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={goalOpen}
        onOpenChange={(o) => {
          setGoalOpen(o);
          if (!o) setEditingGoalId(null);
        }}
        title={editingGoalId ? (locale === 'fr' ? 'Modifier l’objectif' : 'Edit goal') : dict.dashboard.addGoal}
      >
        <form onSubmit={submitGoal} className="space-y-4">
          <Field label="Titre" required><Input required value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} /></Field>
          <Field label="Indicateur">
            <Select value={goalMetric} onChange={(e) => setGoalMetric(e.target.value as typeof goalMetric)}>
              <option value="survival_rate">Taux de survie (%)</option>
              <option value="task_completion_rate">Tâches réalisées (%)</option>
              <option value="living_animals">Nombre d’animaux vivants</option>
            </Select>
          </Field>
          <Field label="Cible" required><Input type="number" step="0.1" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} required /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGoalOpen(false)}>{dict.common.cancel}</Button>
            <Button type="submit">{editingGoalId ? dict.common.save : dict.common.create}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
