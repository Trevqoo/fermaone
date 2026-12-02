'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRightLeft,
  Edit3,
  GripVertical,
  Lock,
  Printer,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { Badge, Button } from '@/components/ui/primitives';
import { useFerma } from '@/components/providers/FermaProvider';

export interface BlueprintLot {
  id: string;
  code: string;
  name: string;
  living_count: number;
  species_code: string;
  species_name_fr: string;
  species_name_en: string;
  health_status?: string;
}

export interface BlueprintBuilding {
  id: string;
  code: string;
  name: string;
  max_capacity: number;
  occupancy: number;
  utilizationPct: number;
  overCapacity: boolean;
  is_isolation: boolean;
  compatible_species_codes: string[];
  health_restriction_note: string;
  lots: BlueprintLot[];
}

function BuildingRoofIllustration({
  speciesCode,
  isIsolation,
  statusTone,
  animalCount,
}: {
  speciesCode: string;
  isIsolation: boolean;
  statusTone: 'ok' | 'warn' | 'danger';
  animalCount: number;
}) {
  const roofColor = isIsolation
    ? '#B84B42'
    : statusTone === 'danger'
      ? '#C45D54'
      : statusTone === 'warn'
        ? '#C78F28'
        : speciesCode === 'fish'
          ? '#1D6B7D'
          : '#1D5E46';

  const skyFill = isIsolation
    ? 'var(--scene-quarantine-top)'
    : speciesCode === 'cattle' || speciesCode === 'sheep' || speciesCode === 'goat'
      ? 'var(--scene-pasture-top)'
      : 'var(--scene-sky-top)';
  const groundFill = isIsolation
    ? 'var(--scene-quarantine-bottom)'
    : speciesCode === 'cattle' || speciesCode === 'sheep' || speciesCode === 'goat'
      ? 'var(--scene-grass)'
      : 'var(--scene-barn-litter)';
  const dots = Math.min(9, Math.max(0, animalCount > 0 ? Math.ceil(Math.log2(animalCount + 1)) : 0));

  if (speciesCode === 'fish' && !isIsolation) {
    return (
      <svg
        viewBox="0 0 260 72"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-[72px] rounded-xl border border-[var(--border-subtle)] block"
        aria-hidden="true"
      >
        <rect width="260" height="72" fill="var(--scene-aqua-top)" />
        <ellipse cx="130" cy="40" rx="108" ry="24" fill="var(--scene-water)" opacity="0.8" />
        <path d="M36 34 Q64 28 92 34 T148 34 T204 34" stroke="var(--scene-water-stroke)" strokeWidth="1.5" fill="none" opacity="0.45" />
        <path d="M52 47 Q80 41 108 47 T164 47 T220 47" stroke="var(--scene-water-stroke)" strokeWidth="1.2" fill="none" opacity="0.35" />
        {Array.from({ length: dots }).map((_, idx) => {
          const cx = 56 + idx * 19;
          const cy = 33 + (idx % 2) * 11;
          return (
            <g key={idx} transform={`translate(${cx}, ${cy})`}>
              <ellipse rx="6" ry="3" fill="var(--scene-water-stroke)" opacity="0.85" />
              <polygon points="-6,0 -11,-3.5 -11,3.5" fill="var(--scene-water-stroke)" opacity="0.85" />
            </g>
          );
        })}
        {dots === 0 && (
          <text x="130" y="42" textAnchor="middle" fontSize="11" fill="var(--text-muted)" fontWeight="600">
            Bassin libre
          </text>
        )}
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 260 72"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-[72px] rounded-xl border border-[var(--border-subtle)] block"
      aria-hidden="true"
    >
      <rect width="260" height="72" fill={skyFill} />
      {/* Soft rolling horizon / pasture strip */}
      <rect x="0" y="48" width="260" height="24" fill={groundFill} opacity="0.55" />
      {/* Subtle sun / trees for warmth */}
      {!isIsolation && <circle cx="228" cy="18" r="8" fill="#D9A441" opacity="0.28" />}
      {/* Architectural barn roof & walls */}
      <polygon points="34,32 130,7 226,32" fill={roofColor} opacity="0.94" />
      <rect x="46" y="32" width="168" height="32" rx="4" fill="var(--scene-barn-wall)" stroke={roofColor} strokeWidth="1.6" />
      {/* Door / ventilation bays */}
      <rect x="114" y="40" width="32" height="24" rx="4" fill={roofColor} opacity="0.16" />
      <rect x="60" y="39" width="30" height="12" rx="2.5" fill={roofColor} opacity="0.12" />
      <rect x="170" y="39" width="30" height="12" rx="2.5" fill={roofColor} opacity="0.12" />
      {isIsolation && (
        <g transform="translate(125, 14)">
          <rect x="3" y="0" width="4" height="10" rx="1" fill="#FFFFFF" />
          <rect x="0" y="3" width="10" height="4" rx="1" fill="#FFFFFF" />
        </g>
      )}
      {/* Live miniature animal silhouettes inside enclosure */}
      {Array.from({ length: dots }).map((_, idx) => {
        const x = 58 + idx * 18;
        const y = 57 + (idx % 2) * 3;
        return <circle key={idx} cx={x} cy={y} r="3.6" fill={roofColor} opacity="0.85" />;
      })}
    </svg>
  );
}

export function FarmMapBlueprint({
  buildings,
  canMove,
  draggedLot,
  touchMoveLot,
  dropTargetId,
  onDragStartLot,
  onDragEndLot,
  onDragOverBuilding,
  onDragLeaveBuilding,
  onDropOnBuilding,
  onStartTouchMove,
  onCompleteTouchMove,
  onCancelTouchMove,
  onOpenDoorSheet,
  onEditBuilding,
  onStartQuickTransfer,
}: {
  buildings: BlueprintBuilding[];
  canMove: boolean;
  draggedLot: { lot: BlueprintLot; fromBuilding: BlueprintBuilding } | null;
  touchMoveLot: { lot: BlueprintLot; fromBuilding: BlueprintBuilding } | null;
  dropTargetId: string | null;
  onDragStartLot: (lot: BlueprintLot, fromBuilding: BlueprintBuilding) => void;
  onDragEndLot: () => void;
  onDragOverBuilding: (buildingId: string) => void;
  onDragLeaveBuilding: (buildingId: string) => void;
  onDropOnBuilding: (targetBuilding: BlueprintBuilding) => void;
  onStartTouchMove: (lot: BlueprintLot, fromBuilding: BlueprintBuilding) => void;
  onCompleteTouchMove: (targetBuilding: BlueprintBuilding) => void;
  onCancelTouchMove: () => void;
  onOpenDoorSheet: (buildingId: string) => void;
  onEditBuilding?: (buildingId: string) => void;
  onStartQuickTransfer: (lot: BlueprintLot, fromBuilding: BlueprintBuilding, destId?: string) => void;
}) {
  const { dict, locale } = useFerma();
  const activeMove = draggedLot || touchMoveLot;

  const productionBuildings = buildings.filter((b) => !b.is_isolation);
  const isolationBuildings = buildings.filter((b) => b.is_isolation);

  const renderBuildingBlock = (b: BlueprintBuilding) => {
    const pct = Math.min(100, b.utilizationPct ?? 0);
    const statusTone: 'ok' | 'warn' | 'danger' =
      b.is_isolation || b.overCapacity ? 'danger' : pct >= 80 ? 'warn' : 'ok';
    const primarySpecies = b.compatible_species_codes[0] || b.lots[0]?.species_code || 'custom';

    const isSameSource = activeMove?.fromBuilding.id === b.id;
    const isCompatibleTarget =
      Boolean(activeMove) &&
      !isSameSource &&
      !b.is_isolation &&
      (b.compatible_species_codes.length === 0 ||
        b.compatible_species_codes.includes(activeMove!.lot.species_code));
    const isIncompatibleTarget = Boolean(activeMove) && !isSameSource && !isCompatibleTarget;
    const isDragHovered = dropTargetId === b.id && isCompatibleTarget;

    const statusDotClass =
      statusTone === 'danger'
        ? 'bg-[var(--status-danger)]'
        : statusTone === 'warn'
          ? 'bg-[var(--status-warning)]'
          : 'bg-[var(--brand-primary)]';

    return (
      <div
        key={b.id}
        onDragOver={(e) => {
          if (!draggedLot || !isCompatibleTarget) return;
          e.preventDefault();
          onDragOverBuilding(b.id);
        }}
        onDragLeave={() => onDragLeaveBuilding(b.id)}
        onDrop={(e) => {
          e.preventDefault();
          if (!draggedLot) return;
          onDropOnBuilding(b);
        }}
        className={`relative rounded-2xl border p-4 space-y-3 transition-all bg-[var(--bg-surface)] ${
          b.is_isolation
            ? 'border-dashed border-2 border-[var(--status-danger)] bg-[var(--status-danger-bg)]/20'
            : 'border-[var(--border-subtle)]'
        } ${
          isDragHovered
            ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--status-success-bg)]/45 scale-[1.01] shadow-[var(--shadow-2)]'
            : isCompatibleTarget
              ? 'ring-2 ring-dashed ring-[var(--brand-primary)]/70 bg-[var(--status-success-bg)]/20'
              : isIncompatibleTarget
                ? 'opacity-50 grayscale-[35%]'
                : 'hover:shadow-[var(--shadow-1)]'
        }`}
      >
        {/* Live compatibility pill while dragging or in touch-move mode */}
        {isCompatibleTarget && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--brand-primary)] text-white px-3 py-1.5 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {touchMoveLot ? dict.guide.moveHereBtn : dict.guide.dropHere}
            </span>
            {touchMoveLot && (
              <button
                type="button"
                onClick={() => onCompleteTouchMove(b)}
                className="rounded-lg bg-white text-[var(--brand-forest)] px-2.5 py-0.5 text-[11px] font-bold cursor-pointer hover:opacity-95"
              >
                {dict.common.confirm}
              </button>
            )}
          </div>
        )}
        {isIncompatibleTarget && (
          <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
            <Lock className="w-3 h-3" />
            <span>{b.is_isolation ? dict.farmMap.isolationZone : dict.guide.speciesIncompatible}</span>
          </div>
        )}

        {/* Header with traffic-light indicator + door sheet button */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${statusDotClass}`} />
              <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--bg-sand)]">
                {b.code}
              </span>
              {b.is_isolation && (
                <Badge tone="danger">
                  <ShieldAlert className="w-3 h-3" /> {dict.farmMap.isolationZone}
                </Badge>
              )}
            </div>
            <h3 className="font-bold text-sm mt-1 leading-snug">
              {b.name}
            </h3>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onEditBuilding && (
              <button
                type="button"
                onClick={() => onEditBuilding(b.id)}
                title={dict.common.edit}
                aria-label={`${dict.common.edit} ${b.code}`}
                className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenDoorSheet(b.id)}
              title={dict.ux.printBuildingSheet}
              aria-label={`${dict.ux.printBuildingSheet} ${b.code}`}
              className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            <SpeciesIcon species={primarySpecies} withBadge className="w-5 h-5" />
          </div>
        </div>

        {/* Architectural SVG Illustration */}
        <BuildingRoofIllustration
          speciesCode={primarySpecies}
          isIsolation={b.is_isolation}
          statusTone={statusTone}
          animalCount={b.occupancy}
        />

        {/* Occupancy Gauge */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-[var(--text-muted)]">{dict.farmMap.occupancy}</span>
            <span className="font-bold tabular-nums">
              {b.occupancy} / {b.max_capacity} ({pct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-sand)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                statusTone === 'danger'
                  ? 'bg-[var(--status-danger)]'
                  : statusTone === 'warn'
                    ? 'bg-[var(--status-warning)]'
                    : 'bg-[var(--brand-primary)]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Active Lots inside building */}
        <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
          {b.lots.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic py-0.5">
              {locale === 'fr' ? 'Bâtiment disponible (aucun lot actif)' : 'Available building (no active lot)'}
            </p>
          ) : (
            b.lots.map((l) => {
              const isSelectedForTouch = touchMoveLot?.lot.id === l.id;
              return (
                <div
                  key={l.id}
                  draggable={canMove && !b.is_isolation}
                  onDragStart={() => onDragStartLot(l, b)}
                  onDragEnd={onDragEndLot}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                    isSelectedForTouch
                      ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)]/50'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                  } ${canMove && !b.is_isolation ? 'cursor-grab active:cursor-grabbing' : ''}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {canMove && !b.is_isolation && (
                      <GripVertical className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <Link
                      href={`/animals/lots/${l.id}`}
                      className="font-semibold truncate hover:text-[var(--brand-primary)] hover:underline"
                    >
                      {l.code} — {l.name}
                    </Link>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-bold tabular-nums">{l.living_count}</span>
                    {canMove && !b.is_isolation && (
                      <button
                        type="button"
                        onClick={() =>
                          isSelectedForTouch ? onCancelTouchMove() : onStartTouchMove(l, b)
                        }
                        title={dict.farmMap.quickTransfer}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold hover:bg-[var(--brand-primary)] hover:text-white cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span className="hidden sm:inline">{dict.livestock.moveAnimals}</span>
                      </button>
                    )}
                    {canMove && !b.is_isolation && (
                      <button
                        type="button"
                        onClick={() => onStartQuickTransfer(l, b)}
                        className="sr-only"
                      >
                        {dict.farmMap.quickTransfer}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Touch-to-Move Guidance Banner */}
      {touchMoveLot && (
        <div className="sticky top-[62px] z-20 rounded-2xl border-2 border-[var(--brand-primary)] bg-[var(--bg-elevated)] p-3.5 shadow-[var(--shadow-2)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <SpeciesIcon species={touchMoveLot.lot.species_code} withBadge className="w-5 h-5" />
            <div>
              <p className="font-bold text-[var(--brand-forest)]">
                {dict.guide.touchMoveBanner} {touchMoveLot.lot.code} ({touchMoveLot.lot.living_count}) ?
              </p>
              <p className="text-xs text-[var(--text-muted)]">{dict.guide.touchMoveInstruction}</p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={onCancelTouchMove}>
            {dict.guide.touchMoveCancel}
          </Button>
        </div>
      )}

      {/* Compound Ground Canvas */}
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--scene-sky-top)]/60 p-4 sm:p-5 space-y-5">
        {productionBuildings.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1">
              {locale === 'fr' ? 'Zones d’élevage & bâtiments actifs' : 'Active Livestock Zones & Buildings'} (
              {productionBuildings.length})
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {productionBuildings.map(renderBuildingBlock)}
            </div>
          </div>
        )}

        {isolationBuildings.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-dashed border-[var(--status-danger)]/40">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--status-danger-text)] px-1 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              {dict.livestock.quarantineZone} ({isolationBuildings.length})
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {isolationBuildings.map(renderBuildingBlock)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
