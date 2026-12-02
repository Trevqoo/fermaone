'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { Badge, Button, Card, EmptyState, PageHeader, SkeletonTable } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { formatDateTime } from '@/lib/format/dates';

type NotificationPrefsRow = {
  in_app_enabled: boolean;
  push_enabled: boolean;
  overdue_alerts: boolean;
  health_alerts: boolean;
  stock_alerts: boolean;
  finance_alerts: boolean;
};

export default function NotificationsPage() {
  const { session, dict, locale, refreshSession } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [catFilter, setCatFilter] = useState<string>('');
  const [showPrefs, setShowPrefs] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await fetch('/api/notifications')).json(),
    enabled: !!session,
  });

  const { data: prefsData } = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: async () => {
      const res = await fetch('/api/notifications/preferences');
      return res.ok ? (res.json() as Promise<{ preferences?: NotificationPrefsRow }>) : { preferences: undefined };
    },
    enabled: !!session,
  });

  async function togglePreference(
    field: 'inAppEnabled' | 'pushEnabled' | 'overdueAlerts' | 'healthAlerts' | 'stockAlerts' | 'financeAlerts',
    nextVal: boolean,
  ) {
    setSavingPref(true);
    setPrefsSaved(false);
    try {
      const res = await fetch('/api/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextVal }),
      });
      if (res.ok) {
        const updated = await res.json();
        queryClient.setQueryData(['notification-preferences'], updated);
        setPrefsSaved(true);
        toast.success(dict.notifications.preferences.saved);
      }
    } finally {
      setSavingPref(false);
    }
  }

  async function markRead(ids: string[] | 'all') {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    await refreshSession();
    if (ids === 'all') toast.success(dict.notifications.markAllRead);
  }

  const allList = (data?.notifications || []) as Array<Record<string, unknown>>;
  const list = allList.filter((n) => {
    const cat = String(n.category);
    if (!catFilter) return true;
    if (catFilter === 'task') return ['task', 'reminder', 'overdue', 'program'].includes(cat);
    return cat === catFilter;
  });

  const prefs = prefsData?.preferences;
  const prefItems: Array<{
    apiKey: 'inAppEnabled' | 'pushEnabled' | 'overdueAlerts' | 'healthAlerts' | 'stockAlerts' | 'financeAlerts';
    dbKey: keyof NotificationPrefsRow;
    label: string;
  }> = [
    { apiKey: 'overdueAlerts', dbKey: 'overdue_alerts', label: dict.notifications.preferences.overdueAlerts },
    { apiKey: 'healthAlerts', dbKey: 'health_alerts', label: dict.notifications.preferences.healthAlerts },
    { apiKey: 'stockAlerts', dbKey: 'stock_alerts', label: dict.notifications.preferences.stockAlerts },
    { apiKey: 'financeAlerts', dbKey: 'finance_alerts', label: dict.notifications.preferences.financeAlerts },
    { apiKey: 'inAppEnabled', dbKey: 'in_app_enabled', label: dict.notifications.preferences.inAppEnabled },
    { apiKey: 'pushEnabled', dbKey: 'push_enabled', label: dict.notifications.preferences.pushEnabled },
  ];

  const catTone = (cat: string): 'success' | 'danger' | 'warning' | 'sand' | 'neutral' => {
    if (cat === 'feeding') return 'success';
    if (cat === 'health' || cat === 'overdue') return 'danger';
    if (cat === 'movement' || cat === 'stock') return 'warning';
    return 'sand';
  };

  return (
    <AppShell>
      <PageHeader
        title={dict.notifications.title}
        subtitle={dict.notifications.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowPrefs((v) => !v)}>
              <SlidersHorizontal className="w-4 h-4" /> {dict.notifications.preferences.title}
            </Button>
            {allList.length > 0 && (
              <Button variant="outline" onClick={() => void markRead('all')}>
                <CheckCheck className="w-4 h-4" /> {dict.notifications.markAllRead}
              </Button>
            )}
          </div>
        }
      />

      {showPrefs && prefs && (
        <Card className="p-4 sm:p-5 mb-5 space-y-3" data-testid="notification-preferences-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-[var(--brand-forest)]">{dict.notifications.preferences.title}</h2>
              <p className="text-xs text-[var(--text-muted)]">{dict.notifications.preferences.subtitle}</p>
            </div>
            {prefsSaved && <Badge tone="success">{dict.notifications.preferences.saved}</Badge>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {prefItems.map((item) => {
              const checked = Boolean(prefs[item.dbKey]);
              return (
                <label
                  key={item.apiKey}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 min-h-[44px] cursor-pointer hover:bg-[var(--bg-subtle)]"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)]">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={savingPref}
                    onChange={(e) => void togglePreference(item.apiKey, e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)] shrink-0"
                  />
                </label>
              );
            })}
          </div>
        </Card>
      )}

      {/* Separated Reminder / Alert Category Tabs */}
      <div className="flex flex-wrap gap-1.5 mb-5">
        {(
          [
            { id: '', label: dict.tasks.allCategories },
            { id: 'feeding', label: dict.notifications.categories.feeding },
            { id: 'health', label: dict.notifications.categories.health },
            { id: 'movement', label: dict.notifications.categories.movement },
            { id: 'stock', label: dict.notifications.categories.stock },
            { id: 'task', label: dict.nav.tasks },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id || 'all-notif'}
            type="button"
            onClick={() => setCatFilter(tab.id)}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
              catFilter === tab.id
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <SkeletonTable rows={5} />
      ) : list.length === 0 ? (
        <EmptyState icon={<Bell className="w-10 h-10" />} title={dict.notifications.empty} />
      ) : (
        <div className="space-y-2.5">
          {list.map((n) => {
            const cat = String(n.category);
            const catLabel =
              dict.notifications.categories[cat as keyof typeof dict.notifications.categories] || cat;
            return (
              <Card
                key={String(n.id)}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  !n.read_at ? 'border-l-4 border-l-[var(--brand-primary)]' : 'opacity-80'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={catTone(cat)}>{catLabel}</Badge>
                    <span className="font-bold text-sm">
                      {locale === 'fr' ? String(n.title_fr) : String(n.title_en)}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-primary)]">
                    {locale === 'fr' ? String(n.message_fr) : String(n.message_en)}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{formatDateTime(String(n.created_at), locale)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={String(n.deep_link || '/dashboard')}
                    className="text-xs font-semibold text-[var(--brand-primary)] hover:underline px-2"
                  >
                    {locale === 'fr' ? 'Ouvrir' : 'Open'}
                  </Link>
                  {!n.read_at && (
                    <Button size="sm" variant="outline" onClick={() => void markRead([String(n.id)])}>
                      {dict.notifications.markRead}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
