'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Edit3, Package, Plus, QrCode, Search, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, SkeletonCards } from '@/components/ui/primitives';
import { PhotoUploadField } from '@/components/ui/PhotoUploadField';
import { PhotoThumb } from '@/components/ui/PhotoLightbox';
import { useToast } from '@/components/ui/Toaster';
import { formatMoney, getCurrencyFactor, toMinorUnits } from '@/lib/format/money';
import { formatDateTime } from '@/lib/format/dates';

export default function InventoryPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['inventory-overview'],
    queryFn: async () => (await fetch('/api/inventory/products')).json(),
    enabled: !!session,
  });

  const { data: lotsData } = useQuery({
    queryKey: ['lots-overview'],
    queryFn: async () => {
      const res = await fetch('/api/lots');
      return res.ok ? res.json() : { lots: [] };
    },
    enabled: !!session && hasPermission('animals.read'),
  });

  const { data: catalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  // Strict Domain Separation Filters: Category (Feed vs Vaccines vs Veterinary vs Sale vs Other) + Species + Quick Search + Alerts
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [speciesFilter, setSpeciesFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [alertsOnly, setAlertsOnly] = useState<boolean>(false);

  const [modal, setModal] = useState<'product' | 'move' | 'qr' | null>(null);
  const [moveType, setMoveType] = useState<'receive' | 'issue' | 'transfer' | 'adjust' | 'damage_expire'>('receive');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [lotId, setLotId] = useState('');
  const [quantity, setQuantity] = useState(10);
  const [batchNumber, setBatchNumber] = useState('');
  const [reason, setReason] = useState('');
  const [qrView, setQrView] = useState<{ product: { name: string; sku: string; qr_code: string }; svg: string } | null>(null);

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'feed' | 'veterinary' | 'vaccine' | 'equipment' | 'supplies' | 'packaging' | 'sale_product'>('feed');
  const [unit, setUnit] = useState('kg');
  const [costInput, setCostInput] = useState('400');
  const [saleInput, setSaleInput] = useState('0');
  const [minThreshold, setMinThreshold] = useState(50);
  const [targetSpeciesCodes, setTargetSpeciesCodes] = useState<string[]>([]);
  const [productPhotoId, setProductPhotoId] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === 'receive' && hasPermission('stock.receive')) {
        setErr('');
        setMoveType('receive');
        setModal('move');
        window.history.replaceState({}, '', '/inventory');
      }
    }, 0);
    const onQuick = (ev: Event) => {
      const detail = (ev as CustomEvent<{ target?: string }>).detail;
      if (detail?.target === 'stock-receive' && hasPermission('stock.receive')) {
        setErr('');
        setMoveType('receive');
        setModal('move');
      }
    };
    window.addEventListener('ferma:quick-open', onQuick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('ferma:quick-open', onQuick);
    };
  }, [hasPermission]);

  const allProducts = (data?.products || []) as Array<Record<string, unknown>>;
  const allBalances = (data?.balances || []) as Array<Record<string, unknown>>;
  const locations = (data?.locations || []) as Array<Record<string, unknown>>;
  const movements = (data?.movements || []) as Array<Record<string, unknown>>;
  const speciesList = (catalogData?.species || []) as Array<Record<string, unknown>>;
  const speciesByCode = new Map(speciesList.map((s) => [String(s.code), s]));

  const activeProdId = selectedProductId || String(allProducts[0]?.id || '');
  const availByLocForActiveProd = new Map<string, number>();
  for (const b of allBalances) {
    if (String(b.product_id) !== activeProdId) continue;
    const locKey = String(b.stock_location_id);
    const avail = Math.max(0, Number(b.on_hand_qty || 0) - Number(b.reserved_qty || 0));
    availByLocForActiveProd.set(locKey, (availByLocForActiveProd.get(locKey) || 0) + avail);
  }
  const bestStockedLocationId = (() => {
    let bestId = String(locations[0]?.id || '');
    let bestQty = -1;
    for (const l of locations) {
      const id = String(l.id);
      const q = availByLocForActiveProd.get(id) ?? 0;
      if (q > bestQty) {
        bestQty = q;
        bestId = id;
      }
    }
    return bestQty > 0 ? bestId : String(locations[0]?.id || '');
  })();
  const effectiveLocationId =
    locationId ||
    (moveType === 'receive' ? String(locations[0]?.id || '') : bestStockedLocationId);

  const alertProductsCount = allProducts.filter(
    (p) => Number(p.availableQty) <= 0 || Boolean(p.lowStock),
  ).length;
  const totalValuationMinor = allProducts.reduce(
    (sum, p) => sum + Math.round(Number(p.onHandQty || 0) * Number(p.purchase_cost_minor || 0)),
    0,
  );
  const farmCurrency = session?.organization.currency || String(allProducts[0]?.currency || 'XOF');

  const qLower = searchQuery.trim().toLowerCase();
  const filteredProducts = allProducts.filter((p) => {
    if (alertsOnly && !(Number(p.availableQty) <= 0 || Boolean(p.lowStock))) {
      return false;
    }
    if (categoryFilter === 'other') {
      if (!['equipment', 'supplies', 'packaging'].includes(String(p.category))) return false;
    } else if (categoryFilter && String(p.category) !== categoryFilter) {
      return false;
    }
    if (speciesFilter) {
      const targets = Array.isArray(p.target_species_codes) ? (p.target_species_codes as string[]) : [];
      if (targets.length > 0 && !targets.includes(speciesFilter)) return false;
    }
    if (qLower) {
      const hay = `${String(p.sku || '')} ${String(p.name || '')} ${String(p.category || '')}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const activeMoveProduct =
    allProducts.find((p) => String(p.id) === (selectedProductId || String(allProducts[0]?.id || ''))) || null;
  const activeMoveTargets = Array.isArray(activeMoveProduct?.target_species_codes)
    ? (activeMoveProduct.target_species_codes as string[])
    : [];
  // Strictly restrict destination lot selector when issuing feed/vaccine/etc.
  const compatibleIssueLots = ((lotsData?.lots || []) as Array<Record<string, unknown>>).filter(
    (l) => activeMoveTargets.length === 0 || activeMoveTargets.includes(String(l.species_code)),
  );

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['inventory-overview'] });
  }

  function openEditProduct(p: Record<string, unknown>) {
    const cur = String(p.currency || session?.organization.currency || 'XOF');
    const factor = getCurrencyFactor(cur);
    setErr('');
    setEditingProductId(String(p.id));
    setSku(String(p.sku || ''));
    setName(String(p.name || ''));
    setCategory((String(p.category || 'feed') as typeof category));
    setUnit(String(p.unit || 'kg'));
    setCostInput(String(Number(p.purchase_cost_minor || 0) / factor));
    setSaleInput(String(Number(p.sale_price_minor || 0) / factor));
    setMinThreshold(Number(p.min_threshold || 0));
    setTargetSpeciesCodes(Array.isArray(p.target_species_codes) ? (p.target_species_codes as string[]) : []);
    setProductPhotoId(p.photo_file_id ? String(p.photo_file_id) : null);
    setModal('product');
  }

  async function createNewProduct(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const currency = session?.organization.currency || 'XOF';
    const isEdit = Boolean(editingProductId);
    const catPrefixes: Record<string, string> = {
      feed: 'ALIM',
      vaccine: 'VAC',
      veterinary: 'VETO',
      sale_product: 'VENT',
      equipment: 'EQUIP',
      supplies: 'FOURN',
      packaging: 'EMB',
    };
    const finalSku =
      sku.trim() ||
      `${catPrefixes[category] || 'PROD'}-${String(Date.now()).slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
    const res = await fetch(isEdit ? `/api/inventory/products/${editingProductId}` : '/api/inventory/products', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: session?.activeFarmId || null,
        sku: finalSku,
        name,
        category,
        unit,
        purchaseCostMinor: toMinorUnits(costInput || '0', currency),
        salePriceMinor: toMinorUnits(saleInput || '0', currency),
        minThreshold: Number(minThreshold),
        targetSpeciesCodes,
        photoFileId: productPhotoId,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    setEditingProductId(null);
    setSku('');
    setName('');
    setTargetSpeciesCodes([]);
    setProductPhotoId(null);
    toast.success(
      isEdit
        ? locale === 'fr' ? 'Produit mis à jour.' : 'Product updated.'
        : locale === 'fr' ? 'Produit ajouté au catalogue.' : 'Product created.',
    );
    await refresh();
  }

  async function submitMovement(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const prodId = selectedProductId || String(allProducts[0]?.id || '');
    const loc = effectiveLocationId || String(locations[0]?.id || '');
    const res = await fetch('/api/inventory/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId: session?.activeFarmId || null,
        productId: prodId,
        movementType: moveType,
        quantity: Number(quantity),
        fromLocationId: moveType === 'receive' ? null : loc,
        toLocationId: moveType === 'receive' ? loc : moveType === 'transfer' ? toLocationId || loc : null,
        lotId: moveType === 'issue' && lotId ? lotId : null,
        batchNumber: batchNumber || undefined,
        reason,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.message || 'Erreur'); return; }
    setModal(null);
    toast.success(locale === 'fr' ? 'Mouvement de stock enregistré.' : 'Stock movement recorded.');
    await refresh();
  }

  async function openQrLabel(productId: string) {
    const res = await fetch(`/api/inventory/products/${productId}/label`);
    if (res.ok) {
      setQrView(await res.json());
      setModal('qr');
    }
  }

  const moveModalTitle =
    moveType === 'receive'
      ? dict.inventory.receiveStock
      : moveType === 'issue'
        ? dict.inventory.issueStock
        : moveType === 'transfer'
          ? dict.inventory.transferStock
          : moveType === 'damage_expire'
            ? dict.inventory.reportDamage
            : dict.inventory.adjustStock;

  return (
    <AppShell requiredPermission="stock.read">
      <PageHeader
        title={dict.inventory.title}
        subtitle={dict.inventory.subtitle}
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <Link
              href="/worker/scanner"
              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-medium min-h-[44px] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="truncate">{dict.inventory.openScanner}</span>
            </Link>
            {hasPermission('stock.receive') && (
              <Button
                variant="secondary"
                className="w-full sm:w-auto text-xs sm:text-sm px-3 sm:px-4"
                onClick={() => {
                  setErr('');
                  setMoveType('receive');
                  setModal('move');
                }}
              >
                <ArrowDownToLine className="w-4 h-4 shrink-0" />
                <span className="truncate">{dict.inventory.receiveStock}</span>
              </Button>
            )}
            {hasPermission('stock.issue') && (
              <Button
                variant="outline"
                className="w-full sm:w-auto text-xs sm:text-sm px-3 sm:px-4"
                onClick={() => {
                  setErr('');
                  setMoveType('issue');
                  setLocationId('');
                  setLotId('');
                  setModal('move');
                }}
              >
                <ArrowUpFromLine className="w-4 h-4 shrink-0" />
                <span className="truncate">{dict.inventory.issueStock}</span>
              </Button>
            )}
            {hasPermission('stock.receive') && (
              <Button
                className="w-full sm:w-auto text-xs sm:text-sm px-3 sm:px-4"
                onClick={() => {
                  setErr('');
                  setEditingProductId(null);
                  setSku('');
                  setName('');
                  setTargetSpeciesCodes([]);
                  setProductPhotoId(null);
                  setModal('product');
                }}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">{dict.inventory.addProduct}</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Quick Stock KPI Summary & One-Tap Alert Filter */}
      {!isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 mb-4">
          <button
            type="button"
            onClick={() => setAlertsOnly(false)}
            className={`text-left rounded-[14px] border p-3.5 transition-colors cursor-pointer ${
              !alertsOnly
                ? 'border-[var(--brand-primary)] bg-[var(--bg-surface)] shadow-xs'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
              <span>{locale === 'fr' ? 'Produits actifs' : 'Active products'}</span>
              <Package className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold mt-1 tabular-nums">{allProducts.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setAlertsOnly((prev) => !prev)}
            className={`text-left rounded-[14px] border p-3.5 transition-colors cursor-pointer ${
              alertsOnly
                ? 'border-[var(--status-danger)] bg-[var(--status-danger-bg)]/60 shadow-xs'
                : alertProductsCount > 0
                  ? 'border-[var(--status-warning)] bg-[var(--status-warning-bg)]/45 hover:bg-[var(--status-warning-bg)]/70'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
              <span className="truncate">{locale === 'fr' ? 'Stock bas / rupture' : 'Low / out of stock'}</span>
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  alertProductsCount > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--text-muted)]'
                }`}
              />
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <p
                className={`text-xl sm:text-2xl font-extrabold tabular-nums ${
                  alertProductsCount > 0 ? 'text-[var(--status-danger-text)]' : ''
                }`}
              >
                {alertProductsCount}
              </p>
              {alertsOnly && (
                <span className="text-[10px] font-bold uppercase text-[var(--status-danger-text)]">
                  {locale === 'fr' ? 'Filtre actif' : 'Filtered'}
                </span>
              )}
            </div>
          </button>

          <div className="col-span-2 sm:col-span-1 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              {locale === 'fr' ? 'Valeur du stock' : 'Stock valuation'}
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-[var(--brand-forest)] mt-1 tabular-nums truncate">
              {formatMoney(totalValuationMinor, farmCurrency, locale)}
            </p>
          </div>
        </div>
      )}

      {/* Search + Strict Separation Filters: Category Tabs + Species */}
      <div className="space-y-2.5 mb-5">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              locale === 'fr' ? 'Rechercher un produit ou code...' : 'Search product or code...'
            }
            className="pl-9 pr-9"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={dict.common.close}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: '', label: dict.tasks.allCategories },
              { id: 'feed', label: dict.inventory.categories.feed },
              { id: 'vaccine', label: dict.inventory.categories.vaccine },
              { id: 'veterinary', label: dict.inventory.categories.veterinary },
              { id: 'sale_product', label: dict.inventory.categories.sale_product },
              { id: 'other', label: `${dict.inventory.categories.equipment} & +` },
            ] as const
          ).map((c) => (
            <button
              key={c.id || 'all-inv'}
              type="button"
              onClick={() => setCategoryFilter(c.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                categoryFilter === c.id
                  ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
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
        </div>
      </div>

      {isLoading ? (
        <SkeletonCards count={6} cols="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      ) : (
        <div className="space-y-6">
          {filteredProducts.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[var(--text-muted)]">{dict.common.noResults}</Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredProducts.map((p) => {
                const targets = Array.isArray(p.target_species_codes) ? (p.target_species_codes as string[]) : [];
                const catLabel =
                  dict.inventory.categories[String(p.category) as keyof typeof dict.inventory.categories] ||
                  String(p.category);
                return (
                  <Card key={String(p.id)} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0">
                        {Boolean(p.photo_file_id) && (
                          <PhotoThumb
                            fileId={String(p.photo_file_id)}
                            label={String(p.name)}
                            caption={`${String(p.sku)} — ${String(p.name)}`}
                            size="md"
                          />
                        )}
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-sand)]">
                            {String(p.sku)}
                          </span>
                          <h2 className="font-bold text-base mt-1">{String(p.name)}</h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <Badge tone={p.category === 'vaccine' || p.category === 'veterinary' ? 'danger' : p.category === 'feed' ? 'success' : 'sand'}>
                            {catLabel}
                          </Badge>
                          {targets.length === 0 ? (
                            <Badge tone="neutral">{dict.inventory.multiSpecies}</Badge>
                          ) : (
                            targets.map((code) => {
                              const sp = speciesByCode.get(code);
                              return (
                                <Badge key={code} tone="neutral">
                                  <SpeciesIcon species={code} className="w-3 h-3" />
                                  {sp ? (locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)) : code}
                                </Badge>
                              );
                            })
                          )}
                        </div>
                        </div>
                      </div>
                      <Badge
                        tone={Number(p.availableQty) <= 0 ? 'danger' : p.lowStock ? 'warning' : 'success'}
                        className="shrink-0 whitespace-nowrap"
                      >
                        {Number(p.availableQty) <= 0
                          ? dict.inventory.outOfStock
                          : p.lowStock
                            ? dict.inventory.lowStock
                            : dict.inventory.inStock}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-canvas)] p-2.5 text-center text-xs">
                      <div>
                        <p className="font-bold tabular-nums">{String(p.onHandQty)} {String(p.unit)}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{dict.inventory.onHand}</p>
                      </div>
                      <div>
                        <p className="font-bold tabular-nums">{String(p.reservedQty)} {String(p.unit)}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{dict.inventory.reserved}</p>
                      </div>
                      <div>
                        <p className="font-bold tabular-nums text-[var(--brand-forest)]">{String(p.availableQty)} {String(p.unit)}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{dict.inventory.freeAvailable}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                      <span className="text-[var(--text-muted)] font-medium">
                        {formatMoney(Number(p.purchase_cost_minor), String(p.currency), locale)} / {String(p.unit)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hasPermission('stock.receive') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`${dict.common.edit} ${String(p.sku)}`}
                            onClick={() => openEditProduct(p)}
                          >
                            <Edit3 className="w-3.5 h-3.5" /> {dict.common.edit}
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => void openQrLabel(String(p.id))}>
                          <QrCode className="w-3.5 h-3.5" />
                          <span className="hidden min-[360px]:inline">{dict.inventory.printQrLabel}</span>
                          <span className="min-[360px]:hidden">QR</span>
                        </Button>
                      </div>
                    </div>

                    {(hasPermission('stock.receive') || hasPermission('stock.issue')) && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]/70">
                        {hasPermission('stock.receive') && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="w-full text-xs"
                            onClick={() => {
                              setErr('');
                              setSelectedProductId(String(p.id));
                              setLocationId('');
                              setLotId('');
                              setMoveType('receive');
                              setModal('move');
                            }}
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                            <span>{locale === 'fr' ? '+ Entrée' : '+ Receive'}</span>
                          </Button>
                        )}
                        {hasPermission('stock.issue') && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full text-xs"
                            disabled={Number(p.availableQty) <= 0}
                            onClick={() => {
                              setErr('');
                              setSelectedProductId(String(p.id));
                              setLocationId('');
                              setLotId('');
                              setMoveType('issue');
                              setModal('move');
                            }}
                          >
                            <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" />
                            <span>{locale === 'fr' ? '− Sortie' : '− Issue'}</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-base">{dict.inventory.ledger}</h2>
              <Badge tone="neutral">{movements.length}</Badge>
            </div>

            {movements.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">{dict.common.noResults}</p>
            ) : (
              <>
                {/* Mobile Movement Cards (< md): Zero horizontal clipping */}
                <div className="space-y-2.5 md:hidden">
                  {movements.map((m) => {
                    const mType = String(m.movement_type);
                    const typeLabel =
                      dict.inventory.movementTypes[mType as keyof typeof dict.inventory.movementTypes] || mType;
                    const tone =
                      mType === 'receive'
                        ? 'success'
                        : mType === 'damage_expire'
                          ? 'danger'
                          : mType === 'issue'
                            ? 'warning'
                            : 'sand';
                    const sign = mType === 'receive' ? '+' : mType === 'issue' || mType === 'damage_expire' ? '−' : '';
                    return (
                      <div
                        key={String(m.id)}
                        className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={tone}>{typeLabel}</Badge>
                          <span className="font-extrabold tabular-nums text-sm text-[var(--text-primary)]">
                            {sign}
                            {Number(m.quantity)} {String(m.unit)}
                          </span>
                        </div>
                        <p className="font-semibold text-[var(--text-primary)]">{String(m.product_name)}</p>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                          <span>{String(m.lot_code || m.to_location_name || m.from_location_name || '-')}</span>
                          <span>{String(m.actor_name || '-')}</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {formatDateTime(String(m.occurred_at), locale)}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <th className="py-2 pr-3">{dict.common.date}</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">{locale === 'fr' ? 'Produit' : 'Product'}</th>
                        <th className="py-2 pr-3">{locale === 'fr' ? 'Qté' : 'Qty'}</th>
                        <th className="py-2 pr-3">{locale === 'fr' ? 'Lot / Emplacement' : 'Lot / Location'}</th>
                        <th className="py-2">{locale === 'fr' ? 'Acteur' : 'Actor'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map((m) => (
                        <tr key={String(m.id)} className="border-b border-[var(--border-subtle)]/60">
                          <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(String(m.occurred_at), locale)}</td>
                          <td className="py-2 pr-3 font-semibold">
                            {dict.inventory.movementTypes[String(m.movement_type) as keyof typeof dict.inventory.movementTypes] ||
                              String(m.movement_type)}
                          </td>
                          <td className="py-2 pr-3">{String(m.product_name)}</td>
                          <td className="py-2 pr-3 tabular-nums font-bold">
                            {Number(m.quantity)} {String(m.unit)}
                          </td>
                          <td className="py-2 pr-3">{String(m.lot_code || m.to_location_name || m.from_location_name || '-')}</td>
                          <td className="py-2">{String(m.actor_name || '-')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      {/* Create / Edit Product Modal with Target Species Selection */}
      <Modal
        open={modal === 'product'}
        onOpenChange={(o) => {
          if (!o) {
            setModal(null);
            setEditingProductId(null);
          }
        }}
        title={editingProductId ? (locale === 'fr' ? 'Modifier le produit' : 'Edit product') : dict.inventory.addProduct}
      >
        <form onSubmit={createNewProduct} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={locale === 'fr' ? 'Code produit (auto si vide)' : 'Product code (auto if blank)'}>
              <Input
                disabled={Boolean(editingProductId)}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder={locale === 'fr' ? 'Auto — ex. ALIM-4821' : 'Auto — e.g. FEED-4821'}
              />
            </Field>
            <Field label={locale === 'fr' ? 'Unité' : 'Unit'} required>
              <Input required value={unit} onChange={(e) => setUnit(e.target.value)} />
            </Field>
          </div>
          <Field label="Nom" required><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Catégorie">
            <Select value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="feed">{dict.inventory.categories.feed}</option>
              <option value="veterinary">{dict.inventory.categories.veterinary}</option>
              <option value="vaccine">{dict.inventory.categories.vaccine}</option>
              <option value="sale_product">{dict.inventory.categories.sale_product}</option>
              <option value="equipment">{dict.inventory.categories.equipment}</option>
              <option value="supplies">{dict.inventory.categories.supplies}</option>
              <option value="packaging">{dict.inventory.categories.packaging}</option>
            </Select>
          </Field>
          <Field label={dict.inventory.targetSpecies} hint={dict.inventory.multiSpecies}>
            <div className="flex flex-wrap gap-2 pt-1">
              {speciesList.map((sp) => {
                const code = String(sp.code);
                const checked = targetSpeciesCodes.includes(code);
                return (
                  <label key={code} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setTargetSpeciesCodes((prev) =>
                          e.target.checked ? [...prev, code] : prev.filter((x) => x !== code),
                        )
                      }
                    />
                    <SpeciesIcon species={code} className="w-3.5 h-3.5" />
                    <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
                  </label>
                );
              })}
            </div>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={dict.inventory.unitCost}><Input value={costInput} onChange={(e) => setCostInput(e.target.value)} /></Field>
            <Field label={dict.inventory.salePrice}><Input value={saleInput} onChange={(e) => setSaleInput(e.target.value)} /></Field>
            <Field label={dict.inventory.minThreshold}><Input type="number" value={minThreshold} onChange={(e) => setMinThreshold(Number(e.target.value))} /></Field>
          </div>
          <PhotoUploadField
            value={productPhotoId}
            onChange={setProductPhotoId}
            label={dict.ux.productPhoto}
            uploadingLabel={dict.worker.uploadingPhoto}
            attachedLabel={dict.ux.productPhotoAttached}
            removeLabel={dict.worker.removePhoto}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{editingProductId ? dict.common.save : dict.common.create}</Button>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal — Filters compatible lots strictly on 'issue' */}
      <Modal open={modal === 'move'} onOpenChange={(o) => !o && setModal(null)} title={moveModalTitle}>
        <form onSubmit={submitMovement} className="space-y-4">
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          <Field label="Action">
            <Select value={moveType} onChange={(e) => setMoveType(e.target.value as typeof moveType)}>
              <option value="receive">{dict.inventory.receiveStock}</option>
              <option value="issue">{dict.inventory.issueStock}</option>
              <option value="transfer">{dict.inventory.transferStock}</option>
              <option value="damage_expire">{dict.inventory.reportDamage}</option>
              <option value="adjust">{dict.inventory.adjustStock}</option>
            </Select>
          </Field>
          <Field label={locale === 'fr' ? 'Produit' : 'Product'} required>
            <Select
              value={activeProdId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setLocationId('');
                setLotId('');
              }}
            >
              {allProducts.map((p) => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.name)} ({String(p.onHandQty)} {String(p.unit)})
                </option>
              ))}
            </Select>
          </Field>
          <Field label={dict.inventory.location} required>
            <Select value={effectiveLocationId} onChange={(e) => setLocationId(e.target.value)}>
              {locations.map((l) => {
                const avail = availByLocForActiveProd.get(String(l.id)) ?? 0;
                const unitLbl = String(activeMoveProduct?.unit || '');
                return (
                  <option key={String(l.id)} value={String(l.id)}>
                    {String(l.name)}
                    {moveType !== 'receive' ? ` (${avail} ${unitLbl} ${locale === 'fr' ? 'dispo' : 'avail.'})` : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
          {moveType === 'transfer' && (
            <Field label="Destination">
              <Select value={toLocationId || String(locations[0]?.id || '')} onChange={(e) => setToLocationId(e.target.value)}>
                {locations.map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>{String(l.name)}</option>
                ))}
              </Select>
            </Field>
          )}
          {moveType === 'issue' && (
            <Field
              label={dict.livestock.lotName}
              hint={
                activeMoveTargets.length > 0
                  ? `${dict.programs.compatibleLotsOnly}: ${activeMoveTargets
                      .map((code) => {
                        const sp = speciesByCode.get(code);
                        return sp ? (locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)) : code;
                      })
                      .join(', ')}`
                  : undefined
              }
            >
              <Select value={lotId} onChange={(e) => setLotId(e.target.value)}>
                <option value="">{dict.common.none}</option>
                {compatibleIssueLots.map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    {String(l.code)} — {String(l.name)} ({locale === 'fr' ? String(l.species_name_fr) : String(l.species_name_en)})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantité" required><Input type="number" step="0.01" min={0.01} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} required /></Field>
            <Field label={dict.inventory.batchNumber}><Input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} /></Field>
          </div>
          <Field label={dict.common.reason}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>{dict.common.cancel}</Button>
            <Button type="submit">{dict.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      {/* Printable QR Label Modal */}
      <Modal open={modal === 'qr'} onOpenChange={(o) => !o && setModal(null)} title={dict.inventory.printQrLabel}>
        {qrView && (
          <div className="flex flex-col items-center text-center gap-3 py-2">
            <div dangerouslySetInnerHTML={{ __html: qrView.svg }} className="border p-3 rounded-xl bg-white" />
            <div>
              <p className="font-bold text-base">{qrView.product.name}</p>
              <p className="font-mono text-xs text-[var(--text-muted)]">{qrView.product.qr_code} • {qrView.product.sku}</p>
            </div>
            <Button variant="outline" onClick={() => window.print()}>Imprimer / Print</Button>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
