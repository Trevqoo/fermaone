'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  CalendarDays,
  Check,
  ClipboardCheck,
  Edit3,
  HeartPulse,
  ListFilter,
  Package,
  Plus,
  RefreshCw,
  Scale,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Utensils,
  Wrench,
  XCircle,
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
  SkeletonTable,
  Textarea,
} from '@/components/ui/primitives';
import { PhotoThumb } from '@/components/ui/PhotoLightbox';
import { useToast } from '@/components/ui/Toaster';
import { formatDateTime, toLocalDateTimeInput } from '@/lib/format/dates';

type TaskType = 'feeding' | 'health' | 'movement' | 'checkup' | 'maintenance';
type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';

interface MemberScope {
  species_id?: string | null;
  farm_id?: string | null;
}

interface TeamMember {
  user_id: string;
  full_name: string;
  username?: string | null;
  status: string;
  role_code: string;
  role_name_fr: string;
  role_name_en: string;
  scopes?: MemberScope[];
}

function toLocalDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function quickDatePreset(preset: 'today' | 'tomorrow' | 'in3' | 'in7'): string {
  const now = new Date();
  if (preset === 'today') {
    const d = new Date(now.getTime() + 2 * 3600_000);
    return toLocalDateTimeInput(d);
  }
  const d = new Date(now);
  if (preset === 'tomorrow') d.setDate(d.getDate() + 1);
  else if (preset === 'in3') d.setDate(d.getDate() + 3);
  else d.setDate(d.getDate() + 7);
  d.setHours(8, 0, 0, 0);
  return toLocalDateTimeInput(d);
}

function defaultInstructionsFor(taskType: TaskType, locale: 'fr' | 'en'): string {
  if (locale === 'en') {
    if (taskType === 'feeding') {
      return 'Check the assigned feed and lot.\nClean troughs and drinkers.\nDistribute the planned quantity and enter the actual amount.';
    }
    if (taskType === 'health') {
      return 'Check the target lot and veterinary instructions.\nPrepare the exact doses.\nConfirm how many animals were treated.';
    }
    if (taskType === 'movement') {
      return 'Verify the destination building is clean and ready.\nCount animals leaving and arriving.\nConfirm completion.';
    }
    if (taskType === 'maintenance') {
      return 'Inspect the equipment or building area.\nRepair or secure the fault.\nTake a quick photo if needed and confirm.';
    }
    return 'Inspect the lot (appetite, water, general behavior).\nRecord any observation or weighing.\nConfirm completion.';
  }
  if (taskType === 'feeding') {
    return 'Vérifier le lot et l’aliment indiqué.\nNettoyer les auges et vérifier l’eau.\nDistribuer la quantité prévue et saisir la quantité réelle.';
  }
  if (taskType === 'health') {
    return 'Vérifier le lot concerné et le protocole vétérinaire.\nPréparer les doses nécessaires.\nConfirmer le nombre exact d’animaux traités.';
  }
  if (taskType === 'movement') {
    return 'Vérifier que le bâtiment de destination est propre et prêt.\nCompter les animaux à la sortie et à l’arrivée.\nConfirmer le transfert.';
  }
  if (taskType === 'maintenance') {
    return 'Inspecter l’équipement ou le bâtiment indiqué.\nEffectuer la réparation ou sécuriser la zone.\nConfirmer la remise en état ou signaler un blocage.';
  }
  return 'Contrôler l’état du lot (appétit, eau, comportement).\nNoter le poids ou les observations utiles.\nConfirmer la fin du contrôle.';
}

function suggestedTitleFor(
  taskType: TaskType,
  lot: Record<string, unknown> | undefined,
  locale: 'fr' | 'en',
): string {
  const suffix = lot ? ` — ${String(lot.name)} (${String(lot.code)})` : '';
  if (locale === 'en') {
    const base: Record<TaskType, string> = {
      feeding: 'Feed distribution',
      health: 'Health care / Vaccine',
      movement: 'Lot transfer / cleaning',
      checkup: 'Weighing & inspection',
      maintenance: 'Equipment maintenance',
    };
    return `${base[taskType]}${suffix}`;
  }
  const base: Record<TaskType, string> = {
    feeding: 'Distribution aliment',
    health: 'Soin / Vaccin',
    movement: 'Déplacement / Nettoyage',
    checkup: 'Contrôle & pesée',
    maintenance: 'Réparation / Maintenance',
  };
  return `${base[taskType]}${suffix}`;
}

export default function TasksPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const { data, isLoading } = useQuery({
    queryKey: ['tasks', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/tasks?farmId=${farmId}` : '/api/tasks');
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    enabled: !!session,
  });

  const { data: lotsData } = useQuery({
    queryKey: ['lots-overview', farmId],
    queryFn: async () => (await fetch(farmId ? `/api/lots?farmId=${farmId}` : '/api/lots')).json(),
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

  const { data: catalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  const { data: invData } = useQuery({
    queryKey: ['inventory-products-list'],
    queryFn: async () => {
      const res = await fetch('/api/inventory/products');
      return res.ok ? res.json() : { products: [] };
    },
    enabled: !!session,
  });

  const { data: teamData } = useQuery({
    queryKey: ['team-members'],
    queryFn: async () => {
      const res = await fetch('/api/team/members');
      return res.ok ? res.json() : { members: [] };
    },
    enabled:
      !!session &&
      (hasPermission('tasks.assign') || hasPermission('users.manage') || hasPermission('users.invite')),
  });

  const [viewMode, setViewMode] = useState<'list' | 'week'>('list');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [speciesFilter, setSpeciesFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [employeeFilter, setEmployeeFilter] = useState<string>('');

  // Shared Guided Create / Edit Task Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskType, setTaskType] = useState<TaskType>('feeding');
  const [title, setTitle] = useState('');
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [lotId, setLotId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [productId, setProductId] = useState('');
  const [plannedQty, setPlannedQty] = useState('');
  const [perAnimalQty, setPerAnimalQty] = useState('');
  const [unit, setUnit] = useState('kg');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [dueAt, setDueAt] = useState(() => quickDatePreset('today'));
  const [reminderDays, setReminderDays] = useState<number[]>([0, 1]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [instructionsText, setInstructionsText] = useState(() => defaultInstructionsFor('feeding', 'fr'));
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [requiresPhoto, setRequiresPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reassigningId, setReassigningId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [schedulerMsg, setSchedulerMsg] = useState('');
  const [err, setErr] = useState('');

  const lots = useMemo(
    () => (lotsData?.lots || []) as Array<Record<string, unknown>>,
    [lotsData?.lots],
  );
  const buildings = useMemo(
    () => (buildingsData?.buildings || []) as Array<Record<string, unknown>>,
    [buildingsData?.buildings],
  );
  const speciesList = useMemo(
    () => (catalogData?.species || []) as Array<Record<string, unknown>>,
    [catalogData?.species],
  );
  const speciesById = useMemo(
    () => new Map(speciesList.map((s) => [String(s.id), s])),
    [speciesList],
  );
  const activeMembers = useMemo(
    () => ((teamData?.members || []) as TeamMember[]).filter((m) => m.status === 'active'),
    [teamData?.members],
  );

  const selectedLot = lots.find((l) => String(l.id) === lotId);
  const selectedLotSpeciesId = selectedLot ? String(selectedLot.species_id || '') : '';
  const selectedLotSpeciesCode = selectedLot ? String(selectedLot.species_code || '') : '';
  const selectedLotLiving = selectedLot ? Number(selectedLot.living_count || 0) : 0;

  const compatibleProducts = ((invData?.products || []) as Array<Record<string, unknown>>).filter((pr) => {
    const pCat = String(pr.category);
    if (taskType === 'feeding' && pCat !== 'feed') return false;
    if (taskType === 'health' && !['vaccine', 'veterinary'].includes(pCat)) return false;
    const targets = Array.isArray(pr.target_species_codes) ? (pr.target_species_codes as string[]) : [];
    return !selectedLotSpeciesCode || targets.length === 0 || targets.includes(selectedLotSpeciesCode);
  });

  const tasks = ((data?.tasks || []) as Array<Record<string, unknown>>).filter((t) => {
    if (typeFilter && String(t.task_type) !== typeFilter) return false;
    if (speciesFilter && String(t.species_code || '') !== speciesFilter) return false;
    if (statusFilter && String(t.status) !== statusFilter) return false;
    if (employeeFilter === '__unassigned__' && t.assigned_to_user_id) return false;
    if (
      employeeFilter &&
      employeeFilter !== '__unassigned__' &&
      String(t.assigned_to_user_id || '') !== employeeFilter
    ) {
      return false;
    }
    return true;
  });

  const openCreateModal = useCallback(
    (presetDue?: string) => {
      setEditingTaskId(null);
      setErr('');
      setTaskType('feeding');
      setTitle('');
      setTitleManuallyEdited(false);
      setLotId('');
      setBuildingId('');
      setProductId('');
      setPlannedQty('');
      setPerAnimalQty('');
      setUnit('kg');
      setPriority('normal');
      setDueAt(presetDue || quickDatePreset('today'));
      setReminderDays([0, 1]);
      setSelectedAssignees([]);
      setInstructionsText(defaultInstructionsFor('feeding', locale));
      setRequiresApproval(true);
      setRequiresPhoto(false);
      setEditorOpen(true);
    },
    [locale],
  );

  // Auto-open Create modal when coming from QuickActionFab (?new=1) or same-page custom event
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === '1' && hasPermission('tasks.assign')) {
        openCreateModal();
        window.history.replaceState({}, '', '/tasks');
      }
    }, 0);
    const onQuick = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: string }>).detail;
      if (detail?.target === 'task' && hasPermission('tasks.assign')) {
        openCreateModal();
      }
    };
    window.addEventListener('ferma:quick-open', onQuick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('ferma:quick-open', onQuick);
    };
  }, [hasPermission, openCreateModal]);

  function openEditModal(t: Record<string, unknown>) {
    const rawType = String(t.task_type || 'checkup');
    const normalizedType: TaskType =
      rawType === 'feeding' ||
      rawType === 'health' ||
      rawType === 'movement' ||
      rawType === 'checkup' ||
      rawType === 'maintenance'
        ? rawType
        : 'checkup';
    const rawPrio = String(t.priority || 'normal');
    const normalizedPrio: TaskPriority =
      rawPrio === 'low' || rawPrio === 'normal' || rawPrio === 'high' || rawPrio === 'urgent'
        ? rawPrio
        : 'normal';
    const steps = Array.isArray(t.instructions_steps) ? (t.instructions_steps as string[]) : [];
    const offsets = Array.isArray(t.reminder_offsets_days)
      ? (t.reminder_offsets_days as number[]).filter((n) => typeof n === 'number')
      : [0, 1];

    setEditingTaskId(String(t.id));
    setErr('');
    setTaskType(normalizedType);
    setTitle(String(t.title || ''));
    setTitleManuallyEdited(true);
    setLotId(t.lot_id ? String(t.lot_id) : '');
    setBuildingId(t.building_id ? String(t.building_id) : '');
    setProductId(t.product_id ? String(t.product_id) : '');
    setPlannedQty(t.planned_qty !== null && t.planned_qty !== undefined ? String(Number(t.planned_qty)) : '');
    setPerAnimalQty('');
    setUnit(String(t.unit || (normalizedType === 'health' ? 'dose' : 'kg')));
    setPriority(normalizedPrio);
    setDueAt(t.due_at ? toLocalDateTimeInput(new Date(String(t.due_at))) : quickDatePreset('today'));
    setReminderDays(offsets);
    setSelectedAssignees(t.assigned_to_user_id ? [String(t.assigned_to_user_id)] : []);
    setInstructionsText(steps.join('\n') || defaultInstructionsFor(normalizedType, locale));
    setRequiresApproval(t.requires_approval !== false);
    setRequiresPhoto(Boolean(t.requires_photo));
    setEditorOpen(true);
  }

  function applyQuickTemplate(tplKey: 'feed' | 'vaccine' | 'weigh' | 'moveClean' | 'repair') {
    const configs: Record<
      typeof tplKey,
      { type: TaskType; unit: string; priority: TaskPriority; titleFr: string; titleEn: string; photo: boolean }
    > = {
      feed: {
        type: 'feeding',
        unit: 'kg',
        priority: 'normal',
        titleFr: 'Distribution aliment',
        titleEn: 'Feed distribution',
        photo: false,
      },
      vaccine: {
        type: 'health',
        unit: 'dose',
        priority: 'high',
        titleFr: 'Vaccination / Contrôle sanitaire',
        titleEn: 'Vaccination / Health care',
        photo: false,
      },
      weigh: {
        type: 'checkup',
        unit: 'kg',
        priority: 'normal',
        titleFr: 'Pesée échantillon du lot',
        titleEn: 'Lot sample weighing',
        photo: false,
      },
      moveClean: {
        type: 'movement',
        unit: 'animaux',
        priority: 'normal',
        titleFr: 'Nettoyage & transfert bâtiment',
        titleEn: 'Cleaning & building transfer',
        photo: false,
      },
      repair: {
        type: 'maintenance',
        unit: '',
        priority: 'high',
        titleFr: 'Vérification & réparation matériel',
        titleEn: 'Equipment check & repair',
        photo: true,
      },
    };
    const cfg = configs[tplKey];
    setTaskType(cfg.type);
    setUnit(cfg.unit);
    setPriority(cfg.priority);
    setProductId('');
    setRequiresPhoto(cfg.photo);
    const lotSuffix = selectedLot ? ` — ${String(selectedLot.name)} (${String(selectedLot.code)})` : '';
    setTitle(`${locale === 'fr' ? cfg.titleFr : cfg.titleEn}${lotSuffix}`);
    setTitleManuallyEdited(false);
    setInstructionsText(defaultInstructionsFor(cfg.type, locale));
  }

  function handleCategoryChange(nextType: TaskType) {
    setTaskType(nextType);
    setProductId('');
    if (nextType === 'health') setUnit('dose');
    else if (nextType === 'feeding') setUnit('kg');
    if (!titleManuallyEdited) {
      setTitle(suggestedTitleFor(nextType, selectedLot, locale));
    }
    if (!editingTaskId) {
      setInstructionsText(defaultInstructionsFor(nextType, locale));
    }
  }

  function handleLotChange(nextLotId: string) {
    setLotId(nextLotId);
    setProductId('');
    const found = lots.find((l) => String(l.id) === nextLotId);
    if (found?.building_id) {
      setBuildingId(String(found.building_id));
    }
    if (!titleManuallyEdited && found) {
      setTitle(suggestedTitleFor(taskType, found, locale));
    }
  }

  function toggleReminderDay(day: number) {
    setReminderDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  }

  function toggleAssignee(userId: string) {
    if (editingTaskId) {
      setSelectedAssignees((prev) => (prev[0] === userId ? [] : [userId]));
      return;
    }
    setSelectedAssignees((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  function memberSpeciesLabels(m: TeamMember): { allSpecies: boolean; labels: string[]; speciesIds: string[] } {
    const scopes = Array.isArray(m.scopes) ? m.scopes : [];
    const spIds = Array.from(new Set(scopes.map((sc) => sc.species_id).filter(Boolean).map(String)));
    if (spIds.length === 0) {
      return { allSpecies: true, labels: [dict.tasks.allSpeciesAccess], speciesIds: [] };
    }
    const labels = spIds.map((id) => {
      const sp = speciesById.get(id);
      return sp ? (locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)) : id;
    });
    return { allSpecies: false, labels, speciesIds: spIds };
  }

  const scopeMismatchMembers = useMemo(() => {
    if (!selectedLotSpeciesId || selectedAssignees.length === 0) return [];
    return selectedAssignees
      .map((uid) => activeMembers.find((m) => m.user_id === uid))
      .filter((m): m is TeamMember => {
        if (!m) return false;
        const scopes = Array.isArray(m.scopes) ? m.scopes : [];
        const spIds = scopes.map((sc) => sc.species_id).filter(Boolean).map(String);
        if (spIds.length === 0) return false;
        return !spIds.includes(selectedLotSpeciesId);
      });
  }, [selectedLotSpeciesId, selectedAssignees, activeMembers]);

  // Build 7-day rolling calendar columns starting today
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return {
      key: toLocalDayKey(d),
      dateObj: d,
      label: d.toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-US', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
    };
  });
  const overdueTasks = tasks.filter((t) => String(t.status) === 'overdue');

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }

  async function runScheduler() {
    const res = await fetch('/api/cron/scheduler', { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      const msg =
        locale === 'fr'
          ? `Rappels envoyés : ${d.remindersDispatched}, Recommandations : ${d.recommendationsCreated}, Retards : ${d.overdueEscalated}`
          : `Reminders sent: ${d.remindersDispatched}, Recommendations: ${d.recommendationsCreated}, Overdue escalated: ${d.overdueEscalated}`;
      setSchedulerMsg(msg);
      toast.info(msg);
      await refresh();
    }
  }

  async function decide(taskId: string, decision: 'approve' | 'reject') {
    const res = await fetch(`/api/tasks/${taskId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reason: decision === 'reject' ? 'À reprendre' : '' }),
    });
    if (res.ok) {
      toast.success(decision === 'approve' ? dict.tasks.approveWork : dict.tasks.rejectWork);
      await refresh();
    } else {
      toast.error(locale === 'fr' ? 'Action impossible.' : 'Action failed.');
    }
  }

  async function quickReassign(taskId: string, nextUserId: string) {
    setReassigningId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedToUserId: nextUserId || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(String(d.message || 'Erreur'));
        return;
      }
      const targetMember = activeMembers.find((m) => m.user_id === nextUserId);
      if (targetMember) {
        toast.success(`${dict.tasks.taskReassigned} ${targetMember.full_name}.`);
      } else {
        toast.info(dict.tasks.taskUnassigned);
      }
      await refresh();
    } finally {
      setReassigningId(null);
    }
  }

  async function confirmDeleteTask() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tasks/${String(deleteTarget.id)}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(String(d.message || 'Erreur'));
        return;
      }
      toast.success(d.action === 'cancelled' ? dict.tasks.taskCancelled : dict.tasks.taskDeleted);
      setDeleteTarget(null);
      await refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function submitEditor(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const targetFarm = farmId || session?.farms[0]?.id;
    if (!targetFarm) return;

    const parsedSteps = instructionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const effectiveTitle = title.trim() || suggestedTitleFor(taskType, selectedLot, locale);
    const effectiveOffsets = reminderDays.length > 0 ? reminderDays : [0];

    setSaving(true);
    try {
      if (editingTaskId) {
        const res = await fetch(`/api/tasks/${editingTaskId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskType,
            title: effectiveTitle,
            lotId: lotId || null,
            buildingId: buildingId || null,
            productId: taskType === 'feeding' || taskType === 'health' ? productId || null : null,
            plannedQty: plannedQty !== '' ? Number(plannedQty) : null,
            unit: plannedQty !== '' ? unit : '',
            priority,
            dueAt: new Date(dueAt).toISOString(),
            assignedToUserId: selectedAssignees[0] || null,
            instructionsSteps: parsedSteps,
            requiresApproval,
            requiresPhoto,
            requiresQuantity: taskType === 'feeding' && (Boolean(productId) || plannedQty !== ''),
            reminderOffsetsDays: effectiveOffsets,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErr(String(d.message || 'Erreur'));
          return;
        }
        setEditorOpen(false);
        setEditingTaskId(null);
        toast.success(dict.tasks.taskUpdated);
        await refresh();
        return;
      }

      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmId: targetFarm,
          lotId: lotId || null,
          buildingId: buildingId || null,
          productId: taskType === 'feeding' || taskType === 'health' ? productId || null : null,
          taskType,
          title: effectiveTitle,
          plannedQty: plannedQty !== '' ? Number(plannedQty) : null,
          unit: plannedQty !== '' ? unit : '',
          priority,
          assignedToUserId: selectedAssignees.length === 1 ? selectedAssignees[0] : null,
          assignedToUserIds: selectedAssignees.length > 1 ? selectedAssignees : undefined,
          requiresApproval,
          requiresPhoto,
          requiresQuantity: taskType === 'feeding' && (Boolean(productId) || plannedQty !== ''),
          reminderOffsetsDays: effectiveOffsets,
          dueAt: new Date(dueAt).toISOString(),
          instructionsSteps: parsedSteps,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(d.message || 'Erreur'));
        return;
      }
      setEditorOpen(false);
      const count = Number(d.count || 1);
      toast.success(count > 1 ? `${count} ${dict.tasks.tasksCreatedMulti}` : dict.tasks.taskCreated);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  const typeTone = (tType: string): 'success' | 'danger' | 'warning' | 'sand' =>
    tType === 'feeding' ? 'success' : tType === 'health' ? 'danger' : tType === 'movement' ? 'warning' : 'sand';

  const canManageTasks = hasPermission('tasks.assign');
  const isEditableTask = (t: Record<string, unknown>) =>
    canManageTasks && t.status !== 'approved' && t.status !== 'cancelled';

  const categoryCards: Array<{ id: TaskType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'feeding', label: dict.tasks.types.feeding, icon: Utensils },
    { id: 'health', label: dict.tasks.types.health, icon: HeartPulse },
    { id: 'checkup', label: dict.tasks.types.checkup, icon: ClipboardCheck },
    { id: 'movement', label: dict.tasks.types.movement, icon: ArrowRightLeft },
    { id: 'maintenance', label: dict.tasks.types.maintenance, icon: Wrench },
  ];

  return (
    <AppShell requiredPermission="tasks.complete">
      <PageHeader
        title={dict.tasks.title}
        subtitle={dict.tasks.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="inline-flex rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'list' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" /> {dict.tasks.listView}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === 'week' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" /> {dict.tasks.weekView}
              </button>
            </div>
            {canManageTasks && (
              <>
                <Button variant="outline" onClick={() => void runScheduler()}>
                  <RefreshCw className="w-4 h-4" /> {dict.tasks.runScheduler}
                </Button>
                <Button onClick={() => openCreateModal()} data-testid="create-task-btn">
                  <Plus className="w-4 h-4" /> {dict.tasks.createTask}
                </Button>
              </>
            )}
          </div>
        }
      />

      {schedulerMsg && (
        <div className="mb-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] px-4 py-2.5 text-sm">
          {schedulerMsg}
        </div>
      )}

      {/* Domain Separation Filters: Category + Species + Employee + Status */}
      <div className="space-y-2.5 mb-5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: '', label: dict.tasks.allCategories },
              { id: 'feeding', label: dict.tasks.types.feeding },
              { id: 'health', label: dict.tasks.types.health },
              { id: 'movement', label: dict.tasks.types.movement },
              { id: 'checkup', label: dict.tasks.types.checkup },
              { id: 'maintenance', label: dict.tasks.types.maintenance },
            ] as const
          ).map((c) => (
            <button
              key={c.id || 'all-cat'}
              type="button"
              onClick={() => setTypeFilter(c.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                typeFilter === c.id
                  ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpeciesFilter('')}
            className={`min-h-[34px] px-3 rounded-full text-xs font-semibold border cursor-pointer ${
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
              className={`min-h-[34px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                speciesFilter === String(sp.code)
                  ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <SpeciesIcon species={String(sp.code)} className="w-3.5 h-3.5" />
              <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
            </button>
          ))}

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto shrink-0">
            {activeMembers.length > 0 && (
              <Select
                aria-label={dict.tasks.allEmployees}
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="flex-1 sm:flex-none sm:!w-auto min-h-[36px] py-1 text-xs"
              >
                <option value="">{dict.tasks.allEmployees}</option>
                <option value="__unassigned__">{dict.tasks.onlyUnassigned}</option>
                {activeMembers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            )}
            <Select
              aria-label={dict.common.status}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 sm:flex-none sm:!w-auto min-h-[36px] py-1 text-xs"
            >
              <option value="">{dict.common.all} ({dict.common.status})</option>
              <option value="todo">{dict.tasks.statuses.todo}</option>
              <option value="in_progress">{dict.tasks.statuses.in_progress}</option>
              <option value="overdue">{dict.tasks.statuses.overdue}</option>
              <option value="submitted">{dict.tasks.statuses.submitted}</option>
              <option value="approved">{dict.tasks.statuses.approved}</option>
            </Select>
          </div>
        </div>
      </div>

      {isLoading ? (
        <SkeletonTable rows={6} />
      ) : viewMode === 'week' ? (
        <div className="space-y-4">
          {overdueTasks.length > 0 && (
            <Card className="p-4 border-[var(--status-danger)] bg-[var(--status-danger-bg)]/30 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--status-danger-text)]">
                {dict.tasks.statuses.overdue} ({overdueTasks.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {overdueTasks.map((t) => (
                  <button
                    key={String(t.id)}
                    type="button"
                    onClick={() => isEditableTask(t) && openEditModal(t)}
                    className={`rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs space-y-1 text-left ${
                      isEditableTask(t) ? 'hover:border-[var(--brand-primary)] cursor-pointer transition-colors' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <SpeciesIcon species={String(t.species_code || 'custom')} className="w-4 h-4 shrink-0" />
                        <span className="font-bold truncate">{String(t.title)}</span>
                      </div>
                      {isEditableTask(t) && <Edit3 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {t.lot_code ? `${String(t.lot_code)} • ` : ''}{formatDateTime(String(t.due_at), locale)}
                    </p>
                    <p className="text-[11px] font-medium text-[var(--brand-forest)]">
                      {t.assigned_to_name ? `👤 ${String(t.assigned_to_name)}` : dict.tasks.unassigned}
                    </p>
                  </button>
                ))}
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            {weekDays.map((day, idx) => {
              const dayTasks = tasks.filter((t) => {
                if (String(t.status) === 'overdue') return false;
                return toLocalDayKey(new Date(String(t.due_at))) === day.key;
              });
              return (
                <Card
                  key={day.key}
                  className={`p-3 space-y-2.5 flex flex-col ${idx === 0 ? 'border-[var(--brand-primary)] bg-[var(--bg-surface)]' : 'bg-[var(--bg-subtle)]/50'}`}
                >
                  <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-[var(--border-subtle)]">
                    <span className="text-xs font-bold capitalize text-[var(--brand-forest)] truncate">{day.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge tone="sand">{dayTasks.length}</Badge>
                      {canManageTasks && (
                        <button
                          type="button"
                          aria-label={`${dict.tasks.createTask} ${day.key}`}
                          onClick={() => openCreateModal(`${day.key}T08:00`)}
                          className="w-6 h-6 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2 flex-1">
                    {dayTasks.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-muted)] py-3 text-center">{dict.common.none}</p>
                    ) : (
                      dayTasks.map((t) => (
                        <div
                          key={String(t.id)}
                          onClick={() => isEditableTask(t) && openEditModal(t)}
                          role={isEditableTask(t) ? 'button' : undefined}
                          tabIndex={isEditableTask(t) ? 0 : undefined}
                          onKeyDown={(e) => {
                            if (isEditableTask(t) && (e.key === 'Enter' || e.key === ' ')) {
                              e.preventDefault();
                              openEditModal(t);
                            }
                          }}
                          className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1.5 text-xs ${
                            isEditableTask(t) ? 'hover:border-[var(--brand-primary)] cursor-pointer transition-colors' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <SpeciesIcon species={String(t.species_code || 'custom')} className="w-4 h-4 shrink-0" />
                            <Badge tone={typeTone(String(t.task_type))} className="text-[10px]">
                              {dict.tasks.types[String(t.task_type) as keyof typeof dict.tasks.types] || String(t.task_type)}
                            </Badge>
                          </div>
                          <p className="font-bold leading-snug">{String(t.title)}</p>
                          {Boolean(t.lot_code) && (
                            <p className="text-[11px] text-[var(--text-muted)] font-mono">{String(t.lot_code)}</p>
                          )}
                          <p className="text-[11px] text-[var(--brand-forest)] truncate">
                            {t.assigned_to_name ? `👤 ${String(t.assigned_to_name)}` : dict.tasks.unassigned}
                          </p>
                          {(t.status === 'submitted' || t.status === 'partially_completed') && hasPermission('tasks.approve') && (
                            <Button
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                void decide(String(t.id), 'approve');
                              }}
                              className="w-full"
                            >
                              <Check className="w-3 h-3" /> {dict.tasks.approveWork}
                            </Button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      ) : tasks.length === 0 ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm text-[var(--text-muted)]">{dict.common.noResults}</p>
          {canManageTasks && (
            <Button size="sm" onClick={() => openCreateModal()}>
              <Plus className="w-4 h-4" /> {dict.tasks.createTask}
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {tasks.map((t) => {
            const sub = t.latest_submission as Record<string, unknown> | null;
            const remList = Array.isArray(t.reminder_offsets_days)
              ? (t.reminder_offsets_days as number[])
                  .map((d) => (d === 0 ? dict.tasks.reminderChips.day0 : `J-${d}`))
                  .join(', ')
              : null;
            const editable = isEditableTask(t);
            const taskId = String(t.id);
            const isPriorityElevated = t.priority === 'urgent' || t.priority === 'high';
            return (
              <Card
                key={taskId}
                data-testid={`task-card-${taskId}`}
                className="p-4 flex flex-col gap-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <SpeciesIcon species={String(t.species_code || 'custom')} withBadge className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={typeTone(String(t.task_type))}>
                          {dict.tasks.types[String(t.task_type) as keyof typeof dict.tasks.types] || String(t.task_type)}
                        </Badge>
                        <h3 className="font-bold text-sm">{String(t.title)}</h3>
                        <Badge
                          tone={
                            t.status === 'approved'
                              ? 'success'
                              : t.status === 'overdue' || t.status === 'blocked'
                                ? 'danger'
                                : t.status === 'submitted' || t.status === 'partially_completed'
                                  ? 'warning'
                                  : 'neutral'
                          }
                        >
                          {dict.tasks.statuses[String(t.status) as keyof typeof dict.tasks.statuses] || String(t.status)}
                        </Badge>
                        {isPriorityElevated && (
                          <Badge tone={t.priority === 'urgent' ? 'danger' : 'warning'}>
                            {dict.tasks.priorities[String(t.priority) as TaskPriority]}
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs text-[var(--text-muted)]">
                        {t.species_name_fr ? `${locale === 'fr' ? String(t.species_name_fr) : String(t.species_name_en)} • ` : ''}
                        {t.lot_code ? `${String(t.lot_code)} • ` : ''}
                        {t.building_name ? `${String(t.building_name)} • ` : ''}
                        {formatDateTime(String(t.due_at), locale)}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-[var(--text-muted)]">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                            t.assigned_to_name
                              ? 'bg-[var(--status-success-bg)] text-[var(--brand-forest)]'
                              : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                          }`}
                        >
                          <UserCheck className="w-3 h-3" />
                          {t.assigned_to_name ? String(t.assigned_to_name) : dict.tasks.unassigned}
                        </span>

                        {Boolean(t.product_name || t.planned_qty) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[var(--text-primary)] font-medium">
                            <Package className="w-3 h-3 text-[var(--brand-primary)]" />
                            {t.product_name ? String(t.product_name) : dict.tasks.plannedQty}
                            {t.planned_qty !== null && t.planned_qty !== undefined
                              ? ` (${Number(t.planned_qty)} ${String(t.unit || '')})`
                              : ''}
                          </span>
                        )}

                        {remList && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2.5 py-0.5">
                            <Bell className="w-3 h-3" /> {remList}
                          </span>
                        )}
                      </div>

                      {sub && (
                        <div className="mt-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 space-y-1">
                          <p className="text-xs text-[var(--brand-primary)] font-medium">
                            {sub.actual_qty !== null ? `${dict.tasks.actualQty} : ${String(sub.actual_qty)} ${String(t.unit || '')}` : ''}{' '}
                            {sub.notes ? `— ${String(sub.notes)}` : ''}
                          </p>
                          {Array.isArray(sub.evidence_file_ids) && sub.evidence_file_ids.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {(sub.evidence_file_ids as string[]).map((fid) => (
                                <PhotoThumb
                                  key={fid}
                                  fileId={fid}
                                  label={dict.worker.viewPhoto}
                                  caption={String(t.title)}
                                  meta={`${t.lot_code ? `${String(t.lot_code)} • ` : ''}${formatDateTime(String(t.due_at), locale)}`}
                                  size="sm"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Direct Management Controls: Reassign, Edit, Delete, Approve */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {editable && activeMembers.length > 0 && (
                      <div className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-2.5 pr-1 py-0.5">
                        <Send className="w-3.5 h-3.5 text-[var(--brand-primary)] shrink-0" />
                        <select
                          aria-label={`${dict.tasks.sendToEmployee} (${String(t.title)})`}
                          data-testid={`task-reassign-${taskId}`}
                          disabled={reassigningId === taskId}
                          value={String(t.assigned_to_user_id || '')}
                          onChange={(e) => void quickReassign(taskId, e.target.value)}
                          className="h-[34px] bg-transparent text-xs font-semibold text-[var(--text-primary)] pr-2 focus:outline-none cursor-pointer max-w-[170px]"
                        >
                          <option value="">{dict.tasks.unassigned}</option>
                          {activeMembers.map((m) => (
                            <option key={m.user_id} value={m.user_id}>
                              {m.full_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {editable && (
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid={`task-edit-${taskId}`}
                        onClick={() => openEditModal(t)}
                      >
                        <Edit3 className="w-3.5 h-3.5" /> {dict.common.edit}
                      </Button>
                    )}

                    {editable && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${dict.tasks.deleteTask} ${String(t.title)}`}
                        data-testid={`task-delete-${taskId}`}
                        onClick={() => setDeleteTarget(t)}
                        className="text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]/60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}

                    {(t.status === 'submitted' || t.status === 'partially_completed') && hasPermission('tasks.approve') && (
                      <>
                        <Button size="sm" onClick={() => void decide(taskId, 'approve')}>
                          <Check className="w-4 h-4" /> {dict.tasks.approveWork}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void decide(taskId, 'reject')}>
                          <XCircle className="w-4 h-4" /> {dict.tasks.rejectWork}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Ultra-Intuitive Guided Create / Edit Task Modal */}
      <Modal
        open={editorOpen}
        onOpenChange={(o) => {
          setEditorOpen(o);
          if (!o) setEditingTaskId(null);
        }}
        title={editingTaskId ? dict.tasks.editTask : dict.tasks.createTask}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitEditor} className="space-y-5">
          {err && (
            <div className="rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm font-medium">
              {err}
            </div>
          )}

          {/* 1-Click Quick Templates (Create mode) */}
          {!editingTaskId && (
            <div className="rounded-2xl border border-[var(--brand-primary)]/25 bg-[var(--status-success-bg)]/35 p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-forest)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                {dict.tasks.quickTemplatesTitle}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: 'feed', label: dict.tasks.templates.feed, icon: Utensils },
                    { key: 'vaccine', label: dict.tasks.templates.vaccine, icon: HeartPulse },
                    { key: 'weigh', label: dict.tasks.templates.weigh, icon: Scale },
                    { key: 'moveClean', label: dict.tasks.templates.moveClean, icon: ArrowRightLeft },
                    { key: 'repair', label: dict.tasks.templates.repair, icon: Wrench },
                  ] as const
                ).map((tpl) => {
                  const Icon = tpl.icon;
                  return (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => applyQuickTemplate(tpl.key)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-forest)] cursor-pointer transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 1: What? */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {dict.tasks.sectionWhat}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {categoryCards.map((c) => {
                const Icon = c.icon;
                const active = taskType === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleCategoryChange(c.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-xs font-semibold cursor-pointer transition-all ${
                      active
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-xs'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-center leading-tight">{c.label}</span>
                  </button>
                );
              })}
            </div>

            <Field label={locale === 'fr' ? 'Nom simple de la tâche' : 'Clear task title'} required>
              <Input
                required
                data-testid="task-title-input"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleManuallyEdited(true);
                }}
                placeholder={dict.tasks.titlePlaceholder}
              />
            </Field>
          </div>

          {/* Section 2: Where & Product/Quantity */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {dict.tasks.sectionWhere}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={dict.livestock.lotName}>
                <Select value={lotId} onChange={(e) => handleLotChange(e.target.value)}>
                  <option value="">{dict.common.none}</option>
                  {lots.map((l) => (
                    <option key={String(l.id)} value={String(l.id)}>
                      {String(l.code)} — {String(l.name)} ({locale === 'fr' ? String(l.species_name_fr) : String(l.species_name_en)} • {String(l.living_count)})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={dict.tasks.buildingLabel}>
                <Select value={buildingId} onChange={(e) => setBuildingId(e.target.value)}>
                  <option value="">{dict.common.none}</option>
                  {buildings.map((b) => (
                    <option key={String(b.id)} value={String(b.id)}>
                      {String(b.code)} — {String(b.name)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {(taskType === 'feeding' || taskType === 'health') && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                <Field
                  label={
                    taskType === 'feeding'
                      ? dict.inventory.categories.feed
                      : `${dict.inventory.categories.vaccine} / ${dict.inventory.categories.veterinary}`
                  }
                >
                  <Select
                    value={productId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setProductId(nextId);
                      const prod = compatibleProducts.find((p) => String(p.id) === nextId);
                      if (prod?.unit) setUnit(String(prod.unit));
                    }}
                  >
                    <option value="">{dict.common.none}</option>
                    {compatibleProducts.map((pr) => (
                      <option key={String(pr.id)} value={String(pr.id)}>
                        {String(pr.name)} ({String(pr.unit)})
                      </option>
                    ))}
                  </Select>
                </Field>

                {taskType === 'feeding' && selectedLotLiving > 0 && (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        {dict.tasks.rationHelperLabel} ({selectedLotLiving} {locale === 'fr' ? 'animaux' : 'animals'})
                      </label>
                      <Input
                        type="number"
                        step="0.05"
                        min={0}
                        value={perAnimalQty}
                        onChange={(e) => setPerAnimalQty(e.target.value)}
                        placeholder={locale === 'fr' ? 'Ex : 1.5 kg/animal' : 'e.g. 1.5 kg/animal'}
                        className="min-h-[36px] text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const per = Number(perAnimalQty);
                        if (Number.isFinite(per) && per > 0) {
                          setPlannedQty(String(Math.round(per * selectedLotLiving * 10) / 10));
                        }
                      }}
                    >
                      {dict.tasks.rationApplyBtn}
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <Field label={dict.tasks.plannedQty}>
                    <Input
                      type="number"
                      step="0.1"
                      min={0}
                      value={plannedQty}
                      onChange={(e) => setPlannedQty(e.target.value)}
                      placeholder="Ex : 25"
                    />
                  </Field>
                  <Field label={locale === 'fr' ? 'Unité' : 'Unit'}>
                    <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
                  </Field>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: When, Priority & Visual Reminder Chips */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {dict.tasks.sectionWhen}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'today', label: dict.tasks.quickDates.today },
                  { id: 'tomorrow', label: dict.tasks.quickDates.tomorrowMorning },
                  { id: 'in3', label: dict.tasks.quickDates.in3Days },
                  { id: 'in7', label: dict.tasks.quickDates.nextWeek },
                ] as const
              ).map((qd) => (
                <button
                  key={qd.id}
                  type="button"
                  onClick={() => setDueAt(quickDatePreset(qd.id))}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--brand-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                >
                  {qd.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={dict.common.date} required>
                <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} required />
              </Field>
              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-[var(--text-primary)]">
                  {locale === 'fr' ? 'Priorité' : 'Priority'}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'normal', 'high', 'urgent'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`min-h-[44px] rounded-[10px] border text-xs font-semibold cursor-pointer transition-colors ${
                        priority === p
                          ? p === 'urgent'
                            ? 'bg-[var(--status-danger)] text-white border-[var(--status-danger)]'
                            : p === 'high'
                              ? 'bg-[var(--status-warning)] text-white border-[var(--status-warning)]'
                              : 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {dict.tasks.priorities[p]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--text-muted)]">
                {dict.tasks.remindersLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { d: 0, label: dict.tasks.reminderChips.day0 },
                    { d: 1, label: dict.tasks.reminderChips.day1 },
                    { d: 3, label: dict.tasks.reminderChips.day3 },
                    { d: 7, label: dict.tasks.reminderChips.day7 },
                  ] as const
                ).map((chip) => {
                  const active = reminderDays.includes(chip.d);
                  return (
                    <button
                      key={chip.d}
                      type="button"
                      onClick={() => toggleReminderDay(chip.d)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <Bell className="w-3 h-3" />
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 4: Employee Assignment Cards */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                {dict.tasks.sectionWho}
              </p>
              {selectedAssignees.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAssignees([])}
                  className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {dict.tasks.unassigned}
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {editingTaskId ? dict.tasks.assignEditHint : dict.tasks.assignModeHint}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {activeMembers.map((m) => {
                const selected = selectedAssignees.includes(m.user_id);
                const spInfo = memberSpeciesLabels(m);
                const incompatible =
                  Boolean(selectedLotSpeciesId) &&
                  !spInfo.allSpecies &&
                  !spInfo.speciesIds.includes(selectedLotSpeciesId);
                return (
                  <button
                    key={m.user_id}
                    type="button"
                    data-testid={`assignee-card-${m.user_id}`}
                    onClick={() => toggleAssignee(m.user_id)}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)]/55 ring-1 ring-[var(--brand-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-[var(--text-primary)] truncate">{m.full_name}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {locale === 'fr' ? m.role_name_fr : m.role_name_en}
                        {m.username ? ` • @${m.username}` : ''}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {spInfo.labels.map((lbl) => (
                          <span
                            key={lbl}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              incompatible
                                ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                            }`}
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span
                      className={`h-5 w-5 rounded-full border inline-flex items-center justify-center shrink-0 mt-0.5 ${
                        selected
                          ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {scopeMismatchMembers.length > 0 && selectedLot && (
              <div className="rounded-xl border border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] p-3 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {dict.tasks.scopeWarningPrefix}{' '}
                    <strong>
                      {locale === 'fr' ? String(selectedLot.species_name_fr) : String(selectedLot.species_name_en)}
                    </strong>{' '}
                    ({scopeMismatchMembers.map((m) => m.full_name).join(', ')}).
                  </p>
                  <p className="mt-0.5">
                    {dict.tasks.scopeWarningSuffix}{' '}
                    <Link href="/settings" className="underline font-semibold" onClick={() => setEditorOpen(false)}>
                      {dict.nav.settings} →
                    </Link>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Section 5: Instructions & Verification Options */}
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
              {dict.tasks.sectionInstructions}
            </p>
            <Field label={dict.tasks.instructions} hint={dict.tasks.instructionsHint}>
              <Textarea
                rows={3}
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresApproval}
                  onChange={(e) => setRequiresApproval(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                <span>{dict.tasks.requireApprovalLabel}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresPhoto}
                  onChange={(e) => setRequiresPhoto(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                <span>{dict.tasks.requirePhotoLabel}</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={saving} data-testid="task-submit-btn">
              <Send className="w-4 h-4" />
              {saving
                ? dict.common.saving
                : editingTaskId
                  ? dict.common.save
                  : selectedAssignees.length > 1
                    ? `${dict.tasks.multiSendButton} (${selectedAssignees.length})`
                    : dict.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete / Cancel Task Modal */}
      <Modal
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={dict.tasks.confirmDeleteTask}
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-primary)]">
              <strong>{String(deleteTarget.title)}</strong>
              {deleteTarget.lot_code ? ` (${String(deleteTarget.lot_code)})` : ''}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {locale === 'fr'
                ? 'Si la tâche n’a pas encore été soumise, elle sera supprimée immédiatement. Sinon, elle sera annulée tout en conservant son historique.'
                : 'If the task has not been submitted yet, it will be deleted immediately. Otherwise it will be cancelled while preserving history.'}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
                {dict.common.cancel}
              </Button>
              <Button type="button" variant="danger" disabled={deleting} onClick={() => void confirmDeleteTask()}>
                <Trash2 className="w-4 h-4" /> {dict.tasks.deleteTask}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
