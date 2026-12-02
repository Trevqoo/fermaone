'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { HelpCircle, X } from 'lucide-react';
import { clsx } from 'clsx';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants = {
    primary: 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)] shadow-xs',
    secondary: 'bg-[var(--bg-sand)] text-[var(--text-primary)] hover:opacity-90',
    outline: 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
    danger: 'bg-[var(--status-danger)] text-white hover:opacity-90',
    ghost: 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
  };
  const sizes = {
    sm: 'px-3 py-2 text-xs min-h-[38px]',
    md: 'px-4 py-2.5 text-sm min-h-[44px]',
    lg: 'px-5 py-3 text-base min-h-[48px]',
  };
  return (
    <button
      {...props}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={clsx(
        'rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-1)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'sand';
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    neutral: 'bg-[var(--bg-subtle)] text-[var(--text-primary)]',
    success: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
    warning: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
    danger: 'bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]',
    sand: 'bg-[var(--bg-sand)] text-[var(--text-primary)]',
  };
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  required,
  tooltip,
  children,
  className,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  tooltip?: { label: string; text: string };
  children: React.ReactNode;
  className?: string;
}) {
  if (tooltip) {
    return (
      <div className={clsx('block space-y-1.5', className)}>
        <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
          <span>
            {label}
            {required && <span className="text-[var(--status-danger)] ml-1">*</span>}
          </span>
          <InfoTooltip label={tooltip.label} text={tooltip.text} />
        </div>
        {children}
        {hint && <span className="block text-xs text-[var(--text-muted)]">{hint}</span>}
      </div>
    );
  }
  return (
    <label className={clsx('block space-y-1.5', className)}>
      <span className="block text-sm font-medium text-[var(--text-primary)]">
        {label}
        {required && <span className="text-[var(--status-danger)] ml-1">*</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'w-full min-h-[44px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]',
        className,
      )}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'w-full min-h-[44px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]',
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={clsx(
        'w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]',
        className,
      )}
    />
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="ferma-overlay-anim fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          onPointerDownOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[data-ferma-tooltip="true"]')) {
              e.preventDefault();
            }
          }}
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[data-ferma-tooltip="true"]')) {
              e.preventDefault();
            }
          }}
          className={clsx(
            'ferma-modal-anim fixed z-50 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-3)] flex flex-col focus:outline-none',
            // Mobile: bottom sheet sliding up for effortless 1-hand field ergonomics
            'inset-x-0 bottom-0 w-full max-h-[92vh] rounded-t-[22px] rounded-b-none px-4 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]',
            // Desktop (>= 640px): centered dialog
            'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100vw-32px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[18px] sm:p-5 sm:max-h-[90vh]',
            maxWidth,
          )}
        >
          {/* Mobile drag handle indicator */}
          <div className="sm:hidden mx-auto mb-2.5 h-1.5 w-11 rounded-full bg-[var(--border-strong)]/80 shrink-0" aria-hidden="true" />

          <div className="flex items-start justify-between gap-3 mb-3.5 shrink-0">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-semibold text-[var(--text-primary)] leading-snug">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-sm text-[var(--text-muted)] mt-0.5">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="touch-target inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </Dialog.Close>
          </div>
          <div className="overflow-y-auto flex-1 pr-0.5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx('ferma-skeleton rounded-xl', className)} />;
}

export function SkeletonCards({ count = 4, cols = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' }: { count?: number; cols?: string }) {
  return (
    <div className={clsx('grid gap-4', cols)} aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="p-4 space-y-3">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </Card>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <Card className="p-4 space-y-3" aria-busy="true">
      <Skeleton className="h-4 w-1/4" />
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="grid grid-cols-4 gap-3">
            <Skeleton className="h-4 col-span-2" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function InfoTooltip({
  label,
  text,
  className,
}: {
  label: string;
  text: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    placement: 'top' | 'bottom';
    arrowLeft: number;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const computePosition = useCallback(() => {
    const btn = btnRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;
    const width = Math.min(264, vw - margin * 2);
    const tipHeight = tipRef.current?.offsetHeight || 96;

    const btnCenterX = rect.left + rect.width / 2;
    const rawLeft = btnCenterX - width / 2;
    const left = Math.max(margin, Math.min(rawLeft, vw - width - margin));
    const arrowLeft = Math.max(14, Math.min(btnCenterX - left, width - 14));

    const spaceAbove = rect.top - margin;
    const spaceBelow = vh - rect.bottom - margin;
    const preferTop = spaceAbove >= tipHeight + gap || spaceAbove >= spaceBelow;
    const placement: 'top' | 'bottom' = preferTop ? 'top' : 'bottom';
    const top =
      placement === 'top'
        ? Math.max(margin, rect.top - tipHeight - gap)
        : Math.min(vh - tipHeight - margin, rect.bottom + gap);

    setPos({ top, left, width, placement, arrowLeft });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const raf = window.requestAnimationFrame(computePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || tipRef.current?.contains(target)) return;
      setOpen(false);
      setPinned(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    }
    function onReposition() {
      computePosition();
    }
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, computePosition]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    };
  }, []);

  const clearHoverTimer = () => {
    if (hoverCloseTimer.current) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };

  const scheduleHoverClose = () => {
    clearHoverTimer();
    hoverCloseTimer.current = setTimeout(() => {
      if (!pinned) setOpen(false);
    }, 160);
  };

  const tooltipPortal =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            data-ferma-tooltip="true"
            onMouseEnter={clearHoverTimer}
            onMouseLeave={scheduleHoverClose}
            style={{
              position: 'fixed',
              top: pos ? `${pos.top}px` : '-9999px',
              left: pos ? `${pos.left}px` : '-9999px',
              width: pos ? `${pos.width}px` : '260px',
              zIndex: 120,
              visibility: pos ? 'visible' : 'hidden',
            }}
            className="pointer-events-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 text-xs font-normal leading-relaxed text-[var(--text-primary)] shadow-[var(--shadow-3)] text-left normal-case tracking-normal"
          >
            {pos && (
              <span
                aria-hidden="true"
                style={{ left: `${pos.arrowLeft}px` }}
                className={clsx(
                  'absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-[var(--bg-elevated)] border-[var(--border-strong)]',
                  pos.placement === 'top'
                    ? '-bottom-[6px] border-r border-b'
                    : '-top-[6px] border-l border-t',
                )}
              />
            )}
            <div className="flex items-start justify-between gap-2 mb-1">
              <span className="font-semibold text-[var(--brand-forest)] leading-snug">{label}</span>
              <button
                type="button"
                aria-label="Close"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  setPinned(false);
                }}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0 -mt-0.5 -mr-1"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-primary)]">{text}</p>
          </div>,
          document.body,
        )
      : null;

  return (
    <span className={clsx('relative inline-flex items-center align-middle', className)}>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearHoverTimer();
          setPinned((prev) => {
            const next = !open || !prev;
            setOpen(next);
            return next;
          });
        }}
        onMouseEnter={() => {
          clearHoverTimer();
          setOpen(true);
        }}
        onMouseLeave={scheduleHoverClose}
        aria-label={label}
        aria-expanded={open}
        className="inline-flex items-center justify-center rounded-full p-1 text-[var(--text-muted)] hover:text-[var(--brand-primary)] hover:bg-[var(--bg-subtle)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] cursor-pointer transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {tooltipPortal}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="p-8 text-center flex flex-col items-center justify-center gap-3">
      {icon && (
        <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-[var(--brand-primary)]">{icon}</div>
      )}
      <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
      {description && <p className="text-sm text-[var(--text-muted)] max-w-md">{description}</p>}
      {action && <div className="pt-1">{action}</div>}
    </Card>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">{title}</h1>
        {subtitle && <p className="text-sm text-[var(--text-muted)] mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
