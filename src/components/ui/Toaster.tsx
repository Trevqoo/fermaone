'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { clsx } from 'clsx';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
  durationMs: number;
}

export interface ToastApi {
  success: (message: string, opts?: { action?: ToastAction; durationMs?: number }) => string;
  error: (message: string, opts?: { action?: ToastAction; durationMs?: number }) => string;
  info: (message: string, opts?: { action?: ToastAction; durationMs?: number }) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const MAX_TOASTS = 4;

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const pausedRef = useRef(false);
  const remainingRef = useRef(item.durationMs);
  const startRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const schedule = useCallback(() => {
    startRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss(item.id);
    }, Math.max(400, remainingRef.current));
  }, [item.id, onDismiss]);

  useEffect(() => {
    schedule();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [schedule]);

  function handleMouseEnter() {
    if (pausedRef.current) return;
    pausedRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    remainingRef.current = Math.max(600, remainingRef.current - (Date.now() - startRef.current));
  }

  function handleMouseLeave() {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    schedule();
  }

  const toneStyles: Record<ToastTone, string> = {
    success: 'border-[var(--brand-primary)]/40 bg-[var(--bg-elevated)] text-[var(--text-primary)]',
    error: 'border-[var(--status-danger)]/50 bg-[var(--bg-elevated)] text-[var(--text-primary)]',
    info: 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]',
  };

  const Icon = item.tone === 'success' ? CheckCircle2 : item.tone === 'error' ? AlertCircle : Info;
  const iconColor =
    item.tone === 'success'
      ? 'text-[var(--brand-primary)]'
      : item.tone === 'error'
        ? 'text-[var(--status-danger)]'
        : 'text-[var(--status-warning)]';

  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={clsx(
        'ferma-toast-anim pointer-events-auto flex items-center gap-2.5 rounded-[14px] border px-3.5 py-2.5 shadow-[var(--shadow-2)] text-sm w-full max-w-sm',
        toneStyles[item.tone],
      )}
    >
      <Icon className={clsx('w-4 h-4 shrink-0', iconColor)} aria-hidden="true" />
      <p className="flex-1 min-w-0 text-xs sm:text-sm font-medium leading-snug break-words">
        {item.message}
      </p>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick();
            onDismiss(item.id);
          }}
          className="text-xs font-bold text-[var(--brand-primary)] hover:underline shrink-0 px-1.5 py-1 cursor-pointer"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Fermer la notification"
        className="inline-flex items-center justify-center rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (tone: ToastTone, message: string, opts?: { action?: ToastAction; durationMs?: number }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: ToastItem = {
        id,
        tone,
        message,
        action: opts?.action,
        durationMs: opts?.durationMs ?? (tone === 'error' ? 5500 : 4200),
      };
      setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), item]);
      return id;
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message, opts) => push('success', message, opts),
      error: (message, opts) => push('error', message, opts),
      info: (message, opts) => push('info', message, opts),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="no-print pointer-events-none fixed z-[80] inset-x-3 top-16 flex flex-col items-center gap-2 sm:inset-x-auto sm:top-auto sm:bottom-5 sm:right-5 sm:items-end"
      >
        {toasts.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Graceful no-op fallback if ever rendered outside provider (e.g. unit test)
    return {
      success: () => '',
      error: () => '',
      info: () => '',
      dismiss: () => {},
    };
  }
  return ctx;
}
