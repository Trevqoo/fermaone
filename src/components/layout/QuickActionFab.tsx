'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  HeartPulse,
  Package,
  Plus,
  Scale,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useFerma } from '@/components/providers/FermaProvider';
import { Button, Field, Input, Modal, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';

export function QuickActionFab() {
  const { session, dict, locale, hasPermission } = useFerma();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fabWrapRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [weighOpen, setWeighOpen] = useState(false);
  const [lotId, setLotId] = useState('');
  const [avgKg, setAvgKg] = useState('');
  const [sampleSize, setSampleSize] = useState('10');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocDown(e: MouseEvent | TouchEvent) {
      if (fabWrapRef.current && !fabWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function openQuickTarget(route: string, query: string, eventTarget: string) {
    setMenuOpen(false);
    if (pathname === route) {
      window.dispatchEvent(new CustomEvent('ferma:quick-open', { detail: { target: eventTarget } }));
      return;
    }
    router.push(`${route}?${query}`);
  }

  const { data: lotsData } = useQuery({
    queryKey: ['quick-fab-lots', session?.activeFarmId],
    queryFn: async () => {
      const url = session?.activeFarmId ? `/api/lots?farmId=${session.activeFarmId}` : '/api/lots';
      const res = await fetch(url);
      return res.ok ? (res.json() as Promise<{ lots: Array<Record<string, unknown>> }>) : { lots: [] };
    },
    enabled: weighOpen && !!session,
  });

  const lots = lotsData?.lots || [];

  async function submitQuickWeigh(e: React.FormEvent) {
    e.preventDefault();
    const targetLot = lotId || String(lots[0]?.id || '');
    const kg = Number(avgKg);
    if (!targetLot || !Number.isFinite(kg) || kg <= 0) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/lots/${targetLot}/weights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          averageWeightG: Math.round(kg * 1000),
          sampleSize: Math.max(1, Number(sampleSize || 1)),
          notes: notes || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(String(d.message || 'Erreur'));
        return;
      }
      toast.success(locale === 'fr' ? 'Pesée enregistrée.' : 'Weight recorded.');
      setWeighOpen(false);
      setAvgKg('');
      setNotes('');
      await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['lot-weights'] });
      await queryClient.invalidateQueries({ queryKey: ['lot-detail'] });
    } finally {
      setSaving(false);
    }
  }

  if (!session || pathname.startsWith('/admin')) return null;

  return (
    <>
      <div ref={fabWrapRef} className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
        {menuOpen && (
          <div className="ferma-toast-anim w-60 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-3)] space-y-1">
            <p className="px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {dict.ux.quickActionTitle}
            </p>
            {(hasPermission('animals.update') || hasPermission('tasks.complete')) && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setWeighOpen(true);
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <Scale className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                <span>{dict.ux.quickActionWeigh}</span>
              </button>
            )}
            {hasPermission('tasks.assign') && (
              <button
                type="button"
                onClick={() => openQuickTarget('/tasks', 'new=1', 'task')}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <CalendarCheck2 className="w-4 h-4 text-[var(--brand-forest)] shrink-0" />
                <span>{dict.ux.quickActionTask}</span>
              </button>
            )}
            {hasPermission('health.record') && (
              <button
                type="button"
                onClick={() => openQuickTarget('/health', 'new=case', 'health-case')}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <HeartPulse className="w-4 h-4 text-[var(--status-danger)] shrink-0" />
                <span>{dict.ux.quickActionCase}</span>
              </button>
            )}
            {hasPermission('stock.receive') && (
              <button
                type="button"
                onClick={() => openQuickTarget('/inventory', 'new=receive', 'stock-receive')}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <Package className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
                <span>{dict.ux.quickActionStock}</span>
              </button>
            )}
            {hasPermission('sales.create') && (
              <button
                type="button"
                onClick={() => openQuickTarget('/sales', 'new=order', 'sale-order')}
                className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
              >
                <ShoppingBag className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                <span>{dict.ux.quickActionSale}</span>
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={dict.ux.quickActionTitle}
          aria-expanded={menuOpen}
          className="h-12 w-12 rounded-full bg-[var(--brand-primary)] text-white shadow-[var(--shadow-3)] hover:bg-[var(--brand-primary-hover)] inline-flex items-center justify-center transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 cursor-pointer"
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
        </button>
      </div>

      <Modal open={weighOpen} onOpenChange={setWeighOpen} title={dict.ux.quickActionWeigh}>
        {lots.length === 0 ? (
          <div className="space-y-4 py-2 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              {locale === 'fr'
                ? 'Vous n’avez pas encore de lot actif dans cette ferme. Créez d’abord votre premier lot pour enregistrer une pesée.'
                : 'You do not have any active animal lot in this farm yet. Create your first lot to record a weighing.'}
            </p>
            <div className="flex justify-center gap-2">
              <Button type="button" variant="outline" onClick={() => setWeighOpen(false)}>
                {dict.common.close}
              </Button>
              <Link
                href="/animals?new=1"
                onClick={() => setWeighOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-[var(--brand-primary)] text-white px-4 py-2.5 text-sm font-medium min-h-[44px] hover:bg-[var(--brand-primary-hover)]"
              >
                <Plus className="w-4 h-4" />
                {dict.livestock.addAnimals}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submitQuickWeigh} className="space-y-4">
            <Field label={locale === 'fr' ? 'Lot' : 'Lot'} required>
              <Select value={lotId || String(lots[0]?.id || '')} onChange={(e) => setLotId(e.target.value)} required>
                {lots.map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {String(l.code)} — {String(l.name)} ({String(l.living_count)})
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={locale === 'fr' ? 'Poids moyen (kg)' : 'Average weight (kg)'} required>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={avgKg}
                  onChange={(e) => setAvgKg(e.target.value)}
                  placeholder="Ex : 42.5"
                />
              </Field>
              <Field label={locale === 'fr' ? 'Animaux pesés' : 'Sample size'}>
                <Input
                  type="number"
                  min={1}
                  value={sampleSize}
                  onChange={(e) => setSampleSize(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Notes">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setWeighOpen(false)}>
                {dict.common.cancel}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? dict.common.saving : dict.common.save}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
