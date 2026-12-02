'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, QrCode, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button, Card, Field, Input, Select } from '@/components/ui/primitives';
import { queueOfflineOperation } from '@/lib/offline/sync-client';

export default function WorkerScannerPage() {
  const { session, dict, locale, isOnline, hasPermission } = useFerma();
  const queryClient = useQueryClient();

  const [code, setCode] = useState('');
  const [scanResult, setScanResult] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [qty, setQty] = useState('25');
  const [lotId, setLotId] = useState('');
  const [feedback, setFeedback] = useState('');
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);

  const { data: lotsData } = useQuery({
    queryKey: ['worker-lots'],
    queryFn: async () => {
      const res = await fetch('/api/lots');
      return res.ok ? res.json() : { lots: [] };
    },
    enabled: !!session && hasPermission('animals.read'),
  });

  useEffect(() => {
    return () => {
      scannerRef.current?.stop().catch(() => {});
    };
  }, []);

  async function handleLookup(targetCode: string) {
    setErr('');
    setFeedback('');
    setScanResult(null);
    setLotId('');
    const cleaned = targetCode.trim();
    if (!cleaned) return;
    const res = await fetch(`/api/inventory/qr/${encodeURIComponent(cleaned)}`);
    const d = await res.json();
    if (!res.ok) {
      setErr(d.message || 'Référence introuvable');
      return;
    }
    setScanResult(d);
  }

  async function toggleCamera() {
    if (cameraOn) {
      await scannerRef.current?.stop().catch(() => {});
      scannerRef.current = null;
      setCameraOn(false);
      return;
    }
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const qr = new Html5Qrcode('fermaone-qr-reader');
      scannerRef.current = qr;
      setCameraOn(true);
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setCode(decodedText);
          void handleLookup(decodedText);
          void qr.stop().catch(() => {});
          setCameraOn(false);
        },
        () => {},
      );
    } catch {
      setErr(
        locale === 'fr'
          ? 'Caméra indisponible — utilisez la saisie manuelle ci-dessous.'
          : 'Camera unavailable — use manual entry below.',
      );
      setCameraOn(false);
    }
  }

  const scannedProduct = scanResult?.kind === 'product' ? (scanResult.product as Record<string, unknown>) : null;
  const scannedProductTargets = Array.isArray(scannedProduct?.target_species_codes)
    ? (scannedProduct.target_species_codes as string[])
    : [];
  const compatibleLots = ((lotsData?.lots || []) as Array<Record<string, unknown>>).filter(
    (l) => scannedProductTargets.length === 0 || scannedProductTargets.includes(String(l.species_code)),
  );

  async function issueFromScan(e: React.FormEvent) {
    e.preventDefault();
    if (!scanResult || scanResult.kind !== 'product' || !session) return;
    setErr('');
    setFeedback('');
    const product = scanResult.product as Record<string, unknown>;
    const balances = (scanResult.balances || []) as Array<Record<string, unknown>>;
    const firstBal = balances[0];
    if (!firstBal) {
      setErr(dict.inventory.outOfStock);
      return;
    }
    const targetLot = lotId || compatibleLots[0]?.id || null;

    if (isOnline) {
      const res = await fetch('/api/inventory/movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmId: session.activeFarmId || session.farms[0]?.id || null,
          productId: product.id,
          movementType: 'issue',
          quantity: Number(qty),
          fromLocationId: firstBal.stock_location_id,
          lotId: targetLot,
          reason: 'Sortie via Scanner QR',
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.message || 'Erreur');
        return;
      }
      setFeedback(`${dict.tasks.workSaved} — ${dict.common.sentToManager}`);
      await queryClient.invalidateQueries({ queryKey: ['inventory-overview'] });
      await handleLookup(String(product.qr_code));
    } else {
      await queueOfflineOperation({
        organizationId: session.organization.id,
        farmId: String(session.activeFarmId || session.farms[0]?.id),
        userId: session.user.id,
        entityType: 'stock_balance',
        entityId: String(product.id),
        expectedVersion: Number(firstBal.version || 1),
        action: 'issue_stock',
        payload: {
          productId: product.id,
          quantity: Number(qty),
          fromLocationId: firstBal.stock_location_id,
          lotId: targetLot,
          reason: 'Sortie QR hors ligne',
        },
      });
      setFeedback(`${dict.common.savedOnDevice} — ${dict.common.pendingSync}`);
    }
  }

  return (
    <AppShell>
      <div className="space-y-4 max-w-2xl mx-auto">
        {session?.role.code !== 'employee' && hasPermission('stock.read') && (
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {locale === 'fr' ? 'Retour aux Stocks & QR' : 'Back to Inventory & QR'}
          </Link>
        )}
        <h1 className="text-xl font-bold flex items-center gap-2">
          <QrCode className="w-5 h-5 text-[var(--brand-primary)]" />
          {dict.worker.scanTitle}
        </h1>

        <Card className="p-4 space-y-3">
          <div id="fermaone-qr-reader" className={cameraOn ? 'rounded-xl overflow-hidden' : 'hidden'} />
          <Button type="button" variant="outline" onClick={() => void toggleCamera()} className="w-full">
            <Camera className="w-4 h-4" />
            {cameraOn ? dict.worker.scanCameraStop : dict.worker.scanCameraStart}
          </Button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLookup(code);
            }}
            className="flex gap-2"
          >
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={dict.worker.scanPlaceholder}
              data-testid="qr-manual-input"
            />
            <Button type="submit" data-testid="qr-lookup-btn" aria-label={dict.common.search}>
              <Search className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        {err && <div className="rounded-xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
        {feedback && <div className="rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm font-medium">{feedback}</div>}

        {scanResult?.kind === 'product' && scannedProduct && (
          <Card className="p-4 space-y-3" data-testid="qr-scan-result">
            <div className="flex justify-between items-start gap-2">
              <div>
                <h2 className="font-bold text-base">{String(scannedProduct.name)}</h2>
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  {String(scannedProduct.qr_code)}
                </p>
                {scannedProductTargets.length > 0 && (
                  <p className="text-xs text-[var(--brand-primary)] mt-1">
                    {dict.inventory.targetSpecies}: {scannedProductTargets.join(', ')}
                  </p>
                )}
              </div>
              <Badge tone="success">{String(scannedProduct.unit)}</Badge>
            </div>

            <div className="space-y-1 text-xs">
              {((scanResult.balances || []) as Array<Record<string, unknown>>).map((b) => (
                <div key={String(b.id)} className="flex justify-between bg-[var(--bg-canvas)] rounded-lg px-3 py-2">
                  <span>{String(b.location_name)} ({String(b.batch_number || '-')})</span>
                  <strong className="tabular-nums">{String(b.on_hand_qty)}</strong>
                </div>
              ))}
            </div>

            {hasPermission('stock.issue') && (
              <form onSubmit={issueFromScan} className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                <Field label={dict.inventory.issueStock} required>
                  <Input type="number" step="0.1" min={0.1} value={qty} onChange={(e) => setQty(e.target.value)} required />
                </Field>
                {hasPermission('animals.read') && (
                  <Field
                    label={dict.livestock.lotName}
                    hint={scannedProductTargets.length > 0 ? `${dict.programs.compatibleLotsOnly}: ${scannedProductTargets.join(', ')}` : undefined}
                  >
                    <Select value={lotId || String(compatibleLots[0]?.id || '')} onChange={(e) => setLotId(e.target.value)}>
                      {compatibleLots.length === 0 && <option value="">{dict.common.none}</option>}
                      {compatibleLots.map((l) => (
                        <option key={String(l.id)} value={String(l.id)}>
                          {String(l.code)} — {String(l.name)} ({locale === 'fr' ? String(l.species_name_fr) : String(l.species_name_en)})
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Button type="submit" className="w-full">{dict.common.confirm}</Button>
              </form>
            )}
          </Card>
        )}

        {scanResult?.kind === 'animal' && (
          <Card className="p-4 space-y-2" data-testid="qr-scan-result">
            <h2 className="font-bold text-base">
              {String((scanResult.animal as Record<string, unknown>).tag_number)}
              {String((scanResult.animal as Record<string, unknown>).name || '').trim()
                ? ` — ${String((scanResult.animal as Record<string, unknown>).name)}`
                : ''}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {String((scanResult.animal as Record<string, unknown>).lot_code)} • {String((scanResult.animal as Record<string, unknown>).building_name || '-')}
            </p>
            <Link
              href={`/animals/lots/${String((scanResult.animal as Record<string, unknown>).lot_id)}`}
              className="inline-block text-xs font-semibold text-[var(--brand-primary)] hover:underline pt-1"
            >
              {locale === 'fr' ? 'Ouvrir la fiche du lot →' : 'Open lot details →'}
            </Link>
          </Card>
        )}

        {scanResult?.kind === 'lot' && (
          <Card className="p-4 space-y-2" data-testid="qr-scan-result">
            <div className="flex items-center gap-2.5">
              <SpeciesIcon species={String((scanResult.lot as Record<string, unknown>).species_code)} withBadge className="w-6 h-6" />
              <div>
                <h2 className="font-bold text-base">
                  {String((scanResult.lot as Record<string, unknown>).code)} — {String((scanResult.lot as Record<string, unknown>).name)}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {locale === 'fr'
                    ? String((scanResult.lot as Record<string, unknown>).species_name_fr)
                    : String((scanResult.lot as Record<string, unknown>).species_name_en)}{' '}
                  • {String((scanResult.lot as Record<string, unknown>).living_count)} {dict.livestock.livingCount.toLowerCase()} •{' '}
                  {String((scanResult.lot as Record<string, unknown>).building_name || '-')}
                </p>
              </div>
            </div>
            <Link
              href={`/animals/lots/${String((scanResult.lot as Record<string, unknown>).id)}`}
              className="inline-block text-xs font-semibold text-[var(--brand-primary)] hover:underline pt-1"
            >
              {locale === 'fr' ? 'Ouvrir ce lot →' : 'Open lot →'}
            </Link>
          </Card>
        )}

        {scanResult?.kind === 'building' && (
          <Card className="p-4 space-y-3" data-testid="qr-scan-result">
            <div>
              <h2 className="font-bold text-base">
                {String((scanResult.building as Record<string, unknown>).code)} — {String((scanResult.building as Record<string, unknown>).name)}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {dict.farmMap.occupancy}: {String((scanResult.building as Record<string, unknown>).occupancy)} /{' '}
                {String((scanResult.building as Record<string, unknown>).max_capacity)}
              </p>
            </div>
            {Array.isArray(scanResult.lots) && (scanResult.lots as Array<Record<string, unknown>>).length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                {(scanResult.lots as Array<Record<string, unknown>>).map((bl) => (
                  <Link
                    key={String(bl.id)}
                    href={`/animals/lots/${bl.id}`}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="font-semibold">
                      {String(bl.code)} — {String(bl.name)}
                    </span>
                    <Badge tone="sand">{String(bl.living_count)}</Badge>
                  </Link>
                ))}
              </div>
            )}
            {session?.role.code !== 'employee' && (
              <Link href="/farm-map" className="inline-block text-xs font-semibold text-[var(--brand-primary)] hover:underline">
                {dict.nav.farmMap} →
              </Link>
            )}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
