'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowRightLeft, Edit3, GripVertical, LayoutGrid, Map as MapIcon, Plus, Printer, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { FarmMapBlueprint, type BlueprintBuilding, type BlueprintLot } from '@/components/farm/FarmMapBlueprint';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, SkeletonCards } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';

interface BuildingLot {
  id: string;
  code: string;
  name: string;
  living_count: number;
  species_code: string;
  species_name_fr?: string;
  species_name_en?: string;
}

interface BuildingItem {
  id: string;
  code: string;
  name: string;
  compatible_species_codes: string[];
  max_capacity: number;
  occupancy: number;
  utilizationPct: number | null;
  overCapacity: boolean;
  is_isolation: boolean;
  health_restriction_note: string;
  incomingMovementsCount: number;
  outgoingMovementsCount: number;
  lots: BuildingLot[];
}

export default function FarmMapPage() {
  const { session, dict, locale, hasPermission } = useFerma();
  const toast = useToast();
  const queryClient = useQueryClient();
  const farmId = session?.activeFarmId || session?.farms[0]?.id;

  const { data, isLoading } = useQuery({
    queryKey: ['buildings', farmId],
    queryFn: async () => {
      const res = await fetch(farmId ? `/api/buildings?farmId=${farmId}` : '/api/buildings');
      return res.json() as Promise<{ buildings: BuildingItem[] }>;
    },
    enabled: !!session,
  });

  const { data: catalogData } = useQuery({
    queryKey: ['species-catalog'],
    queryFn: async () => (await fetch('/api/species')).json(),
    enabled: !!session,
  });

  const [mapView, setMapView] = useState<'blueprint' | 'cards'>('blueprint');
  const [speciesFilter, setSpeciesFilter] = useState<string>('');
  const [open, setOpen] = useState(false);
  const [editingBuildingId, setEditingBuildingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [maxCapacity, setMaxCapacity] = useState(120);
  const [speciesListText, setSpeciesListText] = useState('pig');
  const [isIsolation, setIsIsolation] = useState(false);
  const [restrictionNote, setRestrictionNote] = useState('');

  // Interactive Quick Transfer State
  const [transferCtx, setTransferCtx] = useState<{ lot: BuildingLot; fromBuilding: BuildingItem } | null>(null);
  const [destBuildingId, setDestBuildingId] = useState('');
  const [transferQty, setTransferQty] = useState(10);
  const [confirmNow, setConfirmNow] = useState(true);
  const [transferErr, setTransferErr] = useState('');
  const [transferMsg, setTransferMsg] = useState('');
  const [draggedLot, setDraggedLot] = useState<{ lot: BuildingLot; fromBuilding: BuildingItem } | null>(null);
  const [touchMoveLot, setTouchMoveLot] = useState<{ lot: BuildingLot; fromBuilding: BuildingItem } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [sheetView, setSheetView] = useState<{
    building: { code: string; name: string; max_capacity: number; is_isolation: boolean; compatible_species_codes: string[]; farm_name: string };
    lots: Array<{ code: string; name: string; living_count: number; species_name_fr: string; species_name_en: string; phase_name_fr?: string; phase_name_en?: string }>;
    qrCode: string;
    svg: string;
    organizationName: string;
  } | null>(null);

  const allBuildings = data?.buildings || [];
  const speciesList = (catalogData?.species || []) as Array<Record<string, unknown>>;

  const filteredBuildings = allBuildings.filter((b) => {
    if (!speciesFilter) return true;
    if (speciesFilter === '__isolation__') return b.is_isolation;
    return b.compatible_species_codes.length === 0 || b.compatible_species_codes.includes(speciesFilter);
  });

  const totalCapacity = filteredBuildings.reduce((s, b) => s + Number(b.max_capacity || 0), 0);
  const totalOccupancy = filteredBuildings.reduce((s, b) => s + Number(b.occupancy || 0), 0);
  const freeSpots = Math.max(0, totalCapacity - totalOccupancy);
  const globalPct = totalCapacity > 0 ? Math.min(100, Math.round((totalOccupancy / totalCapacity) * 100)) : 0;

  const compatibleDestinations = transferCtx
    ? allBuildings.filter(
        (dest) =>
          dest.id !== transferCtx.fromBuilding.id &&
          !dest.is_isolation &&
          (dest.compatible_species_codes.length === 0 ||
            dest.compatible_species_codes.includes(transferCtx.lot.species_code)),
      )
    : [];
  const activeDest =
    compatibleDestinations.find((d) => d.id === (destBuildingId || compatibleDestinations[0]?.id)) || null;
  const maxTransfer = transferCtx ? Math.max(1, Number(transferCtx.lot.living_count)) : 1;
  const clampedTransferQty = Math.min(Math.max(1, transferQty), maxTransfer);
  const projectedOcc = activeDest ? Number(activeDest.occupancy) + clampedTransferQty : 0;
  const projectedOver = activeDest ? projectedOcc > Number(activeDest.max_capacity) : false;
  const projectedPct =
    activeDest && activeDest.max_capacity > 0
      ? Math.min(100, Math.round((projectedOcc / activeDest.max_capacity) * 100))
      : 0;

  function openEditBuilding(b: BuildingItem) {
    setEditingBuildingId(b.id);
    setName(b.name);
    setCode(b.code);
    setMaxCapacity(Number(b.max_capacity || 100));
    setSpeciesListText((b.compatible_species_codes || []).join(','));
    setIsIsolation(Boolean(b.is_isolation));
    setRestrictionNote(b.health_restriction_note || '');
    setOpen(true);
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!farmId) return;
    const isEdit = Boolean(editingBuildingId);
    const res = await fetch(isEdit ? `/api/buildings/${editingBuildingId}` : '/api/buildings', {
      method: isEdit ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        farmId,
        code: code || `BAT-${Date.now().toString().slice(-3)}`,
        name,
        compatibleSpeciesCodes: speciesListText.split(',').map((s) => s.trim()).filter(Boolean),
        maxCapacity: Number(maxCapacity),
        isIsolation,
        healthRestrictionNote: restrictionNote,
      }),
    });
    if (res.ok) {
      setOpen(false);
      setEditingBuildingId(null);
      setName('');
      setCode('');
      setRestrictionNote('');
      toast.success(
        isEdit
          ? locale === 'fr' ? 'Bâtiment mis à jour.' : 'Building updated.'
          : locale === 'fr' ? 'Bâtiment ajouté.' : 'Building created.',
      );
      await queryClient.invalidateQueries({ queryKey: ['buildings'] });
    }
  }

  async function openDoorSheet(buildingId: string) {
    const res = await fetch(`/api/buildings/${buildingId}/sheet`);
    if (res.ok) {
      setSheetView(await res.json());
    } else {
      toast.error(locale === 'fr' ? 'Impossible de charger la fiche.' : 'Failed to load sheet.');
    }
  }

  function startQuickTransfer(lot: BuildingLot, fromBuilding: BuildingItem, preselectedDestId?: string) {
    const dests = allBuildings.filter(
      (d) =>
        d.id !== fromBuilding.id &&
        !d.is_isolation &&
        (d.compatible_species_codes.length === 0 || d.compatible_species_codes.includes(lot.species_code)),
    );
    setTransferCtx({ lot, fromBuilding });
    const validPre = preselectedDestId && dests.some((d) => d.id === preselectedDestId) ? preselectedDestId : dests[0]?.id || '';
    setDestBuildingId(validPre);
    setTransferQty(Math.min(10, Math.max(1, lot.living_count)));
    setConfirmNow(hasPermission('animals.move.confirm'));
    setTransferErr('');
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferCtx || !activeDest) return;
    setTransferErr('');
    setTransferMsg('');

    const createRes = await fetch('/api/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceLotId: transferCtx.lot.id,
        destinationBuildingId: activeDest.id,
        plannedQty: clampedTransferQty,
        notes: `Transfert depuis ${transferCtx.fromBuilding.code} vers ${activeDest.code}`,
      }),
    });
    const mvData = await createRes.json();
    if (!createRes.ok) {
      setTransferErr(mvData.message || 'Erreur lors de la création du mouvement');
      return;
    }

    if (confirmNow && hasPermission('animals.move.confirm') && mvData.id) {
      const confRes = await fetch(`/api/movements/${mvData.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departedQty: clampedTransferQty,
          arrivedQty: clampedTransferQty,
        }),
      });
      const confData = await confRes.json();
      if (!confRes.ok) {
        setTransferErr(confData.message || 'Mouvement créé mais non confirmé');
        await queryClient.invalidateQueries({ queryKey: ['buildings'] });
        return;
      }
      setTransferMsg(
        `${clampedTransferQty} animaux déplacés (${transferCtx.fromBuilding.code} → ${activeDest.code}).`,
      );
    } else {
      setTransferMsg(
        `Déplacement de ${clampedTransferQty} animaux planifié (${transferCtx.fromBuilding.code} → ${activeDest.code}).`,
      );
    }

    setTransferCtx(null);
    await queryClient.invalidateQueries({ queryKey: ['buildings'] });
    await queryClient.invalidateQueries({ queryKey: ['lots-overview'] });
  }

  return (
    <AppShell requiredPermission="animals.read">
      <PageHeader
        title={dict.farmMap.title}
        subtitle={dict.farmMap.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 gap-1">
              <button
                type="button"
                onClick={() => setMapView('blueprint')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  mapView === 'blueprint' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" /> {dict.guide.mapViewBlueprint}
              </button>
              <button
                type="button"
                onClick={() => setMapView('cards')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  mapView === 'cards' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> {dict.guide.mapViewCards}
              </button>
            </div>
            {hasPermission('settings.manage') && (
              <Button
                onClick={() => {
                  setEditingBuildingId(null);
                  setName('');
                  setCode('');
                  setMaxCapacity(120);
                  setSpeciesListText(speciesList[0] ? String(speciesList[0].code) : '');
                  setIsIsolation(false);
                  setRestrictionNote('');
                  setOpen(true);
                }}
              >
                <Plus className="w-4 h-4" /> {dict.farmMap.addBuilding}
              </Button>
            )}
          </div>
        }
      />

      {transferMsg && (
        <div className="mb-4 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-text)] px-4 py-2.5 text-sm font-medium">
          {transferMsg}
        </div>
      )}

      {/* Interactive Species Filter + Global Farm Capacity Summary */}
      <div className="space-y-3 mb-5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSpeciesFilter('')}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border cursor-pointer ${
              speciesFilter === ''
                ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {dict.common.all} ({allBuildings.length})
          </button>
          {speciesList.map((sp) => (
            <button
              key={String(sp.id)}
              type="button"
              onClick={() => setSpeciesFilter(String(sp.code))}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                speciesFilter === String(sp.code)
                  ? 'bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <SpeciesIcon species={String(sp.code)} className="w-3.5 h-3.5" />
              <span>{locale === 'fr' ? String(sp.name_fr) : String(sp.name_en)}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSpeciesFilter('__isolation__')}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
              speciesFilter === '__isolation__'
                ? 'bg-[var(--status-danger)] text-white border-[var(--status-danger)]'
                : 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border-[var(--status-danger)]/40'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" /> {dict.farmMap.isolationZone}
          </button>
        </div>

        <Card className="p-3.5 flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <span className="font-semibold text-[var(--text-primary)]">
                {dict.farmMap.occupancy} : <strong className="tabular-nums">{totalOccupancy} / {totalCapacity}</strong> ({globalPct}%)
              </span>
              <span className="text-[var(--text-muted)] ml-3">
                • {freeSpots} {dict.farmMap.freeSpots}
              </span>
            </div>
            <div className="w-full sm:w-56 h-2.5 rounded-full bg-[var(--bg-sand)] overflow-hidden">
              <div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: `${globalPct}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]/70">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--brand-primary)]" /> {dict.guide.legendOk}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-warning)]" /> {dict.guide.legendWarn}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-danger)]" /> {dict.guide.legendDanger}
            </span>
          </div>
        </Card>
      </div>

      {isLoading ? (
        <SkeletonCards count={6} cols="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      ) : mapView === 'blueprint' ? (
        <div className="space-y-3">
          {hasPermission('animals.move.request') && (
            <p className="text-xs text-[var(--text-muted)]">{dict.ux.dragMapHint}</p>
          )}
          <FarmMapBlueprint
            buildings={filteredBuildings.map((b) => ({
              ...b,
              utilizationPct: b.utilizationPct ?? 0,
              lots: b.lots.map((l) => ({
                ...l,
                species_name_fr: l.species_name_fr || '',
                species_name_en: l.species_name_en || '',
              })),
            }))}
            canMove={hasPermission('animals.move.request')}
            draggedLot={
              draggedLot
                ? {
                    lot: {
                      ...draggedLot.lot,
                      species_name_fr: draggedLot.lot.species_name_fr || '',
                      species_name_en: draggedLot.lot.species_name_en || '',
                    },
                    fromBuilding: {
                      ...draggedLot.fromBuilding,
                      utilizationPct: draggedLot.fromBuilding.utilizationPct ?? 0,
                      lots: [],
                    },
                  }
                : null
            }
            touchMoveLot={
              touchMoveLot
                ? {
                    lot: {
                      ...touchMoveLot.lot,
                      species_name_fr: touchMoveLot.lot.species_name_fr || '',
                      species_name_en: touchMoveLot.lot.species_name_en || '',
                    },
                    fromBuilding: {
                      ...touchMoveLot.fromBuilding,
                      utilizationPct: touchMoveLot.fromBuilding.utilizationPct ?? 0,
                      lots: [],
                    },
                  }
                : null
            }
            dropTargetId={dropTargetId}
            onDragStartLot={(lot: BlueprintLot, b: BlueprintBuilding) => {
              const orig = allBuildings.find((x) => x.id === b.id);
              if (orig) setDraggedLot({ lot, fromBuilding: orig });
            }}
            onDragEndLot={() => {
              setDraggedLot(null);
              setDropTargetId(null);
            }}
            onDragOverBuilding={(id) => setDropTargetId(id)}
            onDragLeaveBuilding={(id) => {
              if (dropTargetId === id) setDropTargetId(null);
            }}
            onDropOnBuilding={(targetB) => {
              setDropTargetId(null);
              if (!draggedLot || draggedLot.fromBuilding.id === targetB.id || targetB.is_isolation) return;
              const compat =
                targetB.compatible_species_codes.length === 0 ||
                targetB.compatible_species_codes.includes(draggedLot.lot.species_code);
              if (!compat) {
                toast.error(
                  locale === 'fr'
                    ? `Bâtiment ${targetB.code} incompatible avec cette espèce.`
                    : `Building ${targetB.code} is not compatible with this species.`,
                );
                setDraggedLot(null);
                return;
              }
              startQuickTransfer(draggedLot.lot, draggedLot.fromBuilding, targetB.id);
              setDraggedLot(null);
            }}
            onStartTouchMove={(lot: BlueprintLot, b: BlueprintBuilding) => {
              const orig = allBuildings.find((x) => x.id === b.id);
              if (orig) setTouchMoveLot({ lot, fromBuilding: orig });
            }}
            onCompleteTouchMove={(targetB) => {
              if (!touchMoveLot) return;
              startQuickTransfer(touchMoveLot.lot, touchMoveLot.fromBuilding, targetB.id);
              setTouchMoveLot(null);
            }}
            onCancelTouchMove={() => setTouchMoveLot(null)}
            onOpenDoorSheet={(id) => void openDoorSheet(id)}
            onEditBuilding={
              hasPermission('settings.manage')
                ? (id) => {
                    const orig = allBuildings.find((x) => x.id === id);
                    if (orig) openEditBuilding(orig);
                  }
                : undefined
            }
            onStartQuickTransfer={(lot, b, destId) => {
              const orig = allBuildings.find((x) => x.id === b.id);
              if (orig) startQuickTransfer(lot, orig, destId);
            }}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {hasPermission('animals.move.request') && (
            <p className="text-xs text-[var(--text-muted)]">{dict.ux.dragMapHint}</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredBuildings.map((b) => {
            const pct = Math.min(100, b.utilizationPct ?? 0);
            const isDropTarget = dropTargetId === b.id && draggedLot && draggedLot.fromBuilding.id !== b.id && !b.is_isolation;
            return (
              <Card
                key={b.id}
                onDragOver={(e) => {
                  if (!draggedLot || draggedLot.fromBuilding.id === b.id || b.is_isolation) return;
                  e.preventDefault();
                  setDropTargetId(b.id);
                }}
                onDragLeave={() => {
                  if (dropTargetId === b.id) setDropTargetId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropTargetId(null);
                  if (!draggedLot || draggedLot.fromBuilding.id === b.id || b.is_isolation) return;
                  const compat =
                    b.compatible_species_codes.length === 0 ||
                    b.compatible_species_codes.includes(draggedLot.lot.species_code);
                  if (!compat) {
                    toast.error(
                      locale === 'fr'
                        ? `Bâtiment ${b.code} incompatible avec cette espèce.`
                        : `Building ${b.code} is not compatible with this species.`,
                    );
                    setDraggedLot(null);
                    return;
                  }
                  startQuickTransfer(draggedLot.lot, draggedLot.fromBuilding, b.id);
                  setDraggedLot(null);
                }}
                className={`p-5 space-y-4 transition-all ${b.is_isolation ? 'border-[var(--status-danger)] bg-[var(--status-danger-bg)]/25' : ''} ${
                  isDropTarget ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--status-success-bg)]/40 scale-[1.01]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-sand)] whitespace-nowrap shrink-0">
                        {b.code}
                      </span>
                      {b.is_isolation && (
                        <Badge tone="danger" className="whitespace-nowrap">
                          <ShieldAlert className="w-3 h-3 shrink-0" /> {dict.farmMap.isolationZone}
                        </Badge>
                      )}
                    </div>
                    <h2 className="text-base font-bold mt-1.5">{b.name}</h2>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {hasPermission('settings.manage') && (
                      <button
                        type="button"
                        onClick={() => openEditBuilding(b)}
                        title={dict.common.edit}
                        aria-label={`${dict.common.edit} ${b.code}`}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openDoorSheet(b.id)}
                      title={dict.ux.printBuildingSheet}
                      aria-label={`${dict.ux.printBuildingSheet} ${b.code}`}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex flex-wrap justify-end gap-1 max-w-[84px]">
                      {b.compatible_species_codes.map((sc) => (
                        <SpeciesIcon key={sc} species={sc} withBadge className="w-5 h-5" />
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>{dict.farmMap.occupancy}</span>
                    <span className="font-bold tabular-nums">
                      {b.occupancy} / {b.max_capacity}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--bg-sand)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.overCapacity ? 'bg-[var(--status-danger)]' : 'bg-[var(--brand-primary)]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {b.health_restriction_note && (
                  <p className="text-xs text-[var(--status-danger-text)] bg-[var(--status-danger-bg)] rounded-lg p-2">
                    {b.health_restriction_note}
                  </p>
                )}

                <div className="space-y-1.5">
                  {b.lots.map((l) => (
                    <div
                      key={l.id}
                      draggable={hasPermission('animals.move.request') && l.living_count > 0 && !b.is_isolation}
                      onDragStart={() => setDraggedLot({ lot: l, fromBuilding: b })}
                      onDragEnd={() => {
                        setDraggedLot(null);
                        setDropTargetId(null);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <Link
                        href={`/animals/lots/${l.id}`}
                        className="flex-1 min-w-0 flex items-center justify-between gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                          {hasPermission('animals.move.request') && !b.is_isolation && (
                            <GripVertical className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 cursor-grab" />
                          )}
                          <span className="truncate">{l.code} — {l.name}</span>
                        </span>
                        <span className="font-bold tabular-nums ml-2 shrink-0">{l.living_count}</span>
                      </Link>
                      {hasPermission('animals.move.request') && l.living_count > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`${dict.farmMap.quickTransfer} ${l.code}`}
                          title={dict.farmMap.quickTransfer}
                          onClick={() => startQuickTransfer(l, b)}
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                  {b.lots.length === 0 && <p className="text-xs text-[var(--text-muted)]">{dict.common.none}</p>}
                </div>

                {(b.incomingMovementsCount > 0 || b.outgoingMovementsCount > 0) && (
                  <div className="flex items-center gap-2 text-xs text-[var(--status-warning-text)]">
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>
                      +{b.incomingMovementsCount} / -{b.outgoingMovementsCount} {dict.livestock.plannedMovements.toLowerCase()}
                    </span>
                  </div>
                )}
              </Card>
            );
          })}
          </div>
        </div>
      )}

      {/* Add / Edit Building Modal */}
      <Modal
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setEditingBuildingId(null);
        }}
        title={editingBuildingId ? (locale === 'fr' ? 'Modifier le bâtiment' : 'Edit building') : dict.farmMap.addBuilding}
      >
        <form onSubmit={onCreate} className="space-y-4">
          <Field label={dict.onboarding.buildingName} required>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code">
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="BAT-01" />
            </Field>
            <Field label={dict.farmMap.capacity} required>
              <Input type="number" min={1} value={maxCapacity} onChange={(e) => setMaxCapacity(Number(e.target.value))} />
            </Field>
          </div>
          <Field label={dict.farmMap.compatibleSpecies} hint={dict.settings.allSpeciesAccess}>
            <div className="flex flex-wrap gap-2 pt-1">
              {(speciesList.length > 0
                ? speciesList.map((s) => ({
                    code: String(s.code),
                    label: locale === 'fr' ? String(s.name_fr) : String(s.name_en),
                  }))
                : [
                    { code: 'pig', label: locale === 'fr' ? 'Porcs' : 'Pigs' },
                    { code: 'poultry', label: locale === 'fr' ? 'Volailles' : 'Poultry' },
                    { code: 'cattle', label: locale === 'fr' ? 'Bovins' : 'Cattle' },
                    { code: 'sheep', label: locale === 'fr' ? 'Moutons' : 'Sheep' },
                    { code: 'goat', label: locale === 'fr' ? 'Chèvres' : 'Goats' },
                    { code: 'fish', label: locale === 'fr' ? 'Poissons' : 'Fish' },
                  ]
              ).map((sp) => {
                const selectedCodes = speciesListText.split(',').map((s) => s.trim()).filter(Boolean);
                const checked = selectedCodes.includes(sp.code);
                return (
                  <label
                    key={sp.code}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                      checked
                        ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)] text-[var(--brand-forest)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...selectedCodes, sp.code]
                          : selectedCodes.filter((c) => c !== sp.code);
                        setSpeciesListText(next.join(','));
                      }}
                    />
                    <SpeciesIcon species={sp.code} className="w-3.5 h-3.5" />
                    <span>{sp.label}</span>
                  </label>
                );
              })}
            </div>
          </Field>
          <Field label={dict.farmMap.restrictions}>
            <Input value={restrictionNote} onChange={(e) => setRestrictionNote(e.target.value)} placeholder={dict.common.optional} />
          </Field>
          <div className="flex items-center gap-2">
            <input id="isoChk" type="checkbox" checked={isIsolation} onChange={(e) => setIsIsolation(e.target.checked)} />
            <label htmlFor="isoChk" className="text-sm font-medium">{dict.farmMap.isolationZone}</label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{dict.common.cancel}</Button>
            <Button type="submit">{editingBuildingId ? dict.common.save : dict.common.create}</Button>
          </div>
        </form>
      </Modal>

      {/* Interactive Transfer Lot Between Compatible Buildings Modal */}
      <Modal open={!!transferCtx} onOpenChange={(o) => !o && setTransferCtx(null)} title={dict.farmMap.quickTransfer}>
        {transferCtx && (
          <form onSubmit={submitTransfer} className="space-y-4">
            {transferErr && (
              <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{transferErr}</div>
            )}

            <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs">
              <SpeciesIcon species={transferCtx.lot.species_code} withBadge className="w-5 h-5 shrink-0" />
              <div>
                <p className="font-bold text-sm">
                  {transferCtx.lot.code} — {transferCtx.lot.name}
                </p>
                <p className="text-[var(--text-muted)]">
                  {transferCtx.fromBuilding.code} ({transferCtx.fromBuilding.name}) • {transferCtx.lot.living_count}{' '}
                  {dict.livestock.livingCount.toLowerCase()}
                </p>
              </div>
            </div>

            {compatibleDestinations.length === 0 ? (
              <p className="text-sm text-[var(--status-danger-text)]">
                {locale === 'fr'
                  ? 'Aucun autre bâtiment compatible disponible pour cette espèce.'
                  : 'No other compatible building available for this species.'}
              </p>
            ) : (
              <>
                <Field label={dict.livestock.building} required>
                  <Select
                    value={activeDest?.id || ''}
                    onChange={(e) => setDestBuildingId(e.target.value)}
                  >
                    {compatibleDestinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name} ({d.occupancy}/{d.max_capacity})
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label={dict.livestock.livingCount} required>
                  <div className="space-y-2">
                    {maxTransfer > 1 && (
                      <input
                        type="range"
                        aria-label={dict.livestock.livingCount}
                        min={1}
                        max={maxTransfer}
                        value={clampedTransferQty}
                        onChange={(e) => setTransferQty(Number(e.target.value))}
                        className="w-full accent-[var(--brand-primary)] cursor-pointer"
                      />
                    )}
                    <Input
                      type="number"
                      min={1}
                      max={maxTransfer}
                      value={clampedTransferQty}
                      onChange={(e) => setTransferQty(Number(e.target.value))}
                      required
                    />
                  </div>
                </Field>

                {activeDest && (
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 space-y-2.5 text-xs">
                    <p className="font-bold text-[var(--brand-forest)]">{dict.guide.beforeAfterTitle}</p>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                        <p className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">{dict.guide.beforeLabel}</p>
                        <p className="font-bold truncate">{transferCtx.fromBuilding.code}</p>
                        <p className="tabular-nums text-[var(--text-muted)]">
                          {transferCtx.fromBuilding.occupancy} →{' '}
                          <strong className="text-[var(--text-primary)]">
                            {Math.max(0, transferCtx.fromBuilding.occupancy - clampedTransferQty)}
                          </strong>
                        </p>
                      </div>
                      <div className="flex flex-col items-center text-[var(--brand-primary)] font-bold">
                        <span className="text-[11px] tabular-nums">{clampedTransferQty}</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                        <p className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">{dict.guide.afterLabel}</p>
                        <p className="font-bold truncate">{activeDest.code}</p>
                        <p className={`tabular-nums ${projectedOver ? 'text-[var(--status-danger-text)] font-bold' : 'text-[var(--brand-forest)] font-bold'}`}>
                          {activeDest.occupancy} → {projectedOcc} / {activeDest.max_capacity}
                        </p>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-sand)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${projectedOver ? 'bg-[var(--status-danger)]' : 'bg-[var(--brand-primary)]'}`}
                        style={{ width: `${projectedPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {hasPermission('animals.move.confirm') && (
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmNow}
                      onChange={(e) => setConfirmNow(e.target.checked)}
                    />
                    <span>{dict.farmMap.confirmImmediately}</span>
                  </label>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setTransferCtx(null)}>{dict.common.cancel}</Button>
                  <Button type="submit">{dict.common.confirm}</Button>
                </div>
              </>
            )}
          </form>
        )}
      </Modal>

      {/* Printable Building Door Sheet Modal */}
      <Modal
        open={!!sheetView}
        onOpenChange={(o) => !o && setSheetView(null)}
        title={dict.ux.printBuildingSheet}
      >
        {sheetView && (
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-[var(--brand-forest)] bg-white text-[#174B3A] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#52635B]">
                    {sheetView.organizationName} • {sheetView.building.farm_name}
                  </p>
                  <h3 className="text-xl font-bold mt-0.5">
                    {sheetView.building.code} — {sheetView.building.name}
                  </h3>
                  <p className="text-xs text-[#52635B] mt-1">
                    {dict.farmMap.capacity}: <strong>{sheetView.building.max_capacity}</strong>
                    {sheetView.building.compatible_species_codes.length > 0 &&
                      ` • ${sheetView.building.compatible_species_codes.join(', ').toUpperCase()}`}
                  </p>
                </div>
                <div
                  dangerouslySetInnerHTML={{ __html: sheetView.svg }}
                  className="shrink-0 rounded-lg border border-[#DFD8C8] p-1 bg-white w-[108px] h-[108px] [&>svg]:w-full [&>svg]:h-full"
                />
              </div>
              <div className="border-t border-[#DFD8C8] pt-2.5 space-y-1.5">
                <p className="text-xs font-bold uppercase text-[#52635B]">{dict.livestock.lots}</p>
                {sheetView.lots.length === 0 ? (
                  <p className="text-xs text-[#52635B]">{dict.common.none}</p>
                ) : (
                  <div className="space-y-1">
                    {sheetView.lots.map((l) => (
                      <div key={l.code} className="flex items-center justify-between text-xs border-b border-[#F1EFE6] pb-1">
                        <span>
                          <strong>{l.code}</strong> — {l.name} ({locale === 'fr' ? l.species_name_fr : l.species_name_en})
                        </span>
                        <strong className="tabular-nums">{l.living_count}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[10px] font-mono text-[#52635B]">{sheetView.qrCode}</p>
            </div>
            <div className="no-print flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSheetView(null)}>{dict.common.close}</Button>
              <Button onClick={() => window.print()}>
                <Printer className="w-4 h-4" /> Imprimer / Print
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
