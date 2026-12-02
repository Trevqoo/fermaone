import React from 'react';

export type SpeciesIconKey = 'pig' | 'poultry' | 'cattle' | 'sheep' | 'goat' | 'fish' | 'custom' | string;

interface SpeciesIconProps {
  species: SpeciesIconKey;
  className?: string;
  withBadge?: boolean;
}

const BADGE_STYLE: Record<string, React.CSSProperties> = {
  pig: { backgroundColor: 'var(--sp-pig-bg)', color: 'var(--sp-pig-fg)' },
  poultry: { backgroundColor: 'var(--sp-poultry-bg)', color: 'var(--sp-poultry-fg)' },
  cattle: { backgroundColor: 'var(--sp-cattle-bg)', color: 'var(--sp-cattle-fg)' },
  sheep: { backgroundColor: 'var(--sp-sheep-bg)', color: 'var(--sp-sheep-fg)' },
  goat: { backgroundColor: 'var(--sp-goat-bg)', color: 'var(--sp-goat-fg)' },
  fish: { backgroundColor: 'var(--sp-fish-bg)', color: 'var(--sp-fish-fg)' },
  custom: { backgroundColor: 'var(--sp-custom-bg)', color: 'var(--sp-custom-fg)' },
};

export function SpeciesIcon({ species, className = 'w-6 h-6', withBadge = false }: SpeciesIconProps) {
  const key = species.toLowerCase();

  const renderSvg = () => {
    switch (key) {
      case 'pig':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path
              d="M7.2 10.2L4.6 6.4L10.6 8.3C12.2 7.7 14 7.4 16 7.4C18 7.4 19.8 7.7 21.4 8.3L27.4 6.4L24.8 10.2C26.8 12.1 28 14.5 28 17.2C28 22.7 22.6 26.6 16 26.6C9.4 26.6 4 22.7 4 17.2C4 14.5 5.2 12.1 7.2 10.2Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M6.4 8.5L9.4 9.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
            <path d="M25.6 8.5L22.6 9.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
            <ellipse cx="16" cy="19.8" rx="5.5" ry="4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.8" />
            <ellipse cx="14.1" cy="19.7" rx="1" ry="1.35" fill="currentColor" />
            <ellipse cx="17.9" cy="19.7" rx="1" ry="1.35" fill="currentColor" />
            <circle cx="11.3" cy="13.6" r="1.35" fill="currentColor" />
            <circle cx="20.7" cy="13.6" r="1.35" fill="currentColor" />
            <circle cx="10.9" cy="13.2" r="0.45" fill="var(--bg-surface)" />
            <circle cx="20.3" cy="13.2" r="0.45" fill="var(--bg-surface)" />
          </svg>
        );
      case 'poultry':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path
              d="M12.5 6.8C12.3 5.2 13.6 4.1 15 4.4C15.9 4.6 16.5 5.2 16.8 5.9C17.4 5.3 18.4 5.2 19.1 5.8C20 6.5 20.1 7.8 19.3 8.6L18.7 9.3C22 10.1 24.2 13 24.2 16.8C24.2 22.1 20 25.8 14.9 25.8C10.5 25.8 7 22.7 7 18.5C7 15.6 8.6 13 11 11.5C11 9.5 11.7 7.8 12.5 6.8Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M11 18.5C12.2 16.6 14.6 16 17.2 17C16.8 19.5 14.6 21.2 11.8 20.9" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M23.8 13.5L28 15L24 17" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="19.6" cy="13.5" r="1.3" fill="currentColor" />
            <path d="M12.8 25.8V28.8M17.6 25.8V28.8M11.2 28.8H14.2M16.2 28.8H19.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        );
      case 'cattle':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path d="M5.5 6.8C5.4 9.7 7.6 11.3 10.4 11.4M26.5 6.8C26.6 9.7 24.4 11.3 21.6 11.4" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
            <path d="M6.2 13.2L9.4 12.4M25.8 13.2L22.6 12.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path
              d="M9.4 11.4C9.4 9.7 11.5 8.4 16 8.4C20.5 8.4 22.6 9.7 22.6 11.4L24.2 19.4C24.2 23.2 20.9 26.2 16 26.2C11.1 26.2 7.8 23.2 7.8 19.4L9.4 11.4Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <ellipse cx="16" cy="21.6" rx="5.8" ry="3.4" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="12.4" cy="14.4" r="1.3" fill="currentColor" />
            <circle cx="19.6" cy="14.4" r="1.3" fill="currentColor" />
            <circle cx="13.8" cy="21.6" r="1" fill="currentColor" />
            <circle cx="18.2" cy="21.6" r="1" fill="currentColor" />
          </svg>
        );
      case 'sheep':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path
              d="M9.5 11.8C7.8 9.8 9.4 6.8 12.2 7.1C13.6 5.2 16.4 5.2 17.8 7.1C20.6 6.8 22.2 9.8 20.5 11.8C23 13.1 22.6 16.7 20 17.4V20.6C20 23.7 17.8 25.8 15 25.8C12.2 25.8 10 23.7 10 20.6V17.4C7.4 16.7 7 13.1 9.5 11.8Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M10.8 14.2C12 12.6 18 12.6 19.2 14.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
            <circle cx="13" cy="17" r="1.2" fill="currentColor" />
            <circle cx="17" cy="17" r="1.2" fill="currentColor" />
            <path d="M13.8 21L15 22.2L16.2 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      case 'goat':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path d="M11 9.4C9.5 6.4 7.4 5.4 5.4 5.9M21 9.4C22.5 6.4 24.6 5.4 26.6 5.9" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
            <path
              d="M10.2 10.4H21.8L20.1 22.4C19.8 24.5 18.1 26 16 26C13.9 26 12.2 24.5 11.9 22.4L10.2 10.4Z"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M14.6 25.8L16 29L17.4 25.8" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="13.4" cy="15.4" r="1.2" fill="currentColor" />
            <circle cx="18.6" cy="15.4" r="1.2" fill="currentColor" />
            <path d="M14.8 21.2H17.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        );
      case 'fish':
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <path
              d="M26.5 16C22.2 10.2 15.2 8.8 9.6 12.5L4.8 9.3V22.7L9.6 19.5C15.2 23.2 22.2 21.8 26.5 16Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d="M14.8 11.8C13.6 14.3 13.6 17.7 14.8 20.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
            <path d="M18 14.2C17.4 15.3 17.4 16.7 18 17.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
            <circle cx="20.4" cy="14.8" r="1.35" fill="currentColor" />
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="10.5" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.9" />
            <path d="M16 10.5V21.5M10.5 16H21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        );
    }
  };

  if (withBadge) {
    const style = BADGE_STYLE[key] ?? BADGE_STYLE.custom;
    return (
      <span
        style={style}
        className="inline-flex items-center justify-center rounded-xl p-2 shrink-0 ring-1 ring-inset ring-current/10"
      >
        {renderSvg()}
      </span>
    );
  }
  return renderSvg();
}
