'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart, Bar, Cell, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Edit3, Plus, Receipt, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import {
  Badge,
  Button,
  Card,
  Field,
  InfoTooltip,
  Input,
  Modal,
  PageHeader,
  Select,
  SkeletonCards,
  SkeletonTable,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { useChartTheme } from '@/components/ui/chart-theme';
import { formatMoney, getCurrencyFactor, toMinorUnits } from '@/lib/format/money';
import { formatDate } from '@/lib/format/dates';

type PeriodKey = 'all' | 'd7' | 'd30' | 'month' | 'year';

function computePeriodBounds(key: PeriodKey): { from?: string; to?: string } {
  if (key === 'all') return {};
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (key === 'd7') {
    return { from: new Date(now.getTime() - 7 * 86400_000).toISOString().slice(0, 10), to };
  }
  if (key === 'd30') {
    return { from: new Date(now.getTime() - 30 * 86400_000).toISOString().slice(0, 10), to };
  }
  if (key === 'month') {
    return { from: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, to };
  }
  return { from: `${now.getFullYear()}-01-01`, to };
}

export default function FinancePage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const chartTheme = useChartTheme();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || undefined;

  const [period, setPeriod] = useState<PeriodKey>('all');
  const [expCategoryFilter, setExpCategoryFilter] = useState('');
  const bounds = useMemo(() => computePeriodBounds(period), [period]);

  const { data, isLoading } = useQuery({
    queryKey: ['finance-summary', farmId, bounds.from, bounds.to],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (farmId) qs.set('farmId', farmId);
      if (bounds.from) qs.set('from', bounds.from);
      if (bounds.to) qs.set('to', bounds.to);
      const res = await fetch(`/api/finance/summary?${qs.toString()}`);
      if (!res.ok) throw new Error('Forbidden');
      return res.json();
    },
    enabled: !!session && hasPermission('finance.read'),
  });

  const [expOpen, setExpOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [category, setCategory] = useState<'feed' | 'veterinary' | 'staff' | 'purchase' | 'utilities' | 'other'>('other');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('15000');

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    const targetFarm = farmId || session?.farms[0]?.id;
    if (!targetFarm) return;
    const cur = session?.organization.currency || 'XOF';
    const isEdit = Boolean(editingExpenseId);
    const res = await fetch(isEdit ? `/api/expenses/${editingExpenseId}` : '/api/expenses', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: targetFarm,
        category,
        description: desc,
        amountMinor: toMinorUnits(amount || '0', cur),
      }),
    });
    if (res.ok) {
      setExpOpen(false);
      setEditingExpenseId(null);
      setDesc('');
      toast.success(
        isEdit
          ? locale === 'fr' ? 'Dépense mise à jour.' : 'Expense updated.'
          : dict.ux.expenseSaved,
      );
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(String(d.message || 'Erreur'));
    }
  }

  async function removeExpense(expenseId: string) {
    const res = await fetch(`/api/expenses/${expenseId}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success(locale === 'fr' ? 'Dépense supprimée.' : 'Expense deleted.');
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(String(d.message || 'Erreur'));
    }
  }

  const cur = data?.currency || session?.organization.currency || 'XOF';
  const factor = getCurrencyFactor(cur);
  const chartData = data
    ? [
        {
          shortName: locale === 'fr' ? 'CA facturé' : 'Revenue',
          name: dict.finance.salesRevenue,
          value: Number(data.salesRevenueMinor || 0),
          color: chartTheme.accent,
        },
        {
          shortName: locale === 'fr' ? 'Encaissé' : 'Collected',
          name: dict.finance.collectedCash,
          value: Number(data.collectedCashMinor || 0),
          color: chartTheme.primary,
        },
        {
          shortName: locale === 'fr' ? 'Coûts' : 'Costs',
          name: dict.finance.totalCosts,
          value: Number(data.totalCostsMinor || 0),
          color: chartTheme.danger,
        },
      ]
    : [];

  const expenses = ((data?.expenses || []) as Array<Record<string, unknown>>).filter(
    (ex) => !expCategoryFilter || String(ex.category) === expCategoryFilter,
  );

  const periodKeys: PeriodKey[] = ['all', 'd7', 'd30', 'month', 'year'];
  const expCategories = ['feed', 'veterinary', 'staff', 'purchase', 'utilities', 'other'] as const;

  return (
    <AppShell requiredPermission="finance.read">
      <PageHeader
        title={dict.finance.title}
        subtitle={dict.finance.subtitle}
        actions={
          <Button
            onClick={() => {
              setEditingExpenseId(null);
              setCategory('other');
              setDesc('');
              setAmount('15000');
              setExpOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> {dict.finance.addExpense}
          </Button>
        }
      />

      {/* Period Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 mb-5">
        <span className="text-xs font-semibold text-[var(--text-muted)] mr-1">{dict.ux.period} :</span>
        {periodKeys.map((pk) => (
          <button
            key={pk}
            type="button"
            onClick={() => setPeriod(pk)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
              period === pk
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {dict.ux.periods[pk]}
          </button>
        ))}
      </div>

      {isLoading || !data ? (
        <div className="space-y-6">
          <SkeletonCards count={4} />
          <SkeletonTable rows={5} />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.salesRevenue}</p>
              <p className="text-xl font-bold tabular-nums mt-1">{formatMoney(data.salesRevenueMinor, cur, locale)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.collectedCash}</p>
              <p className="text-xl font-bold tabular-nums text-[var(--brand-primary)] mt-1">
                {formatMoney(data.collectedCashMinor, cur, locale)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.receivables}</p>
              <p className="text-xl font-bold tabular-nums text-[var(--status-warning-text)] mt-1">
                {formatMoney(data.outstandingReceivablesMinor, cur, locale)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.totalCosts}</p>
              <p className="text-xl font-bold tabular-nums text-[var(--status-danger-text)] mt-1">
                {formatMoney(data.totalCostsMinor, cur, locale)}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.grossMargin}</p>
              <p className="text-lg font-bold tabular-nums mt-1">{formatMoney(data.grossMarginMinor, cur, locale)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{dict.finance.realizedProfit}</p>
              <p className="text-lg font-bold tabular-nums mt-1">{formatMoney(data.realizedProfitMinor, cur, locale)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                <span>{dict.finance.internalCostInfo}</span>
                <InfoTooltip
                  label={dict.ux.tooltips.internalTransferTitle}
                  text={dict.ux.tooltips.internalTransferText}
                />
              </p>
              <p className="text-lg font-bold tabular-nums mt-1">{formatMoney(data.internalTransferCostMinor, cur, locale)}</p>
            </Card>
          </div>

          <Card className="p-5 space-y-2">
            <p className="text-xs text-[var(--text-muted)]">{dict.dashboard.chartExplanations.revenueVsCosts}</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} vertical={false} />
                  <XAxis dataKey="shortName" tick={chartTheme.axisTick} interval={0} />
                  <YAxis
                    tick={chartTheme.axisTick}
                    width={52}
                    tickFormatter={(v) => {
                      const major = Number(v) / factor;
                      if (Math.abs(major) >= 1_000_000) return `${(major / 1_000_000).toFixed(1)}M`;
                      if (Math.abs(major) >= 1_000) return `${Math.round(major / 1_000)}k`;
                      return String(Math.round(major));
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: chartTheme.cursorFill }}
                    contentStyle={chartTheme.tooltipStyle}
                    itemStyle={chartTheme.tooltipItemStyle}
                    labelStyle={chartTheme.tooltipLabelStyle}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload as { name?: string; shortName?: string } | undefined;
                      return row?.name || row?.shortName || '';
                    }}
                    formatter={(value) => [formatMoney(Number(value), cur, locale), '']}
                  />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]} isAnimationActive={false}>
                    {chartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Recent Expenses Journal */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-base inline-flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[var(--brand-primary)]" />
                {dict.ux.recentExpenses}
              </h2>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setExpCategoryFilter('')}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                    !expCategoryFilter
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {dict.common.all}
                </button>
                {expCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setExpCategoryFilter(c)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                      expCategoryFilter === c
                        ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {dict.ux.expenseCategories[c]}
                  </button>
                ))}
              </div>
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3">{dict.ux.noExpenses}</p>
            ) : (
              <>
                {/* Mobile Expense Cards (< md): Amount & Edit/Delete always visible */}
                <div className="space-y-2.5 md:hidden">
                  {expenses.map((ex) => {
                    const catKey = String(ex.category) as keyof typeof dict.ux.expenseCategories;
                    return (
                      <div
                        key={String(ex.id)}
                        className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="sand">{dict.ux.expenseCategories[catKey] || String(ex.category)}</Badge>
                            {Boolean(ex.lot_code) && (
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                                {String(ex.lot_code)}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold tabular-nums text-sm text-[var(--text-primary)] whitespace-nowrap">
                            {formatMoney(Number(ex.amount_minor), String(ex.currency || cur), locale)}
                          </span>
                        </div>
                        <p className="font-semibold text-[var(--text-primary)]">{String(ex.description)}</p>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]/60">
                          <span className="text-[11px] text-[var(--text-muted)] truncate">
                            {formatDate(String(ex.incurred_at), locale)}
                            {ex.recorded_by_name ? ` • ${String(ex.recorded_by_name)}` : ''}
                          </span>
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`${dict.common.edit} ${String(ex.description)}`}
                              onClick={() => {
                                const exCur = String(ex.currency || cur);
                                const exFactor = getCurrencyFactor(exCur);
                                setEditingExpenseId(String(ex.id));
                                setCategory((String(ex.category || 'other') as typeof category));
                                setDesc(String(ex.description || ''));
                                setAmount(String(Number(ex.amount_minor || 0) / exFactor));
                                setExpOpen(true);
                              }}
                              className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`${dict.common.delete} ${String(ex.description)}`}
                              onClick={() => void removeExpense(String(ex.id))}
                              className="p-1.5 rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)]/50 text-[var(--status-danger-text)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">{dict.ux.expenseCategoryLabel}</th>
                        <th className="py-2 pr-3">{dict.ux.expenseDescriptionLabel}</th>
                        <th className="py-2 pr-3">Lot</th>
                        <th className="py-2 text-right">{dict.ux.expenseAmountLabel}</th>
                        <th className="py-2 pl-2 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((ex) => {
                        const catKey = String(ex.category) as keyof typeof dict.ux.expenseCategories;
                        return (
                          <tr key={String(ex.id)} className="border-b border-[var(--border-subtle)]/60">
                            <td className="py-2 pr-3 whitespace-nowrap text-[var(--text-muted)]">
                              {formatDate(String(ex.incurred_at), locale)}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge tone="sand">{dict.ux.expenseCategories[catKey] || String(ex.category)}</Badge>
                            </td>
                            <td className="py-2 pr-3 font-medium">
                              {String(ex.description)}
                              {ex.recorded_by_name ? (
                                <span className="block text-[10px] text-[var(--text-muted)]">
                                  {String(ex.recorded_by_name)}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px]">{String(ex.lot_code || '—')}</td>
                            <td className="py-2 text-right font-bold tabular-nums whitespace-nowrap">
                              {formatMoney(Number(ex.amount_minor), String(ex.currency || cur), locale)}
                            </td>
                            <td className="py-2 pl-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`${dict.common.edit} ${String(ex.description)}`}
                                  onClick={() => {
                                    const exCur = String(ex.currency || cur);
                                    const exFactor = getCurrencyFactor(exCur);
                                    setEditingExpenseId(String(ex.id));
                                    setCategory((String(ex.category || 'other') as typeof category));
                                    setDesc(String(ex.description || ''));
                                    setAmount(String(Number(ex.amount_minor || 0) / exFactor));
                                    setExpOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`${dict.common.delete} ${String(ex.description)}`}
                                  onClick={() => void removeExpense(String(ex.id))}
                                  className="p-1.5 rounded-lg text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]/60 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>

          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="font-bold text-base">{dict.finance.lotProfitability}</h2>

            {/* Mobile Lot Profitability Cards (< md) */}
            <div className="space-y-2.5 md:hidden">
              {(data.lotProfitability || []).map((l: Record<string, unknown>) => (
                <div
                  key={String(l.id)}
                  className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-[var(--text-primary)]">
                      {String(l.code)} — {String(l.name)}
                    </p>
                    <Badge tone="neutral" className="shrink-0">
                      {String(l.living_count)} {locale === 'fr' ? 'anim.' : 'head'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]/70 p-2 text-center">
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--text-muted)] truncate">{locale === 'fr' ? 'Coûts' : 'Costs'}</p>
                      <p className="font-bold tabular-nums text-[11px] truncate">
                        {formatMoney(Number(l.allocatedCostMinor), cur, locale)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--text-muted)] truncate">{locale === 'fr' ? 'Ventes' : 'Sales'}</p>
                      <p className="font-bold tabular-nums text-[11px] truncate">
                        {formatMoney(Number(l.lotSalesMinor), cur, locale)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--text-muted)] truncate">{locale === 'fr' ? 'Marge' : 'Net'}</p>
                      <p
                        className={`font-extrabold tabular-nums text-[11px] truncate ${
                          Number(l.estimatedNetMinor) < 0 ? 'text-[var(--status-danger-text)]' : 'text-[var(--brand-forest)]'
                        }`}
                      >
                        {formatMoney(Number(l.estimatedNetMinor), cur, locale)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Lot</th>
                    <th className="py-2 pr-3">{dict.livestock.livingCount}</th>
                    <th className="py-2 pr-3">{dict.finance.totalCosts}</th>
                    <th className="py-2 pr-3">{dict.finance.salesRevenue}</th>
                    <th className="py-2">{dict.finance.estimatedProfit}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.lotProfitability || []).map((l: Record<string, unknown>) => (
                    <tr key={String(l.id)} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-2 pr-3 font-semibold">{String(l.code)} — {String(l.name)}</td>
                      <td className="py-2 pr-3 tabular-nums">{String(l.living_count)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatMoney(Number(l.allocatedCostMinor), cur, locale)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatMoney(Number(l.lotSalesMinor), cur, locale)}</td>
                      <td className="py-2 tabular-nums font-bold">{formatMoney(Number(l.estimatedNetMinor), cur, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={expOpen}
        onOpenChange={(o) => {
          setExpOpen(o);
          if (!o) setEditingExpenseId(null);
        }}
        title={editingExpenseId ? (locale === 'fr' ? 'Modifier la dépense' : 'Edit expense') : dict.finance.addExpense}
      >
        <form onSubmit={addExpense} className="space-y-4">
          <Field label={dict.ux.expenseCategoryLabel}>
            <Select value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="feed">{dict.ux.expenseCategories.feed}</option>
              <option value="veterinary">{dict.ux.expenseCategories.veterinary}</option>
              <option value="staff">{dict.ux.expenseCategories.staff}</option>
              <option value="purchase">{dict.ux.expenseCategories.purchase}</option>
              <option value="utilities">{dict.ux.expenseCategories.utilities}</option>
              <option value="other">{dict.ux.expenseCategories.other}</option>
            </Select>
          </Field>
          <Field label={dict.ux.expenseDescriptionLabel} required>
            <Input required value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Field>
          <Field label={`${dict.ux.expenseAmountLabel} (${cur})`} required>
            <Input required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setExpOpen(false)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.save}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
