'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { Badge, Button, Card, Input, PageHeader, SkeletonTable } from '@/components/ui/primitives';

const REPORT_CARDS = [
  { type: 'population', perm: 'animals.read' },
  { type: 'movements', perm: 'animals.read' },
  { type: 'health', perm: 'health.read' },
  { type: 'mortality', perm: 'animals.read' },
  { type: 'feeding', perm: 'animals.read' },
  { type: 'stock', perm: 'stock.read' },
  { type: 'employee_work', perm: 'animals.read' },
  { type: 'sales', perm: 'sales.create' },
  { type: 'customers', perm: 'sales.create' },
  { type: 'financial', perm: 'finance.read' },
  { type: 'profitability', perm: 'finance.read' },
] as const;

type PeriodPreset = 'all' | 'd7' | 'd30' | 'month' | 'year';

export default function ReportsPage() {
  const { session, dict, hasPermission } = useFerma();
  const farmId = session?.activeFarmId || '';
  const [previewType, setPreviewType] = useState<string>('population');
  const [preset, setPreset] = useState<PeriodPreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const previewRef = useRef<HTMLDivElement | null>(null);

  const visibleReports = REPORT_CARDS.filter((r) => hasPermission(r.perm));

  function selectPreset(next: PeriodPreset) {
    setPreset(next);
    if (next === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    let from = '';
    if (next === 'd7') from = new Date(now.getTime() - 7 * 86400_000).toISOString().slice(0, 10);
    else if (next === 'd30') from = new Date(now.getTime() - 30 * 86400_000).toISOString().slice(0, 10);
    else if (next === 'month') from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    else from = `${now.getFullYear()}-01-01`;
    setFromDate(from);
    setToDate(to);
  }

  const effectiveRange = useMemo(() => ({ from: fromDate || undefined, to: toDate || undefined }), [fromDate, toDate]);

  const { data: previewData, isFetching } = useQuery({
    queryKey: ['report-preview', previewType, farmId, effectiveRange.from, effectiveRange.to],
    queryFn: async () => {
      const qs = new URLSearchParams({ type: previewType, format: 'json' });
      if (farmId) qs.set('farmId', farmId);
      if (effectiveRange.from) qs.set('from', effectiveRange.from);
      if (effectiveRange.to) qs.set('to', effectiveRange.to);
      const res = await fetch(`/api/reports/export?${qs.toString()}`);
      if (!res.ok) return null;
      return res.json() as Promise<{
        isSnapshot?: boolean;
        title: string;
        summary: string;
        definition: string;
        columns: string[];
        rows: string[][];
      }>;
    },
    enabled: !!session && hasPermission('reports.export'),
  });

  const buildDownloadUrl = (type: string, format: 'pdf' | 'xlsx' | 'csv') => {
    const qs = new URLSearchParams({ type, format });
    if (farmId) qs.set('farmId', farmId);
    if (effectiveRange.from) qs.set('from', effectiveRange.from);
    if (effectiveRange.to) qs.set('to', effectiveRange.to);
    return `/api/reports/export?${qs.toString()}`;
  };

  function handleSelectPreview(type: string) {
    setPreviewType(type);
    setTimeout(() => {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  return (
    <AppShell requiredPermission="reports.export">
      <PageHeader title={dict.reports.title} subtitle={dict.reports.subtitle} />

      {/* Period Filter Bar */}
      <Card className="p-3.5 mb-5 flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-semibold text-[var(--text-muted)]">{dict.ux.period} :</span>
        {(['all', 'd7', 'd30', 'month', 'year'] as PeriodPreset[]).map((pk) => (
          <button
            key={pk}
            type="button"
            onClick={() => selectPreset(pk)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
              preset === pk
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {dict.ux.periods[pk]}
          </button>
        ))}
        <div className="inline-flex items-center gap-1.5 flex-nowrap sm:ml-auto max-w-full overflow-x-auto">
          <Input
            type="date"
            aria-label="Date début"
            value={fromDate}
            onChange={(e) => {
              setPreset('all');
              setFromDate(e.target.value);
            }}
            className="w-[138px] min-h-[36px] text-xs py-1 px-2"
          />
          <span className="text-xs text-[var(--text-muted)] shrink-0">→</span>
          <Input
            type="date"
            aria-label="Date fin"
            value={toDate}
            onChange={(e) => {
              setPreset('all');
              setToDate(e.target.value);
            }}
            className="w-[138px] min-h-[36px] text-xs py-1 px-2"
          />
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        {visibleReports.map((r) => {
          const label = dict.reports.types[r.type as keyof typeof dict.reports.types];
          const isSelected = previewType === r.type;
          return (
            <Card
              key={r.type}
              className={`p-4 space-y-3 transition-all ${
                isSelected ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--bg-elevated)]' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-bold text-sm leading-snug">{label}</h2>
                  {isSelected && <Badge tone="success">{dict.ux.activePreview}</Badge>}
                </div>
                <Button size="sm" variant={isSelected ? 'secondary' : 'ghost'} className="shrink-0" onClick={() => handleSelectPreview(r.type)}>
                  <Eye className="w-3.5 h-3.5" /> {dict.ux.preview}
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <a
                  href={buildDownloadUrl(r.type, 'pdf')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] min-h-[36px]"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--status-danger)]" /> PDF
                </a>
                <a
                  href={buildDownloadUrl(r.type, 'xlsx')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] min-h-[36px]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--brand-primary)]" /> Excel
                </a>
                <a
                  href={buildDownloadUrl(r.type, 'csv')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] min-h-[36px]"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </a>
              </div>
            </Card>
          );
        })}
      </div>

      <div ref={previewRef}>
        {isFetching ? (
          <SkeletonTable rows={6} />
        ) : previewData ? (
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="font-bold text-base">{previewData.title}</h2>
                <p className="text-sm text-[var(--text-primary)] mt-1">{previewData.summary}</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{previewData.definition}</p>
              </div>
              {previewData.isSnapshot && (
                <div className="inline-flex items-start gap-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-muted)] max-w-full sm:max-w-xs leading-snug">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--brand-primary)]" />
                  <span>{dict.ux.snapshotNotice}</span>
                </div>
              )}
            </div>
            {previewData.rows.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">{dict.common.insufficientData}</p>
            ) : (
              <>
                {/* Mobile Key-Value Cards (< md): Zero horizontal cutoff */}
                <div className="space-y-2.5 md:hidden">
                  {previewData.rows.map((row, idx) => (
                    <div
                      key={idx}
                      className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1.5 text-xs"
                    >
                      {previewData.columns.map((col, ci) => (
                        <div key={ci} className="flex items-start justify-between gap-3">
                          <span className="text-[11px] text-[var(--text-muted)] shrink-0">{col}</span>
                          <span className={`text-right break-words min-w-0 ${ci === 0 ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-primary)]'}`}>
                            {row[ci] || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        {previewData.columns.map((c) => (
                          <th key={c} className="py-2 pr-3">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.rows.map((row, idx) => (
                        <tr key={idx} className="border-b border-[var(--border-subtle)]/50">
                          {row.map((cell, ci) => (
                            <td key={ci} className="py-2 pr-3">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}
