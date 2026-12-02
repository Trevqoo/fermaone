'use client';

import React, { useEffect, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Edit3, Plus, ArrowRightLeft, FileMinus2, AlertTriangle, Zap } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, InfoTooltip, Input, Modal, PageHeader, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { formatMoney, getCurrencyFactor, toMinorUnits } from '@/lib/format/money';
import { formatDateTime, formatNumber } from '@/lib/format/dates';
import { formatWithdrawalCountdown } from '@/lib/format/withdrawal';

export default function SalesPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || session?.farms[0]?.id;

  const { data: custData } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await fetch('/api/customers')).json(),
    enabled: !!session,
  });
  const { data: ordData } = useQuery({
    queryKey: ['sales-orders', farmId],
    queryFn: async () => (await fetch(farmId ? `/api/sales/orders?farmId=${farmId}` : '/api/sales/orders')).json(),
    enabled: !!session,
  });
  const { data: invListData } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => {
      const res = await fetch('/api/invoices');
      return res.ok ? res.json() : { invoices: [] };
    },
    enabled: !!session && (hasPermission('invoices.issue') || hasPermission('finance.read')),
  });
  const { data: transferData } = useQuery({
    queryKey: ['internal-transfers'],
    queryFn: async () => (await fetch('/api/internal-transfers')).json(),
    enabled: !!session,
  });
  const { data: stockData } = useQuery({
    queryKey: ['inventory-overview'],
    queryFn: async () => {
      const res = await fetch('/api/inventory/products');
      return res.ok ? res.json() : { products: [], locations: [] };
    },
    enabled: !!session,
  });
  const { data: lotsData } = useQuery({
    queryKey: ['sales-lots', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/lots?farmId=${farmId}` : '/api/lots');
      return res.ok ? res.json() : { lots: [] };
    },
    enabled: !!session && hasPermission('animals.read'),
  });

  const [modal, setModal] = useState<'customer' | 'order' | 'transfer' | 'payment' | 'credit' | null>(null);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [lastReceiptInvoiceId, setLastReceiptInvoiceId] = useState<string | null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [orderCustId, setOrderCustId] = useState('');
  const [orderMode, setOrderMode] = useState<'quote' | 'direct'>('quote');
  const [directPayMethod, setDirectPayMethod] = useState<'cash' | 'mobile_money' | 'transfer' | 'card'>('cash');
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderLineKind, setOrderLineKind] = useState<'product' | 'lot'>('product');
  const [orderProdId, setOrderProdId] = useState('');
  const [orderLotId, setOrderLotId] = useState('');
  const [orderQty, setOrderQty] = useState(5);
  const [orderPrice, setOrderPrice] = useState('3500');
  const [fromLocId, setFromLocId] = useState('');
  const [toLocId, setToLocId] = useState('');
  const [unitName, setUnitName] = useState('Restaurant La Table de la Ferme');
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mobile_money' | 'transfer' | 'card' | 'check'>('cash');
  const [creditInvoiceId, setCreditInvoiceId] = useState('');
  const [creditCurrency, setCreditCurrency] = useState('XOF');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditReason, setCreditReason] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === 'order' && hasPermission('sales.create')) {
        setOrderLineKind('product');
        setErr('');
        setModal('order');
        window.history.replaceState({}, '', '/sales');
      }
    }, 0);
    const onQuick = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: string }>).detail;
      if (detail?.target === 'sale-order' && hasPermission('sales.create')) {
        setOrderLineKind('product');
        setErr('');
        setModal('order');
      }
    };
    window.addEventListener('ferma:quick-open', onQuick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('ferma:quick-open', onQuick);
    };
  }, [hasPermission]);

  const customers = (custData?.customers || []) as Array<Record<string, unknown>>;
  const orders = (ordData?.orders || []) as Array<Record<string, unknown>>;
  const invoices = (invListData?.invoices || []) as Array<Record<string, unknown>>;
  const transfers = (transferData?.transfers || []) as Array<Record<string, unknown>>;
  const products = (stockData?.products || []) as Array<Record<string, unknown>>;
  const locations = (stockData?.locations || []) as Array<Record<string, unknown>>;
  const lots = ((lotsData?.lots || []) as Array<Record<string, unknown>>).filter(
    (l) => !l.is_isolated && Number(l.living_count || 0) > 0,
  );
  const selectedLot = lots.find((l) => String(l.id) === (orderLotId || String(lots[0]?.id || '')));

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['customers'] });
    await queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['invoices'] });
    await queryClient.invalidateQueries({ queryKey: ['internal-transfers'] });
    await queryClient.invalidateQueries({ queryKey: ['inventory-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['sales-lots'] });
  }

  async function transition(orderId: string, stage: string) {
    setErr('');
    const res = await fetch(`/api/sales/orders/${orderId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    await refresh();
  }

  function openEditCustomer(c: Record<string, unknown>) {
    setErr('');
    setEditingCustomerId(String(c.id));
    setCustName(String(c.name || ''));
    setCustPhone(String(c.phone || ''));
    setCustEmail(String(c.email || ''));
    setCustAddress(String(c.address || ''));
    setModal('customer');
  }

  async function submitCustomer(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const isEdit = Boolean(editingCustomerId);
    const res = await fetch(isEdit ? `/api/customers/${editingCustomerId}` : '/api/customers', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: custName, phone: custPhone, email: custEmail, address: custAddress }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setEditingCustomerId(null);
    setCustName('');
    setCustPhone('');
    setCustEmail('');
    setCustAddress('');
    toast.success(
      isEdit
        ? locale === 'fr' ? 'Fiche client mise à jour.' : 'Customer updated.'
        : locale === 'fr' ? 'Client ajouté.' : 'Customer added.',
    );
    await refresh();
  }

  async function submitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!farmId || orderSubmitting) return;
    setErr('');
    setSuccessMsg('');
    setLastReceiptInvoiceId(null);
    const cId = orderCustId || String(customers[0]?.id || '');
    if (!cId) {
      setErr(locale === 'fr' ? 'Créez d’abord un client avant d’enregistrer une vente.' : 'Create a customer first before recording a sale.');
      return;
    }
    const cur = session?.organization.currency || 'XOF';
    const isLotSale = orderLineKind === 'lot' && lots.length > 0;
    const pId = isLotSale ? null : orderProdId || String(products[0]?.id || '');
    const lId = isLotSale ? orderLotId || String(lots[0]?.id || '') : null;
    const prod = pId ? products.find((p) => p.id === pId) : undefined;
    const lot = lId ? lots.find((l) => l.id === lId) : undefined;
    const isDirect = orderMode === 'direct' && hasPermission('invoices.issue');

    setOrderSubmitting(true);
    try {
      const res = await fetch('/api/sales/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmId,
          customerId: cId,
          stage: isDirect ? 'order' : 'quote',
          lines: [
            isLotSale
              ? {
                  lotId: lId,
                  productId: null,
                  description: lot ? String(lot.name) : 'Lot animaux',
                  quantity: Number(orderQty),
                  unit: 'animal',
                  unitPriceMinor: toMinorUnits(orderPrice || '0', cur),
                }
              : {
                  productId: pId || null,
                  lotId: null,
                  description: String(prod?.name || 'Produit ferme'),
                  quantity: Number(orderQty),
                  unit: String(prod?.unit || 'unité'),
                  unitPriceMinor: toMinorUnits(orderPrice || '0', cur),
                },
          ],
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur');
        return;
      }

      if (isDirect && d.id) {
        // 1-click farm-gate cash sale: deliver -> invoice -> record payment
        const delivRes = await fetch(`/api/sales/orders/${d.id}/transition`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage: 'delivered' }),
        });
        const delivData = await delivRes.json();
        if (!delivRes.ok) {
          setErr(delivData.message || (locale === 'fr' ? 'Livraison directe impossible' : 'Direct delivery failed'));
          await refresh();
          return;
        }
        const invRes = await fetch(`/api/sales/orders/${d.id}/transition`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage: 'invoiced' }),
        });
        const invData = await invRes.json();
        if (!invRes.ok) {
          setErr(invData.message || (locale === 'fr' ? 'Facturation directe impossible' : 'Direct invoicing failed'));
          await refresh();
          return;
        }
        const createdInvoiceId = String(invData.createdInvoiceId || '');
        const totalMinor = Number(d.totalMinor || 0);
        if (createdInvoiceId && totalMinor > 0) {
          const payRes = await fetch(`/api/invoices/${createdInvoiceId}/payments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              amountMinor: totalMinor,
              method: directPayMethod,
              notes: locale === 'fr' ? 'Vente directe comptant' : 'Direct cash sale',
            }),
          });
          if (!payRes.ok) {
            const pErr = await payRes.json().catch(() => ({}));
            setErr(String(pErr.message || 'Erreur encaissement'));
            await refresh();
            return;
          }
        }
        setModal(null);
        setLastReceiptInvoiceId(createdInvoiceId || null);
        setSuccessMsg(
          locale === 'fr'
            ? `Vente directe ${String(d.orderNumber || '')} livrée, facturée et encaissée (${formatMoney(totalMinor, cur, locale)}).`
            : `Direct sale ${String(d.orderNumber || '')} delivered, invoiced and paid (${formatMoney(totalMinor, cur, locale)}).`,
        );
        toast.success(locale === 'fr' ? 'Vente directe encaissée !' : 'Direct sale paid!');
        await refresh();
        return;
      }

      setModal(null);
      toast.success(locale === 'fr' ? 'Commande enregistrée.' : 'Order created.');
      await refresh();
    } finally {
      setOrderSubmitting(false);
    }
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!farmId) return;
    setErr('');
    const pId = orderProdId || String(products[0]?.id || '');
    const fLoc = fromLocId || String(locations[0]?.id || '');
    const tLoc = toLocId || String(locations.find((l) => l.location_type === 'restaurant')?.id || locations[0]?.id || '');
    const res = await fetch('/api/internal-transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId,
        productId: pId,
        fromLocationId: fLoc,
        toLocationId: tLoc,
        businessUnitName: unitName,
        quantity: Number(orderQty),
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    toast.success(locale === 'fr' ? 'Transfert interne enregistré.' : 'Internal transfer recorded.');
    await refresh();
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const cur = session?.organization.currency || 'XOF';
    const res = await fetch(`/api/invoices/${payInvoiceId}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountMinor: toMinorUnits(payAmount || '0', cur),
        method: payMethod,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    toast.success(locale === 'fr' ? 'Encaissement enregistré.' : 'Payment recorded.');
    await refresh();
  }

  async function submitCreditNote(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSuccessMsg('');
    const res = await fetch(`/api/invoices/${creditInvoiceId}/credit-notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountMinor: toMinorUnits(creditAmount || '0', creditCurrency),
        reason: creditReason,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Erreur');
      return;
    }
    setModal(null);
    setSuccessMsg(`${dict.commerce.creditNoteIssued} : ${String(d.creditNumber || '')}`);
    await refresh();
  }

  return (
    <AppShell requiredPermission="sales.create">
      <PageHeader
        title={dict.commerce.title}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setEditingCustomerId(null);
                setCustName('');
                setCustPhone('');
                setCustEmail('');
                setCustAddress('');
                setModal('customer');
              }}
            >
              <Plus className="w-4 h-4" /> {dict.commerce.addCustomer}
            </Button>
            <Button variant="secondary" onClick={() => setModal('transfer')}>
              <ArrowRightLeft className="w-4 h-4" /> {dict.commerce.internalTransferBtn}
            </Button>
            {hasPermission('invoices.issue') && (
              <Button
                variant="outline"
                onClick={() => {
                  setOrderMode('direct');
                  setOrderLineKind(lots.length > 0 ? 'lot' : 'product');
                  setErr('');
                  setModal('order');
                }}
                className="border-[var(--brand-primary)] text-[var(--brand-forest)] hover:bg-[var(--status-success-bg)]/50"
              >
                <Zap className="w-4 h-4 text-[var(--brand-primary)]" />{' '}
                {locale === 'fr' ? 'Vente directe' : 'Direct cash sale'}
              </Button>
            )}
            <Button
              onClick={() => {
                setOrderMode('quote');
                setOrderLineKind('product');
                setErr('');
                setModal('order');
              }}
            >
              <Plus className="w-4 h-4" /> {dict.commerce.newOrder}
            </Button>
          </div>
        }
      />

      {err && <div className="mb-4 rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
      {successMsg && (
        <div className="mb-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm font-medium flex flex-wrap items-center justify-between gap-2">
          <span>{successMsg}</span>
          {lastReceiptInvoiceId && (
            <a
              href={`/api/invoices/${lastReceiptInvoiceId}/pdf`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/90 text-[var(--brand-forest)] px-3 py-1.5 text-xs font-bold border border-[var(--brand-primary)]/30 hover:bg-white shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {locale === 'fr' ? 'Télécharger le reçu PDF' : 'Download PDF receipt'}
            </a>
          )}
        </div>
      )}

      <Tabs.Root defaultValue="orders" className="space-y-4">
        <Tabs.List className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
          {[
            { id: 'orders', label: dict.commerce.ordersTab },
            { id: 'customers', label: dict.commerce.customersTab },
            { id: 'transfers', label: dict.commerce.transfersTab },
            { id: 'invoices', label: dict.commerce.invoicesTab },
          ].map((tab) => (
            <Tabs.Trigger
              key={tab.id}
              value={tab.id}
              className="rounded-lg px-3.5 py-2 text-sm font-medium data-[state=active]:bg-[var(--brand-primary)] data-[state=active]:text-white bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer min-h-[40px]"
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="orders" className="space-y-3">
          {orders.map((o) => {
            const orderLines = (Array.isArray(o.lines) ? o.lines : []) as Array<Record<string, unknown>>;
            const pipelineStages = ['quote', 'order', 'reserved', 'preparing', 'delivered', 'invoiced'] as const;
            const currentStage = String(o.stage);
            const currentIdx =
              currentStage === 'paid'
                ? pipelineStages.length
                : pipelineStages.indexOf(currentStage as (typeof pipelineStages)[number]);
            return (
              <Card key={String(o.id)} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold mr-2">{String(o.order_number)}</span>
                    <span className="font-bold text-sm">{String(o.customer_name)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums">
                      {formatMoney(Number(o.total_minor), String(o.currency), locale)}
                    </span>
                    <Badge tone={o.stage === 'paid' || o.stage === 'delivered' ? 'success' : o.stage === 'cancelled' ? 'danger' : 'warning'}>
                      {dict.commerce.stages[String(o.stage) as keyof typeof dict.commerce.stages] || String(o.stage)}
                    </Badge>
                  </div>
                </div>
                {currentStage !== 'cancelled' && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5" aria-label={dict.guide.salesPipelineTitle}>
                    {pipelineStages.map((st, idx) => {
                      const isDone = currentIdx > idx;
                      const isCurrent = currentIdx === idx;
                      return (
                        <React.Fragment key={st}>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                              isDone
                                ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                                : isCurrent
                                  ? 'bg-[var(--brand-primary)] text-white'
                                  : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                            }`}
                          >
                            {isDone ? '✓ ' : ''}
                            {dict.commerce.stages[st]}
                          </span>
                          {idx < pipelineStages.length - 1 && (
                            <span className="text-[10px] text-[var(--text-muted)]">→</span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
                {orderLines.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-xs text-[var(--text-muted)]">
                    {orderLines.map((ln) => {
                      const rawUnit = String(ln.unit || '');
                      const qtyNum = Number(ln.quantity);
                      const unitDisplay =
                        rawUnit === 'animal' && qtyNum > 1
                          ? locale === 'fr' ? 'animaux' : 'animals'
                          : rawUnit;
                      return (
                        <span
                          key={String(ln.id)}
                          className="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2 py-1"
                        >
                          {Boolean(ln.lot_code) && (
                            <Badge tone="sand" className="shrink-0 whitespace-nowrap">
                              {String(ln.lot_code)}
                            </Badge>
                          )}
                          <span>{String(ln.description)}</span>
                          <strong className="text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                            × {formatNumber(qtyNum, locale, 2)} {unitDisplay}
                          </strong>
                        </span>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                {o.stage === 'quote' && (
                  <Button size="sm" onClick={() => void transition(String(o.id), 'order')}>
                    {dict.commerce.advanceToOrder}
                  </Button>
                )}
                {o.stage === 'order' && (
                  <Button size="sm" onClick={() => void transition(String(o.id), 'reserved')}>
                    {dict.commerce.reserveStock}
                  </Button>
                )}
                {(o.stage === 'reserved' || o.stage === 'order') && (
                  <Button size="sm" variant="secondary" onClick={() => void transition(String(o.id), 'preparing')}>
                    {dict.commerce.markPreparing}
                  </Button>
                )}
                {(o.stage === 'preparing' || o.stage === 'reserved') && (
                  <Button size="sm" onClick={() => void transition(String(o.id), 'delivered')}>
                    {dict.commerce.confirmDelivery}
                  </Button>
                )}
                {o.stage === 'delivered' && (
                  <Button size="sm" onClick={() => void transition(String(o.id), 'invoiced')}>
                    {dict.commerce.createInvoice}
                  </Button>
                )}
              </div>
            </Card>
            );
          })}
        </Tabs.Content>

        <Tabs.Content value="customers" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {customers.map((c) => (
            <Card key={String(c.id)} className="p-4 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h3 className="font-bold text-base truncate">{String(c.name)}</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {[c.phone, c.email].filter(Boolean).map(String).join(' • ') || '—'}
                </p>
                {Boolean(c.address) && (
                  <p className="text-xs text-[var(--text-muted)]">{String(c.address)}</p>
                )}
                <p className="text-xs pt-1">
                  {dict.commerce.balanceDue}: <strong>{formatMoney(Number(c.outstandingMinor), session?.organization.currency, locale)}</strong>
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${dict.common.edit} ${String(c.name)}`}
                onClick={() => openEditCustomer(c)}
                className="shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" /> {dict.common.edit}
              </Button>
            </Card>
          ))}
        </Tabs.Content>

        <Tabs.Content value="transfers" className="space-y-3">
          <div className="rounded-xl bg-[var(--bg-sand)] px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
            <span>{dict.commerce.internalTransferNote}</span>
            <InfoTooltip
              label={dict.ux.tooltips.internalTransferTitle}
              text={dict.ux.tooltips.internalTransferText}
            />
          </div>
          {transfers.map((tr) => (
            <Card key={String(tr.id)} className="p-4 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm">{String(tr.product_name)} → {String(tr.business_unit_name)}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  {String(tr.from_location_name)} → {String(tr.to_location_name)} • {String(tr.quantity)} {String(tr.unit)}
                </p>
              </div>
              <Badge tone="neutral">{formatMoney(Number(tr.internal_cost_minor), String(tr.currency), locale)}</Badge>
            </Card>
          ))}
        </Tabs.Content>

        <Tabs.Content value="invoices" className="space-y-3">
          {invoices.map((inv) => {
            const due = Math.max(0, Number(inv.total_minor) - Number(inv.paid_minor));
            const cur = String(inv.currency || session?.organization.currency || 'XOF');
            const factor = getCurrencyFactor(cur);
            const invStatus = String(inv.status || 'issued');
            const invStatusLabel =
              dict.commerce.invoiceStatuses[invStatus as keyof typeof dict.commerce.invoiceStatuses] || invStatus;
            return (
              <Card key={String(inv.id)} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{String(inv.invoice_number)}</span>
                    <span className="font-bold text-sm">{String(inv.customer_name)}</span>
                    <Badge tone={invStatus === 'paid' ? 'success' : invStatus === 'credited' || invStatus === 'void' ? 'neutral' : 'warning'}>
                      {invStatusLabel}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Total: {formatMoney(Number(inv.total_minor), cur, locale)} •{' '}
                    {dict.commerce.amountPaid}: {formatMoney(Number(inv.paid_minor), cur, locale)} •{' '}
                    {dict.commerce.balanceDue}: {formatMoney(due, cur, locale)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {due > 0 && invStatus !== 'credited' && invStatus !== 'void' && hasPermission('invoices.issue') && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setPayInvoiceId(String(inv.id));
                        setPayAmount(String(due / factor));
                        setModal('payment');
                      }}
                    >
                      {dict.commerce.recordPayment}
                    </Button>
                  )}
                  {invStatus !== 'void' && invStatus !== 'credited' && hasPermission('invoices.issue') && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCreditInvoiceId(String(inv.id));
                        setCreditCurrency(cur);
                        setCreditAmount(String(Number(inv.total_minor) / factor));
                        setCreditReason('');
                        setErr('');
                        setModal('credit');
                      }}
                    >
                      <FileMinus2 className="w-3.5 h-3.5" /> {dict.commerce.createCreditNote}
                    </Button>
                  )}
                  <a
                    href={`/api/invoices/${inv.id}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium min-h-[38px] hover:bg-[var(--bg-subtle)]"
                  >
                    <Download className="w-3.5 h-3.5" /> {dict.commerce.downloadPdf}
                  </a>
                </div>
              </Card>
            );
          })}
        </Tabs.Content>
      </Tabs.Root>

      <Modal
        open={modal === 'customer'}
        onOpenChange={(o) => {
          if (!o) {
            setModal(null);
            setEditingCustomerId(null);
          }
        }}
        title={editingCustomerId ? (locale === 'fr' ? 'Modifier le client' : 'Edit customer') : dict.commerce.addCustomer}
      >
        <form onSubmit={submitCustomer} className="space-y-4">
          <Field label="Nom" required><Input required value={custName} onChange={(e) => setCustName(e.target.value)} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Téléphone"><Input value={custPhone} onChange={(e) => setCustPhone(e.target.value)} /></Field>
            <Field label="E-mail"><Input type="email" value={custEmail} onChange={(e) => setCustEmail(e.target.value)} /></Field>
          </div>
          <Field label={locale === 'fr' ? 'Adresse' : 'Address'}>
            <Input value={custAddress} onChange={(e) => setCustAddress(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{editingCustomerId ? dict.common.save : dict.common.create}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modal === 'order'}
        onOpenChange={(o) => !o && setModal(null)}
        title={
          orderMode === 'direct'
            ? locale === 'fr'
              ? 'Vente directe comptant (1 clic)'
              : 'Direct cash sale (1-click)'
            : dict.commerce.newOrder
        }
      >
        <form onSubmit={submitOrder} className="space-y-3">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          {hasPermission('invoices.issue') && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={locale === 'fr' ? 'Type de vente' : 'Sale mode'}>
              <button
                type="button"
                onClick={() => setOrderMode('quote')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer px-3 ${
                  orderMode === 'quote'
                    ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {locale === 'fr' ? 'Devis / Commande' : 'Quote / Order'}
              </button>
              <button
                type="button"
                onClick={() => setOrderMode('direct')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer px-3 inline-flex items-center justify-center gap-1 ${
                  orderMode === 'direct'
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                {locale === 'fr' ? 'Vente directe' : 'Direct sale'}
              </button>
            </div>
          )}
          {orderMode === 'direct' && (
            <p className="rounded-xl bg-[var(--status-success-bg)]/60 text-[var(--brand-forest)] px-3 py-2 text-xs">
              {locale === 'fr'
                ? 'Idéal pour une vente sur place : déduit le stock ou le lot, génère la facture PDF et encaisse en une seule étape.'
                : 'Ideal for farm-gate sales: deducts stock or lot, issues the PDF receipt and records payment in one step.'}
            </p>
          )}
          <Field label="Client" required>
            <Select value={orderCustId || String(customers[0]?.id || '')} onChange={(e) => setOrderCustId(e.target.value)}>
              {customers.map((c) => (<option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>))}
            </Select>
          </Field>

          {lots.length > 0 && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={dict.commerce.newOrder}>
              <button
                type="button"
                onClick={() => setOrderLineKind('product')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer px-3 ${
                  orderLineKind === 'product'
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {dict.commerce.lineKindProduct}
              </button>
              <button
                type="button"
                onClick={() => setOrderLineKind('lot')}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer px-3 ${
                  orderLineKind === 'lot'
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {dict.commerce.lineKindLot}
              </button>
            </div>
          )}

          {orderLineKind === 'lot' && lots.length > 0 ? (
            <div className="space-y-2.5">
              <Field label={dict.commerce.selectLot} required>
                <Select
                  value={orderLotId || String(lots[0]?.id || '')}
                  onChange={(e) => setOrderLotId(e.target.value)}
                >
                  {lots.map((l) => (
                    <option key={String(l.id)} value={String(l.id)}>
                      {String(l.code)} — {String(l.name)} ({String(l.living_count)} {locale === 'fr' ? 'animaux' : 'animals'})
                    </option>
                  ))}
                </Select>
              </Field>
              {selectedLot && (
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <SpeciesIcon species={String(selectedLot.species_code || 'custom')} className="w-4 h-4 shrink-0" />
                  <span>
                    {locale === 'fr' ? String(selectedLot.species_name_fr || '') : String(selectedLot.species_name_en || '')} •{' '}
                    {String(selectedLot.living_count)} {dict.livestock.livingCount.toLowerCase()}
                  </span>
                </div>
              )}
              {Boolean(selectedLot?.withdrawal_until) &&
                new Date(String(selectedLot?.withdrawal_until)) > new Date() && (
                  <div className="rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border border-[var(--status-danger)] p-3 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold">
                        {formatWithdrawalCountdown(String(selectedLot?.withdrawal_until), locale)}
                      </p>
                      <p>
                        {dict.commerce.withdrawalBlockedHint}{' '}
                        <strong>{formatDateTime(String(selectedLot?.withdrawal_until), locale)}</strong>
                      </p>
                    </div>
                  </div>
                )}
            </div>
          ) : (
            <Field label="Produit" required>
              <Select value={orderProdId || String(products[0]?.id || '')} onChange={(e) => setOrderProdId(e.target.value)}>
                {products.map((p) => (<option key={String(p.id)} value={String(p.id)}>{String(p.name)} ({String(p.availableQty)} {String(p.unit)})</option>))}
              </Select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantité" required>
              <Input
                type="number"
                min={1}
                max={orderLineKind === 'lot' && selectedLot ? Number(selectedLot.living_count || 1) : undefined}
                value={orderQty}
                onChange={(e) => setOrderQty(Number(e.target.value))}
              />
            </Field>
            <Field label={locale === 'fr' ? `Prix unitaire (${session?.organization.currency || 'XOF'})` : `Unit price (${session?.organization.currency || 'XOF'})`} required>
              <Input type="number" step="any" min={0} required value={orderPrice} onChange={(e) => setOrderPrice(e.target.value)} />
            </Field>
          </div>
          {orderMode === 'direct' && (
            <Field label={locale === 'fr' ? 'Mode d’encaissement' : 'Payment method'}>
              <Select
                value={directPayMethod}
                onChange={(e) => setDirectPayMethod(e.target.value as typeof directPayMethod)}
              >
                <option value="cash">{locale === 'fr' ? 'Espèces (Cash)' : 'Cash'}</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="transfer">{locale === 'fr' ? 'Virement bancaire' : 'Bank transfer'}</option>
                <option value="card">{locale === 'fr' ? 'Carte bancaire' : 'Card'}</option>
              </Select>
            </Field>
          )}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs flex items-center justify-between">
            <span className="text-[var(--text-muted)]">{locale === 'fr' ? 'Total estimé' : 'Estimated total'}</span>
            <strong className="tabular-nums text-[var(--brand-forest)]">
              {formatMoney(
                Math.round(Number(orderQty || 0) * toMinorUnits(orderPrice || '0', session?.organization.currency || 'XOF')),
                session?.organization.currency || 'XOF',
                locale,
              )}
            </strong>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit" disabled={orderSubmitting}>
              {orderSubmitting
                ? dict.common.loading
                : orderMode === 'direct'
                  ? locale === 'fr' ? 'Valider & Encaisser' : 'Complete & Pay'
                  : dict.common.create}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'transfer'} onOpenChange={(o) => !o && setModal(null)} title={dict.commerce.internalTransferBtn}>
        <form onSubmit={submitTransfer} className="space-y-4">
          <Field label="Unité interne" required><Input required value={unitName} onChange={(e) => setUnitName(e.target.value)} /></Field>
          <Field label="Produit" required>
            <Select value={orderProdId || String(products[0]?.id || '')} onChange={(e) => setOrderProdId(e.target.value)}>
              {products.map((p) => (<option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="De">
              <Select value={fromLocId || String(locations[0]?.id || '')} onChange={(e) => setFromLocId(e.target.value)}>
                {locations.map((l) => (<option key={String(l.id)} value={String(l.id)}>{String(l.name)}</option>))}
              </Select>
            </Field>
            <Field label="Vers">
              <Select value={toLocId || String(locations.find((l) => l.location_type === 'restaurant')?.id || locations[0]?.id || '')} onChange={(e) => setToLocId(e.target.value)}>
                {locations.map((l) => (<option key={String(l.id)} value={String(l.id)}>{String(l.name)}</option>))}
              </Select>
            </Field>
          </div>
          <Field label="Quantité" required><Input type="number" min={1} value={orderQty} onChange={(e) => setOrderQty(Number(e.target.value))} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'payment'} onOpenChange={(o) => !o && setModal(null)} title={dict.commerce.recordPayment}>
        <form onSubmit={submitPayment} className="space-y-4">
          <Field label={locale === 'fr' ? 'Montant' : 'Amount'} required><Input required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></Field>
          <Field label={locale === 'fr' ? 'Mode de paiement' : 'Payment method'}>
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
              <option value="cash">{locale === 'fr' ? 'Espèces (Cash)' : 'Cash'}</option>
              <option value="mobile_money">Mobile Money</option>
              <option value="transfer">{locale === 'fr' ? 'Virement bancaire' : 'Bank transfer'}</option>
              <option value="card">{locale === 'fr' ? 'Carte bancaire' : 'Card'}</option>
              <option value="check">{locale === 'fr' ? 'Chèque' : 'Check'}</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === 'credit'} onOpenChange={(o) => !o && setModal(null)} title={dict.commerce.createCreditNote}>
        <form onSubmit={submitCreditNote} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label={`${dict.commerce.creditNoteAmount} (${creditCurrency})`} required>
            <Input required value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} />
          </Field>
          <Field label={dict.commerce.creditNoteReason} required>
            <Input required minLength={2} value={creditReason} onChange={(e) => setCreditReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
