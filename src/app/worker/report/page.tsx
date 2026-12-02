'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HeartPulse, Wrench } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { PhotoUploadField } from '@/components/ui/PhotoUploadField';
import { useToast } from '@/components/ui/Toaster';

const HEALTH_SYMPTOMS = [
  { fr: 'Toux / respiration difficile', en: 'Cough / labored breathing' },
  { fr: 'Diarrhée observée', en: 'Diarrhea observed' },
  { fr: 'Boiterie / blessure', en: 'Lameness / injury' },
  { fr: 'Baisse d’appétit', en: 'Reduced appetite' },
  { fr: 'Animal abattu / isolé', en: 'Lethargic / isolated animal' },
];

const EQUIPMENT_ISSUES = [
  { fr: 'Fuite abreuvoir / eau', en: 'Drinker / water leak' },
  { fr: 'Mangeoire cassée', en: 'Broken feeder' },
  { fr: 'Clôture / porte endommagée', en: 'Damaged fence / door' },
  { fr: 'Éclairage / ventilation HS', en: 'Lighting / ventilation issue' },
];

function WorkerReportContent() {
  const searchParams = useSearchParams();
  const paramLotId = searchParams.get('lotId') || '';
  const { session, dict, locale } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data: lotsData } = useQuery({
    queryKey: ['worker-lots'],
    queryFn: async () => (await fetch('/api/lots')).json(),
    enabled: !!session,
  });

  const [reportKind, setReportKind] = useState<'health' | 'equipment'>('health');
  const [lotId, setLotId] = useState('');
  const [title, setTitle] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [severity, setSeverity] = useState<'low' | 'moderate' | 'high' | 'critical'>('moderate');
  const [affectedCount, setAffectedCount] = useState(1);
  const [photoFileId, setPhotoFileId] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState('');
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const lots = (lotsData?.lots || []) as Array<Record<string, unknown>>;
  const selectedLotId = lotId || paramLotId || String(lots[0]?.id || '');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSavedMsg('');
    setSubmitting(true);
    try {
      if (reportKind === 'equipment') {
        const res = await fetch('/api/worker/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lotId: selectedLotId || null,
            title,
            description: symptoms,
            photoFileId,
          }),
        });
        const d = await res.json();
        if (!res.ok) {
          setErr(d.message || 'Erreur');
          return;
        }
        const msg =
          locale === 'fr'
            ? 'Incident matériel signalé — Tâche urgente envoyée au responsable.'
            : 'Equipment issue reported — Urgent task sent to manager.';
        setSavedMsg(msg);
        toast.success(msg);
        setTitle('');
        setSymptoms('');
        setPhotoFileId(null);
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
        await queryClient.invalidateQueries({ queryKey: ['worker-tasks'] });
        return;
      }

      if (!selectedLotId) {
        setErr(locale === 'fr' ? 'Veuillez sélectionner un lot.' : 'Please select a lot.');
        return;
      }
      const res = await fetch('/api/health/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lotId: selectedLotId,
          title,
          symptoms,
          affectedCount: Number(affectedCount),
          severity,
          photoFileId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur');
        return;
      }
      const msg =
        locale === 'fr'
          ? 'Alerte sanitaire enregistrée — Envoyée au responsable et au vétérinaire.'
          : 'Health alert saved — Sent to manager and veterinarian.';
      setSavedMsg(msg);
      toast.success(msg);
      setTitle('');
      setSymptoms('');
      setAffectedCount(1);
      setSeverity('moderate');
      setPhotoFileId(null);
      await queryClient.invalidateQueries({ queryKey: ['health-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['worker-lots'] });
    } finally {
      setSubmitting(false);
    }
  }

  const chips = reportKind === 'health' ? HEALTH_SYMPTOMS : EQUIPMENT_ISSUES;

  return (
    <AppShell>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold">{dict.worker.reportProblemTitle}</h1>
          <p className="text-sm text-[var(--text-muted)]">{dict.worker.reportProblemSubtitle}</p>
        </div>

        {/* Report Type Switcher: Health Case vs Equipment/Facility Defect */}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={dict.worker.reportProblemTitle}>
          <button
            type="button"
            onClick={() => {
              setReportKind('health');
              setErr('');
              setSavedMsg('');
            }}
            className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              reportKind === 'health'
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <HeartPulse className="w-4 h-4 shrink-0" />
            <span>{locale === 'fr' ? 'Santé / Animal' : 'Animal Health'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setReportKind('equipment');
              setErr('');
              setSavedMsg('');
            }}
            className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              reportKind === 'equipment'
                ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Wrench className="w-4 h-4 shrink-0" />
            <span>{locale === 'fr' ? 'Matériel / Bâtiment' : 'Equipment / Facility'}</span>
          </button>
        </div>

        <Card className="p-5">
          {savedMsg && (
            <div className="mb-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm font-medium">
              {savedMsg}
            </div>
          )}
          {err && (
            <div className="mb-4 rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">
              {err}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label={dict.livestock.lotName} required={reportKind === 'health'}>
              <Select value={selectedLotId} onChange={(e) => setLotId(e.target.value)}>
                {reportKind === 'equipment' && (
                  <option value="">{locale === 'fr' ? 'Bâtiment / général' : 'Building / general'}</option>
                )}
                {lots.map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {String(l.code)} — {String(l.name)} ({String(l.living_count)})
                  </option>
                ))}
              </Select>
            </Field>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-muted)]">
                {reportKind === 'health'
                  ? dict.worker.quickSymptoms
                  : locale === 'fr'
                    ? 'Pannes fréquentes'
                    : 'Common equipment issues'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((s) => {
                  const label = locale === 'fr' ? s.fr : s.en;
                  return (
                    <button
                      key={s.fr}
                      type="button"
                      onClick={() => {
                        setTitle(label);
                        setSymptoms((prev) => (prev ? `${prev}\n${label}` : label));
                      }}
                      className="min-h-[34px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium hover:bg-[var(--bg-sand)] cursor-pointer"
                    >
                      + {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <Field label={locale === 'fr' ? 'Sujet / Problème' : 'Issue / Subject'} required>
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  reportKind === 'health'
                    ? locale === 'fr'
                      ? 'Ex : Animal abattu / toux'
                      : 'e.g. Lethargic animal / cough'
                    : locale === 'fr'
                      ? 'Ex : Fuite abreuvoir loge 2'
                      : 'e.g. Drinker leak pen 2'
                }
              />
            </Field>

            <Field
              label={reportKind === 'health' ? dict.health.symptoms : locale === 'fr' ? 'Détails constatés' : 'Observed details'}
              required
            >
              <Textarea rows={3} required value={symptoms} onChange={(e) => setSymptoms(e.target.value)} />
            </Field>

            {reportKind === 'health' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={dict.worker.affectedAnimalsCount} required>
                  <Input
                    type="number"
                    min={1}
                    value={affectedCount}
                    onChange={(e) => setAffectedCount(Number(e.target.value))}
                  />
                </Field>
                <Field label={locale === 'fr' ? 'Gravité' : 'Severity'}>
                  <Select value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)}>
                    <option value="low">{locale === 'fr' ? 'Faible' : 'Low'}</option>
                    <option value="moderate">{locale === 'fr' ? 'Modérée' : 'Moderate'}</option>
                    <option value="high">{locale === 'fr' ? 'Élevée' : 'High'}</option>
                    <option value="critical">{locale === 'fr' ? 'Critique (urgence)' : 'Critical (urgent)'}</option>
                  </Select>
                </Field>
              </div>
            )}

            <PhotoUploadField
              value={photoFileId}
              onChange={setPhotoFileId}
              label={dict.worker.attachPhoto}
              uploadingLabel={dict.worker.uploadingPhoto}
              attachedLabel={dict.worker.photoAttached}
              removeLabel={dict.worker.removePhoto}
            />
            <Button type="submit" disabled={submitting} className="w-full">
              {dict.common.confirm}
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}

export default function WorkerReportPage() {
  return (
    <Suspense fallback={null}>
      <WorkerReportContent />
    </Suspense>
  );
}
