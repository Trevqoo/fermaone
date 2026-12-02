'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Card, SkeletonCards } from '@/components/ui/primitives';
import { computeDynamicAgeDays, formatAgeLabel } from '@/lib/format/age';
import { formatWithdrawalCountdown } from '@/lib/format/withdrawal';

export default function WorkerAnimalsPage() {
  const { session, dict, locale } = useFerma();

  const { data, isLoading } = useQuery({
    queryKey: ['worker-lots'],
    queryFn: async () => (await fetch('/api/lots')).json(),
    enabled: !!session,
  });

  const lots = (data?.lots || []) as Array<Record<string, unknown>>;

  return (
    <AppShell requiredPermission="animals.read">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{dict.nav.workerAnimals}</h1>
        {isLoading ? (
          <SkeletonCards count={3} cols="grid-cols-1" />
        ) : (
          <div className="space-y-3">
            {lots.map((l) => {
              const dynAge =
                typeof l.current_age_days === 'number'
                  ? l.current_age_days
                  : computeDynamicAgeDays(l as Parameters<typeof computeDynamicAgeDays>[0]);
              const wdLabel = formatWithdrawalCountdown(l.withdrawal_until as string | null, locale);
              return (
                <Card key={String(l.id)} className="p-4 flex flex-col gap-3">
                  <Link href={`/animals/lots/${l.id}`} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <SpeciesIcon species={String(l.species_code)} withBadge className="w-6 h-6" />
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">
                          {String(l.code)} — {String(l.name)}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {String(l.building_name || '-')} •{' '}
                          {locale === 'fr' ? String(l.phase_name_fr || '-') : String(l.phase_name_en || '-')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xl font-bold tabular-nums">{String(l.living_count)}</p>
                      {Boolean(l.is_isolated) && <Badge tone="danger">{dict.livestock.isolated}</Badge>}
                    </div>
                  </Link>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="sand">{formatAgeLabel(dynAge, String(l.species_code), locale)}</Badge>
                      {Boolean(l.is_ready_for_sale) && (
                        <Badge tone="success">
                          <CheckCircle2 className="w-3 h-3" /> {dict.brain.readyForSaleBadge}
                        </Badge>
                      )}
                      {wdLabel && <Badge tone="danger">{wdLabel}</Badge>}
                    </div>
                    <Link
                      href={`/worker/report?lotId=${l.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-semibold text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> {dict.worker.reportIssueShort}
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
