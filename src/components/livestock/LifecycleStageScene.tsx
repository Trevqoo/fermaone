'use client';

import React, { useId } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';

interface LifecycleStageSceneProps {
  speciesCode: string;
  stageCode?: string;
  sortOrder?: number;
  isQuarantine?: boolean;
  isRestricted?: boolean;
  animalCount: number;
  lotsCount: number;
  buildingNames?: string[];
  capacityTotal?: number;
  emptyLabel?: string;
}

export function LifecycleStageScene({
  speciesCode,
  stageCode = '',
  sortOrder = 1,
  isQuarantine = false,
  isRestricted = false,
  animalCount,
  lotsCount,
  buildingNames = [],
  capacityTotal = 0,
  emptyLabel = 'Espace libre',
}: LifecycleStageSceneProps) {
  const uid = useId().replace(/:/g, '');
  const code = stageCode.toLowerCase();
  const isAquatic = speciesCode === 'fish';
  const isPoultry = speciesCode === 'poultry';
  const isPasture = ['cattle', 'sheep', 'goat'].includes(speciesCode) && sortOrder >= 2;

  const isNursery = sortOrder === 1 || ['suckling', 'brooding', 'calf', 'lamb', 'kid', 'fry'].includes(code);
  const isFinisher = sortOrder >= 4 || ['finishing', 'finisher', 'adult', 'growout'].includes(code);

  const animalScaleClass = isNursery ? 'scale-80' : isFinisher ? 'scale-105' : 'scale-95';

  const topVar = isQuarantine
    ? 'var(--scene-quarantine-top)'
    : isRestricted
      ? 'var(--scene-restricted-top)'
      : isAquatic
        ? 'var(--scene-aqua-top)'
        : isPasture
          ? 'var(--scene-pasture-top)'
          : 'var(--scene-sky-top)';

  const bottomVar = isQuarantine
    ? 'var(--scene-quarantine-bottom)'
    : isRestricted
      ? 'var(--scene-restricted-bottom)'
      : isAquatic
        ? 'var(--scene-aqua-bottom)'
        : isPasture
          ? 'var(--scene-pasture-bottom)'
          : 'var(--scene-sky-bottom)';

  const borderStyle = isQuarantine
    ? 'border-[var(--status-danger)]/45'
    : isRestricted
      ? 'border-[var(--brand-forest)]/45'
      : 'border-[var(--border-subtle)]';

  const occPct =
    capacityTotal > 0 ? Math.min(100, Math.round((animalCount / capacityTotal) * 100)) : null;

  return (
    <div
      style={{
        background: `linear-gradient(180deg, ${topVar} 0%, ${bottomVar} 100%)`,
      }}
      className={`relative rounded-xl border ${borderStyle} p-2.5 overflow-hidden transition-colors`}
    >
      {/* Rich multi-layer SVG Habitat Backdrop (dark-mode compatible via CSS vars) */}
      <svg
        viewBox="0 0 280 104"
        className="w-full h-[96px] select-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`roof-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={isQuarantine ? 'var(--status-danger)' : isRestricted ? 'var(--text-primary)' : 'var(--scene-barn-roof)'}
              stopOpacity="0.95"
            />
            <stop
              offset="100%"
              stopColor={isQuarantine ? 'var(--status-danger)' : isRestricted ? 'var(--text-primary)' : 'var(--scene-barn-roof)'}
              stopOpacity="0.72"
            />
          </linearGradient>
          <linearGradient id={`water-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--scene-water)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--scene-water-stroke)" stopOpacity="0.28" />
          </linearGradient>
          <linearGradient id={`hill-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--scene-grass)" stopOpacity="0.38" />
            <stop offset="100%" stopColor="var(--scene-grass)" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {isAquatic ? (
          <>
            {/* Pond / aquaculture basin with depth & aerator bubbles */}
            <ellipse cx="140" cy="88" rx="124" ry="12" fill="var(--scene-water-stroke)" fillOpacity="0.12" />
            <rect
              x="10"
              y="32"
              width="260"
              height="58"
              rx="18"
              fill={`url(#water-${uid})`}
              stroke="var(--scene-water-stroke)"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <path d="M26 52 Q 52 45 78 52 T 130 52 T 182 52 T 234 52" fill="none" stroke="var(--scene-water-stroke)" strokeOpacity="0.42" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M40 68 Q 66 62 92 68 T 144 68 T 196 68 T 248 68" fill="none" stroke="var(--scene-water-stroke)" strokeOpacity="0.28" strokeWidth="1.4" strokeLinecap="round" />
            {/* Aerator bubbles */}
            <circle cx="232" cy="44" r="3" fill="var(--bg-surface)" fillOpacity="0.55" />
            <circle cx="240" cy="39" r="2" fill="var(--bg-surface)" fillOpacity="0.45" />
            <circle cx="226" cy="37" r="1.8" fill="var(--bg-surface)" fillOpacity="0.4" />
            {/* Automatic feeder post on bank */}
            <rect x="20" y="14" width="16" height="22" rx="3" fill="var(--scene-barn-roof)" fillOpacity="0.82" />
            <polygon points="18,14 28,8 38,14" fill="var(--status-warning)" fillOpacity="0.85" />
          </>
        ) : isPasture ? (
          <>
            {/* Soft rolling hills + sun glow */}
            <circle cx="242" cy="20" r="11" fill="var(--status-warning)" fillOpacity="0.22" />
            <circle cx="242" cy="20" r="6" fill="var(--status-warning)" fillOpacity="0.48" />
            <path d="M0 68 Q 65 48 140 60 T 280 54 L 280 104 L 0 104 Z" fill={`url(#hill-${uid})`} />
            <path d="M0 80 Q 95 70 190 78 T 280 74 L 280 104 L 0 104 Z" fill="var(--scene-grass)" fillOpacity="0.24" />
            {/* Wooden pasture fence */}
            <line x1="12" y1="52" x2="268" y2="52" stroke="var(--scene-fence)" strokeWidth="2" strokeOpacity="0.78" />
            <line x1="12" y1="63" x2="268" y2="63" stroke="var(--scene-fence)" strokeWidth="2" strokeOpacity="0.78" />
            {[16, 66, 116, 166, 216, 264].map((x) => (
              <rect key={x} x={x - 2} y="43" width="4.5" height="31" rx="1.2" fill="var(--scene-fence)" />
            ))}
            {/* Field shelter + water trough */}
            <polygon points="16,38 56,14 96,38" fill={`url(#roof-${uid})`} />
            <rect x="24" y="38" width="64" height="29" rx="2" fill="var(--scene-barn-wall)" fillOpacity="0.85" stroke="var(--border-subtle)" strokeWidth="1" />
            <rect x="206" y="70" width="38" height="12" rx="3" fill="var(--scene-water)" stroke="var(--scene-water-stroke)" strokeOpacity="0.5" strokeWidth="1.2" />
          </>
        ) : (
          <>
            {/* Barn shadow & illustrated interior cross-section */}
            <ellipse cx="140" cy="95" rx="118" ry="6" fill="var(--text-primary)" fillOpacity="0.06" />
            <polygon points="12,35 140,7 268,35" fill={`url(#roof-${uid})`} />
            {/* Ridge ventilator */}
            <rect x="128" y="4" width="24" height="7" rx="2" fill="var(--status-warning)" fillOpacity="0.7" />
            <rect
              x="20"
              y="35"
              width="240"
              height="56"
              rx="6"
              fill="var(--scene-barn-wall)"
              fillOpacity="0.88"
              stroke={isQuarantine ? 'var(--status-danger)' : 'var(--border-subtle)'}
              strokeWidth="1.4"
            />
            {/* Windows for daylight / airflow */}
            <rect x="34" y="44" width="20" height="14" rx="2.5" fill="var(--scene-aqua-top)" stroke="var(--border-subtle)" strokeWidth="1" />
            <rect x="226" y="44" width="20" height="14" rx="2.5" fill="var(--scene-aqua-top)" stroke="var(--border-subtle)" strokeWidth="1" />
            {/* Litter / straw bedding floor */}
            <rect
              x="24"
              y="75"
              width="232"
              height="12"
              rx="4"
              fill="var(--scene-barn-litter)"
              fillOpacity="0.85"
            />
            {/* Subtle straw hatches */}
            {isPoultry && (
              <g stroke="var(--status-warning)" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round">
                <line x1="42" y1="81" x2="52" y2="79" />
                <line x1="94" y1="82" x2="106" y2="80" />
                <line x1="168" y1="80" x2="180" y2="82" />
                <line x1="215" y1="82" x2="225" y2="80" />
              </g>
            )}
            {/* Nursery heat lamp */}
            {isNursery && !isQuarantine && !isRestricted && (
              <>
                <line x1="80" y1="24" x2="80" y2="42" stroke="var(--status-warning)" strokeWidth="2" />
                <polygon points="69,42 91,42 84,36 76,36" fill="var(--status-warning)" />
                <polygon points="69,42 91,42 104,74 56,74" fill="var(--status-warning)" fillOpacity="0.12" />
              </>
            )}
            {/* Feed hopper & drinker */}
            <rect x="206" y="61" width="34" height="14" rx="3" fill="var(--brand-sage)" fillOpacity="0.55" stroke="var(--brand-primary)" strokeOpacity="0.45" strokeWidth="1" />
            <rect x="36" y="66" width="22" height="9" rx="2.5" fill="var(--scene-water)" stroke="var(--scene-water-stroke)" strokeOpacity="0.55" strokeWidth="1" />
          </>
        )}

        {/* Empty space label */}
        {animalCount === 0 && (
          <text
            x="140"
            y="62"
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="var(--text-muted)"
            fontFamily="sans-serif"
          >
            {buildingNames[0] || emptyLabel}
          </text>
        )}
      </svg>

      {/* Center overlay species presence pills */}
      {animalCount > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-7 flex items-end justify-center gap-1.5">
          {Array.from({ length: Math.min(3, Math.max(1, lotsCount)) }).map((_, idx) => (
            <div
              key={idx}
              style={{ backgroundColor: 'var(--scene-pill-bg)' }}
              className={`rounded-full shadow-xs p-1.5 border border-[var(--border-subtle)] ${animalScaleClass}`}
            >
              <SpeciesIcon species={speciesCode} className="w-5 h-5 text-[var(--brand-forest)]" />
            </div>
          ))}
        </div>
      )}

      {/* Stage footer & occupancy */}
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1 min-w-0">
          {isQuarantine && <ShieldAlert className="w-3.5 h-3.5 text-[var(--status-danger)] shrink-0" />}
          {isRestricted && <Lock className="w-3.5 h-3.5 text-[var(--brand-forest)] shrink-0" />}
          <span className="truncate text-[var(--text-muted)] font-medium">
            {buildingNames.length > 0 ? buildingNames.join(', ') : '—'}
          </span>
        </div>
        {occPct !== null && (
          <span
            className={`shrink-0 font-bold tabular-nums ${
              occPct >= 95
                ? 'text-[var(--status-danger-text)]'
                : occPct >= 80
                  ? 'text-[var(--status-warning-text)]'
                  : 'text-[var(--brand-forest)]'
            }`}
          >
            {occPct}%
          </span>
        )}
      </div>
    </div>
  );
}
