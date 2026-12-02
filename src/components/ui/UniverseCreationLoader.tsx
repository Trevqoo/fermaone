'use client';

import React, { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';

export interface LoaderStepItem {
  labelFr: string;
  labelEn: string;
}

interface UniverseCreationLoaderProps {
  open: boolean;
  locale: 'fr' | 'en';
  titleFr: string;
  titleEn: string;
  subtitleFr: string;
  subtitleEn: string;
  steps: LoaderStepItem[];
  speciesCodes?: string[];
  /** When true, smoothly transitions to 100% completion */
  finished?: boolean;
}

function LoaderOverlayBody({
  locale,
  titleFr,
  titleEn,
  subtitleFr,
  subtitleEn,
  steps,
  speciesCodes = [],
  finished = false,
}: Omit<UniverseCreationLoaderProps, 'open'>) {
  const [tickIndex, setTickIndex] = useState(0);
  const [tickProgress, setTickProgress] = useState(14);

  useEffect(() => {
    const stepInterval = setInterval(() => {
      setTickIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 600);

    const progressInterval = setInterval(() => {
      setTickProgress((prev) => (prev >= 92 ? prev : Math.min(92, prev + 3)));
    }, 100);

    return () => {
      clearInterval(stepInterval);
      clearInterval(progressInterval);
    };
  }, [steps.length]);

  const activeIndex = finished ? steps.length : tickIndex;
  const progress = finished ? 100 : tickProgress;

  const isFr = locale === 'fr';
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (circumference * progress) / 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-[#0E1F18]/80 backdrop-blur-lg animate-fade-in"
    >
      {/* Ambient Soothing Breathing Aurora Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="ferma-aurora-blob absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#28785A]/35 blur-3xl" />
        <div
          className="ferma-aurora-blob absolute -bottom-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#D9A441]/25 blur-3xl"
          style={{ animationDelay: '2.5s' }}
        />
        <div
          className="ferma-aurora-blob absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[32rem] h-[32rem] rounded-full bg-[#8FAF96]/20 blur-3xl"
          style={{ animationDelay: '5s' }}
        />
      </div>

      {/* Main Glassmorphic Creation Card */}
      <div className="relative z-10 w-full max-w-lg rounded-[28px] border border-white/20 bg-[var(--bg-surface)]/95 shadow-[0_30px_80px_-15px_rgba(0,0,0,0.55)] p-6 sm:p-8 space-y-6 overflow-hidden">
        {/* Top subtle shimmer bar */}
        <div className="absolute top-0 inset-x-0 h-1 bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#174B3A] via-[#399B75] to-[#D9A441] transition-all duration-300 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Living Animated FermaOne Orbital Emblem */}
        <div className="flex flex-col items-center text-center space-y-4 pt-1">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg
              viewBox="0 0 128 128"
              className="absolute inset-0 w-full h-full ferma-orbit-slow"
              aria-hidden="true"
            >
              <circle
                cx="64"
                cy="64"
                r="60"
                fill="none"
                stroke="var(--brand-sage)"
                strokeWidth="1.5"
                strokeDasharray="4 8"
                strokeOpacity="0.65"
              />
            </svg>

            <svg viewBox="0 0 120 120" className="absolute inset-1.5 w-[116px] h-[116px] -rotate-90" aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="4.5"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="url(#fermaLoaderGrad)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-300 ease-out"
              />
              <defs>
                <linearGradient id="fermaLoaderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#174B3A" />
                  <stop offset="55%" stopColor="#399B75" />
                  <stop offset="100%" stopColor="#D9A441" />
                </linearGradient>
              </defs>
            </svg>

            <div className="relative w-16 h-16 rounded-2xl bg-[#174B3A] shadow-lg flex items-center justify-center ferma-breathe">
              <svg viewBox="0 0 48 48" className="w-11 h-11" fill="none" aria-hidden="true">
                <path
                  d="M15 35V14.5C15 13.6716 15.6716 13 16.5 13H32.5C33.3284 13 34 13.6716 34 14.5V16.5C34 17.3284 33.3284 18 32.5 18H20.5V22.5H28.5C29.3284 22.5 30 23.1716 30 24V26C30 26.8284 29.3284 27.5 28.5 27.5H20.5V35C20.5 35.8284 19.8284 36.5 19 36.5H16.5C15.6716 36.5 15 35.8284 15 35Z"
                  fill="#F8F7F2"
                />
                <path d="M27.5 35C27.5 30.2 31.1 26.5 36 26.5C36 31.3 32.3 35 27.5 35Z" fill="#8FAF96" />
                <path d="M28.5 34.5C30.8 32 33 30 35.5 27" stroke="#174B3A" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-[11px] font-bold text-[var(--brand-forest)]">
              <Sparkles className="w-3 h-3 text-[var(--brand-primary)]" />
              <span>{progress}%</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight">
              {isFr ? titleFr : titleEn}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md">
              {isFr ? subtitleFr : subtitleEn}
            </p>
          </div>
        </div>

        {/* Selected Species Badges */}
        {speciesCodes.length > 0 && (
          <div className="flex items-center justify-center flex-wrap gap-2">
            {speciesCodes.map((sp) => (
              <span
                key={sp}
                className="inline-flex items-center justify-center p-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]"
              >
                <SpeciesIcon species={sp} withBadge className="w-5 h-5" />
              </span>
            ))}
          </div>
        )}

        {/* Animated Step-by-Step Soothing Timeline */}
        <div className="space-y-2.5">
          {steps.map((st, idx) => {
            const isDone = idx < activeIndex || finished;
            const isCurrent = idx === activeIndex && !finished;
            return (
              <div
                key={st.labelFr}
                className={`rounded-2xl px-4 py-3 border transition-all duration-300 flex items-center gap-3 ${
                  isDone
                    ? 'border-[var(--brand-primary)]/35 bg-[var(--status-success-bg)]/60 text-[var(--brand-forest)]'
                    : isCurrent
                      ? 'border-[var(--brand-primary)] bg-[var(--bg-surface)] shadow-xs text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 text-[var(--text-muted)] opacity-70'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${
                    isDone
                      ? 'bg-[var(--brand-primary)] text-white scale-100'
                      : isCurrent
                        ? 'bg-[var(--status-success-bg)] border-2 border-[var(--brand-primary)]'
                        : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : isCurrent ? (
                    <span className="w-2 h-2 rounded-full bg-[var(--brand-primary)] animate-ping" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--border-strong)]" />
                  )}
                </span>
                <span className={`text-xs sm:text-sm ${isDone || isCurrent ? 'font-semibold' : 'font-medium'}`}>
                  {isFr ? st.labelFr : st.labelEn}
                </span>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-center text-[var(--text-muted)]">
          {isFr
            ? 'Veuillez patienter un instant — votre espace sécurisé est préparé avec soin.'
            : 'Just a moment — your secure farm workspace is being thoughtfully prepared.'}
        </p>
      </div>
    </div>
  );
}

export function UniverseCreationLoader(props: UniverseCreationLoaderProps) {
  if (!props.open) return null;
  const { open: _ignored, ...bodyProps } = props;
  void _ignored;
  return <LoaderOverlayBody {...bodyProps} />;
}
