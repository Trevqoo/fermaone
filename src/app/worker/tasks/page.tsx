'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Play, AlertTriangle, Clock } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, SkeletonCards } from '@/components/ui/primitives';
import { PhotoUploadField } from '@/components/ui/PhotoUploadField';
import { useToast } from '@/components/ui/Toaster';
import { formatDate } from '@/lib/format/dates';
import { queueOfflineOperation, refreshOfflineBootstrap } from '@/lib/offline/sync-client';
import { getOfflineDb } from '@/lib/offline/db';

export default function WorkerTasksPage() {
  const { session, dict, locale, isOnline } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data: tasks, isLoading } = useQuery({
    queryKey: ['worker-tasks', session?.user.id, isOnline],
    queryFn: async () => {
      if (isOnline) {
        const res = await fetch('/api/tasks?mine=1');
        if (res.ok) {
          const d = await res.json();
          if (session?.user.id) void refreshOfflineBootstrap(session.user.id);
          return d.tasks as Array<Record<string, unknown>>;
        }
      }
      const db = getOfflineDb();
      if (db && session?.user.id) {
        const cached = await db.cachedTasks.where('userId').equals(session.user.id).toArray();
        return cached as unknown as Array<Record<string, unknown>>;
      }
      return [];
    },
    enabled: !!session,
  });

  const [activeTask, setActiveTask] = useState<Record<string, unknown> | null>(null);
  const [outcome, setOutcome] = useState<'completed' | 'partially_completed' | 'blocked'>('completed');
  const [actualQty, setActualQty] = useState('');
  const [departedQty, setDepartedQty] = useState('');
  const [arrivedQty, setArrivedQty] = useState('');
  const [discrepancyReason, setDiscrepancyReason] = useState('');
  const [notes, setNotes] = useState('');
  const [photoFileId, setPhotoFileId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [feedback, setFeedback] = useState<{ mode: 'online' | 'offline'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function openSubmitModal(
    t: Record<string, unknown>,
    nextOutcome: 'completed' | 'partially_completed' | 'blocked',
  ) {
    setActiveTask(t);
    setOutcome(nextOutcome);
    const defQty = t.planned_qty ? String(t.planned_qty) : '';
    setActualQty(nextOutcome === 'completed' ? defQty : '');
    setDepartedQty(defQty);
    setArrivedQty(defQty);
    setDiscrepancyReason('');
    setNotes('');
    setPhotoFileId(null);
    setPhotoError('');
  }

  async function startWork(taskId: string) {
    if (!isOnline) return;
    await fetch(`/api/tasks/${taskId}/start`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['worker-tasks'] });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTask || !session) return;
    setPhotoError('');
    if (Boolean(activeTask.requires_photo) && isOnline && outcome !== 'blocked' && !photoFileId) {
      setPhotoError(dict.worker.attachPhotoRequired);
      return;
    }
    const isMovementTask = activeTask.task_type === 'movement' && Boolean(activeTask.movement_id);
    const depNum = isMovementTask && departedQty !== '' ? Number(departedQty) : null;
    const arrNum = isMovementTask && arrivedQty !== '' ? Number(arrivedQty) : null;
    if (isMovementTask && outcome !== 'blocked' && depNum !== null && arrNum !== null) {
      if (arrNum > depNum) {
        setPhotoError(locale === 'fr' ? 'Les arrivés ne peuvent pas dépasser les sortis.' : 'Arrived cannot exceed departed.');
        return;
      }
      if (depNum > arrNum && !discrepancyReason.trim()) {
        setPhotoError(dict.brain.discrepancyReasonLabel);
        return;
      }
    }
    setSubmitting(true);
    try {
      const payload = {
        outcome,
        actualQty: isMovementTask ? arrNum : actualQty !== '' ? Number(actualQty) : null,
        departedQty: isMovementTask ? depNum : null,
        arrivedQty: isMovementTask ? arrNum : null,
        discrepancyReason: isMovementTask ? discrepancyReason : '',
        notes,
        evidenceFileIds: photoFileId ? [photoFileId] : [],
        expectedVersion: Number(activeTask.version || 1),
      };

      if (isOnline) {
        const res = await fetch(`/api/tasks/${activeTask.id}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const msg = `${dict.tasks.workSaved} — ${dict.common.sentToManager}`;
          setFeedback({ mode: 'online', text: msg });
          toast.success(msg);
          setActiveTask(null);
          await queryClient.invalidateQueries({ queryKey: ['worker-tasks'] });
          await queryClient.invalidateQueries({ queryKey: ['employee-shell-today-tasks'] });
          return;
        }
        const errData = await res.json().catch(() => ({}));
        setPhotoError(String(errData.message || 'Erreur'));
        return;
      }

      // Offline durable queue
      await queueOfflineOperation({
        organizationId: session.organization.id,
        farmId: String(activeTask.farm_id || session.activeFarmId || session.farms[0]?.id),
        userId: session.user.id,
        entityType: 'task',
        entityId: String(activeTask.id),
        expectedVersion: Number(activeTask.version || 1),
        action: 'submit_task',
        payload,
      });
      setFeedback({
        mode: 'offline',
        text: `${dict.common.savedOnDevice} — ${dict.common.pendingSync}`,
      });
      setActiveTask(null);
    } finally {
      setSubmitting(false);
    }
  }

  const list = tasks || [];
  const endOfTodayMs = (() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  })();
  const isFutureDue = (t: Record<string, unknown>) =>
    Boolean(t.due_at) && new Date(String(t.due_at)).getTime() > endOfTodayMs;

  const urgent = list.filter(
    (t) =>
      (t.priority === 'urgent' || t.status === 'overdue') &&
      t.status !== 'approved' &&
      t.status !== 'submitted',
  );
  const today = list.filter(
    (t) => !urgent.includes(t) && ['todo', 'in_progress'].includes(String(t.status)) && !isFutureDue(t),
  );
  const upcoming = list.filter(
    (t) => !urgent.includes(t) && ['todo', 'in_progress'].includes(String(t.status)) && isFutureDue(t),
  );
  const done = list.filter((t) => ['submitted', 'partially_completed', 'approved', 'blocked'].includes(String(t.status)));

  const renderCard = (t: Record<string, unknown>) => {
    const steps = Array.isArray(t.instructions_steps) ? (t.instructions_steps as string[]) : [];
    const isFinished = ['submitted', 'approved'].includes(String(t.status));
    const metaParts = [
      t.building_name ? String(t.building_name) : null,
      t.animal_count_snapshot
        ? `${String(t.animal_count_snapshot)} ${locale === 'fr' ? 'animaux' : 'animals'}`
        : null,
      isFutureDue(t) ? `${dict.common.date} : ${formatDate(String(t.due_at), locale)}` : null,
    ].filter(Boolean);
    return (
      <Card key={String(t.id)} className="p-4 space-y-3" data-testid={`worker-task-${t.id}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SpeciesIcon species={String(t.species_code || 'custom')} withBadge className="w-7 h-7" />
            <div className="min-w-0">
              <p className="font-bold text-base">
                {t.lot_code ? `${String(t.lot_code)} — ` : ''}
                {t.lot_name
                  ? String(t.lot_name)
                  : dict.tasks.types[String(t.task_type) as keyof typeof dict.tasks.types] || String(t.title)}
              </p>
              {metaParts.length > 0 && (
                <p className="text-xs text-[var(--text-muted)]">{metaParts.join(' • ')}</p>
              )}
            </div>
          </div>
          <Badge
            tone={t.status === 'approved' ? 'success' : t.priority === 'urgent' || t.status === 'overdue' ? 'danger' : 'warning'}
            className="shrink-0 whitespace-nowrap"
          >
            {dict.tasks.statuses[String(t.status) as keyof typeof dict.tasks.statuses] || String(t.status)}
          </Badge>
        </div>

        <div className="rounded-xl bg-[var(--bg-canvas)] p-3 space-y-1.5">
          <p className="font-semibold text-sm text-[var(--brand-forest)]">{String(t.title)}</p>
          {Boolean(t.planned_qty) && (
            <p className="text-xs font-medium">
              {dict.tasks.plannedQty}: <strong className="tabular-nums">{String(t.planned_qty)} {String(t.unit || '')}</strong>
            </p>
          )}
          {steps.length > 0 && (
            <ol className="list-decimal list-inside text-xs space-y-1 text-[var(--text-primary)] pt-1">
              {steps.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ol>
          )}
        </div>

        {!isFinished && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {t.status === 'todo' && (
              <Button variant="outline" size="md" onClick={() => void startWork(String(t.id))}>
                <Play className="w-4 h-4 shrink-0" /> {dict.tasks.startWork}
              </Button>
            )}
            <Button
              size="md"
              onClick={() => openSubmitModal(t, 'completed')}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {dict.tasks.markDone}
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => openSubmitModal(t, 'partially_completed')}
            >
              <Clock className="w-4 h-4 shrink-0" /> {dict.tasks.markPartial}
            </Button>
            <Button
              variant="danger"
              size="md"
              onClick={() => openSubmitModal(t, 'blocked')}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" /> {dict.tasks.cannotDo}
            </Button>
          </div>
        )}
      </Card>
    );
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[var(--brand-forest)]">
            {dict.worker.greeting} {session?.user.fullName.split(' ')[0]}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">{dict.worker.todaySubtitle}</p>
        </div>

        {feedback && (
          <div
            data-testid="worker-sync-feedback"
            className={`rounded-xl p-3.5 text-sm font-semibold ${
              feedback.mode === 'online'
                ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {isLoading ? (
          <SkeletonCards count={3} cols="grid-cols-1" />
        ) : list.length === 0 ? (
          <Card className="p-8 text-center text-sm text-[var(--text-muted)]">{dict.worker.noTasksToday}</Card>
        ) : (
          <>
            {urgent.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--status-danger-text)]">
                  {dict.tasks.urgent} ({urgent.length})
                </h2>
                {urgent.map(renderCard)}
              </section>
            )}
            {today.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--brand-forest)]">
                  {dict.tasks.today} ({today.length})
                </h2>
                {today.map(renderCard)}
              </section>
            )}
            {upcoming.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  {dict.tasks.upcoming} ({upcoming.length})
                </h2>
                {upcoming.map(renderCard)}
              </section>
            )}
            {done.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  {dict.tasks.completed} ({done.length})
                </h2>
                {done.map(renderCard)}
              </section>
            )}
          </>
        )}
      </div>

      <Modal
        open={!!activeTask}
        onOpenChange={(o) => !o && setActiveTask(null)}
        title={
          outcome === 'completed'
            ? dict.tasks.markDone
            : outcome === 'partially_completed'
              ? dict.tasks.markPartial
              : dict.tasks.cannotDo
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {activeTask?.task_type === 'movement' && Boolean(activeTask?.movement_id) && outcome !== 'blocked' ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="text-xs font-bold text-[var(--brand-forest)]">{dict.brain.workerReconcileTitle}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label={dict.brain.departedQtyLabel} required>
                  <Input
                    type="number"
                    min={0}
                    required
                    value={departedQty}
                    onChange={(e) => setDepartedQty(e.target.value)}
                  />
                </Field>
                <Field label={dict.brain.arrivedQtyLabel} required>
                  <Input
                    type="number"
                    min={0}
                    required
                    value={arrivedQty}
                    onChange={(e) => setArrivedQty(e.target.value)}
                  />
                </Field>
              </div>
              {departedQty !== '' && arrivedQty !== '' && Number(departedQty) > Number(arrivedQty) && (
                <Field label={dict.brain.discrepancyReasonLabel} required>
                  <Input
                    required
                    value={discrepancyReason}
                    onChange={(e) => setDiscrepancyReason(e.target.value)}
                  />
                </Field>
              )}
            </div>
          ) : (Boolean(activeTask?.requires_quantity) || Number(activeTask?.planned_qty || 0) > 0) && outcome !== 'blocked' ? (
            <Field label={`${dict.tasks.actualQty} (${String(activeTask?.unit || 'kg')})`} required={Boolean(activeTask?.requires_quantity)}>
              <Input
                type="number"
                step="0.01"
                min={0}
                required={Boolean(activeTask?.requires_quantity)}
                value={actualQty}
                onChange={(e) => setActualQty(e.target.value)}
              />
            </Field>
          ) : null}
          <Field label={outcome === 'blocked' ? dict.common.reason : dict.common.notes} required={outcome !== 'completed'}>
            <Input
              required={outcome !== 'completed'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={locale === 'fr' ? 'Votre observation courte...' : 'Short note...'}
            />
          </Field>
          {isOnline && (
            <PhotoUploadField
              value={photoFileId}
              onChange={(id) => {
                setPhotoFileId(id);
                if (id) setPhotoError('');
              }}
              label={Boolean(activeTask?.requires_photo) ? dict.worker.attachPhotoRequired : dict.worker.attachPhoto}
              uploadingLabel={dict.worker.uploadingPhoto}
              attachedLabel={dict.worker.photoAttached}
              removeLabel={dict.worker.removePhoto}
              required={Boolean(activeTask?.requires_photo) && outcome !== 'blocked'}
            />
          )}
          {photoError && (
            <p className="text-xs text-[var(--status-danger-text)] font-medium">{photoError}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setActiveTask(null)}>{dict.common.cancel}</Button>
            <Button type="submit" disabled={submitting}>{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
