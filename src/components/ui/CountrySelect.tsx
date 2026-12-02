'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { getSortedCountries, type CountryOption } from '@/lib/geo/countries';

interface CountrySelectProps {
  value: string;
  onChange: (country: CountryOption) => void;
  locale: 'fr' | 'en';
}

export function CountrySelect({ value, onChange, locale }: CountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const countries = useMemo(() => getSortedCountries(locale), [locale]);
  const selected = useMemo(
    () => countries.find((c) => c.code === value) || countries.find((c) => c.code === 'CI') || countries[0],
    [countries, value],
  );

  const filtered = useMemo(() => {
    const q = query
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return countries;
    return countries.filter((c) => {
      const hay = `${c.nameFr} ${c.nameEn} ${c.code} ${c.currency}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    });
  }, [countries, query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    if (open) {
      if (containerRef.current && typeof window !== 'undefined') {
        const rect = containerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setOpenUpward(spaceBelow < 290 && spaceAbove > spaceBelow);
      }
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[44px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] flex items-center justify-between gap-2 hover:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Globe className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
          <span className="truncate font-medium">
            {selected ? (locale === 'fr' ? selected.nameFr : selected.nameEn) : '—'}
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">({selected?.code})</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute z-50 w-full min-w-[260px] rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--shadow-3)] overflow-hidden ${
            openUpward ? 'bottom-full mb-1.5' : 'mt-1.5'
          }`}
        >
          <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={locale === 'fr' ? 'Rechercher parmi les 195 pays...' : 'Search all 195 countries...'}
                className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>
          </div>

          <ul className="max-h-60 overflow-y-auto py-1 text-sm">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                {locale === 'fr' ? 'Aucun pays trouvé.' : 'No country found.'}
              </li>
            ) : (
              filtered.map((c) => {
                const isSelected = c.code === selected?.code;
                return (
                  <li key={c.code}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(c);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs sm:text-sm cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--status-success-bg)] text-[var(--brand-forest)] font-semibold'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <span className="truncate">{locale === 'fr' ? c.nameFr : c.nameEn}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">{c.currency}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[var(--brand-primary)]" />}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
