'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  CheckSquare,
  PawPrint,
  QrCode,
  AlertTriangle,
  Bell,
  LogOut,
  RefreshCw,
  Wifi,
  WifiOff,
  Sun,
  Moon,
  CheckCircle2,
  HelpCircle,
  Menu,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { HelpGuideModal } from '@/components/guide/HelpGuideModal';
import { useFerma } from '@/components/providers/FermaProvider';
import { useToast } from '@/components/ui/Toaster';

export function EmployeeShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const toast = useToast();
  const [helpOpen, setHelpOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const {
    session,
    dict,
    locale,
    setLocale,
    theme,
    toggleTheme,
    isOnline,
    pendingSyncCount,
    syncing,
    triggerSync,
    unreadNotifications,
    logout,
  } = useFerma();

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // Compact remaining tasks due today / urgent counter (exact parity with /worker/tasks)
  const { data: tasksData } = useQuery({
    queryKey: ['employee-shell-today-tasks', session?.user.id],
    queryFn: async () => {
      const res = await fetch('/api/tasks?mine=1');
      if (!res.ok) return null;
      return res.json() as Promise<{ tasks?: Array<Record<string, unknown>> }>;
    },
    enabled: !!session && isOnline,
    staleTime: 15_000,
    retry: false,
  });

  const remainingTodayCount = (() => {
    const list = tasksData?.tasks;
    if (!Array.isArray(list)) return null;
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const activeStatuses = new Set(['todo', 'in_progress', 'overdue']);
    return list.filter((t) => {
      if (!activeStatuses.has(String(t.status))) return false;
      if (t.priority === 'urgent' || t.status === 'overdue') return true;
      const due = t.due_at ? new Date(String(t.due_at)) : null;
      return !due || due.getTime() <= endOfToday.getTime();
    }).length;
  })();

  const tabs = [
    { href: '/worker/tasks', label: dict.nav.workerTasks, icon: CheckSquare },
    { href: '/worker/animals', label: dict.nav.workerAnimals, icon: PawPrint },
    { href: '/worker/scanner', label: dict.nav.workerScanner, icon: QrCode },
    { href: '/worker/report', label: dict.nav.workerReport, icon: AlertTriangle },
  ];

  async function handleSyncClick() {
    await triggerSync();
    toast.info(
      isOnline
        ? locale === 'fr'
          ? 'Données synchronisées et à jour.'
          : 'Data synced and up to date.'
        : locale === 'fr'
          ? 'Mode hors ligne — vos actions seront synchronisées au retour du réseau.'
          : 'Offline mode — actions will sync once reconnected.',
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] pb-20">
      {session?.organization.isDemo && (
        <div className="bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] px-3 py-1 text-[11px] font-medium text-center border-b border-[var(--border-subtle)]">
          {dict.common.demoBanner}
        </div>
      )}

      <header className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-2">
        <Link href="/worker/tasks" className="flex-1 min-w-0 flex items-center gap-2">
          <FermaOneLogo compact />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold truncate text-[var(--text-primary)]">
              {session?.user.fullName || 'FermaOne'}
            </p>
            {remainingTodayCount !== null ? (
              <p className="text-[11px] truncate font-medium text-[var(--brand-primary)] inline-flex items-center gap-1 max-w-full">
                {remainingTodayCount === 0 ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{dict.ux.allTasksDoneToday}</span>
                  </>
                ) : (
                  <span className="truncate">
                    <span className="sm:hidden">
                      {remainingTodayCount} {locale === 'fr' ? 'à faire' : 'to do'}
                    </span>
                    <span className="hidden sm:inline">
                      {remainingTodayCount}{' '}
                      {remainingTodayCount === 1 ? dict.ux.taskRemainingToday : dict.ux.tasksRemainingToday}
                    </span>
                  </span>
                )}
              </p>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {session?.organization.name}
              </p>
            )}
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleSyncClick()}
            title={dict.common.syncNow}
            aria-label={dict.common.syncNow}
            className={clsx(
              'inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium border min-h-[38px] min-w-[38px] cursor-pointer',
              isOnline
                ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-transparent'
                : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning)]',
            )}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {syncing
                ? dict.common.syncing
                : !isOnline
                  ? dict.common.offline
                  : pendingSyncCount > 0
                    ? `${pendingSyncCount}`
                    : dict.common.online}
            </span>
            {pendingSyncCount > 0 && <RefreshCw className={clsx('w-3 h-3', syncing && 'animate-spin')} />}
          </button>

          {/* Desktop/Tablet quick controls (>= sm) */}
          <button
            type="button"
            data-testid="locale-toggle"
            onClick={() => void setLocale(locale === 'fr' ? 'en' : 'fr')}
            className="hidden sm:inline-flex items-center justify-center min-h-[38px] px-2.5 rounded-[10px] border border-[var(--border-subtle)] text-xs font-semibold cursor-pointer hover:bg-[var(--bg-subtle)]"
          >
            {locale.toUpperCase()}
          </button>

          <button
            type="button"
            aria-label={dict.guide.helpButton}
            title={dict.guide.helpButton}
            onClick={() => setHelpOpen(true)}
            className="hidden sm:inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--bg-subtle)] text-[var(--brand-primary)]"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label={dict.common.theme}
            onClick={() => void toggleTheme()}
            className="hidden sm:inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--bg-subtle)]"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          <Link
            href="/notifications"
            aria-label={dict.nav.notifications}
            className="relative min-h-[38px] w-[38px] inline-flex items-center justify-center rounded-[10px] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[var(--status-danger)] text-white text-[10px] font-bold flex items-center justify-center">
                {unreadNotifications}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => void logout()}
            aria-label={dict.common.logout}
            className="hidden sm:inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--bg-subtle)]"
          >
            <LogOut className="w-4 h-4" />
          </button>

          {/* Mobile Drawer Trigger (< sm): prevents cramped top bar and accidental logouts */}
          <button
            type="button"
            data-testid="worker-mobile-menu-btn"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="sm:hidden inline-flex items-center justify-center min-h-[38px] w-[38px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Employee Mobile Menu Drawer (< sm) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 sm:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Employee menu"
          data-testid="worker-mobile-drawer"
        >
          <div className="fixed inset-0 bg-black/55 backdrop-blur-[1px]" onClick={() => setMenuOpen(false)} />
          <aside className="relative z-10 w-[280px] max-w-[85vw] bg-[#174B3A] text-white flex flex-col h-full shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
              <FermaOneLogo lightText />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={dict.common.close}
                className="w-10 h-10 inline-flex items-center justify-center rounded-[10px] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {session && (
              <div className="px-4 py-3 bg-white/5 border-b border-white/10 shrink-0">
                <p className="text-sm font-bold text-white truncate">{session.user.fullName}</p>
                <p className="text-xs text-[#B7CEC2] truncate">
                  {locale === 'fr' ? session.role.nameFr : session.role.nameEn} • {session.organization.name}
                </p>
              </div>
            )}

            <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1" aria-label="Employee drawer navigation">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = pathname.startsWith(tab.href);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    onClick={() => setMenuOpen(false)}
                    className={clsx(
                      'flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium min-h-[44px] transition-colors',
                      active ? 'bg-[#28785A] text-white shadow-xs' : 'text-[#DCE7E1] hover:bg-white/10',
                    )}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </Link>
                );
              })}
              <Link
                href="/notifications"
                onClick={() => setMenuOpen(false)}
                className={clsx(
                  'flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium min-h-[44px] transition-colors',
                  pathname.startsWith('/notifications')
                    ? 'bg-[#28785A] text-white shadow-xs'
                    : 'text-[#DCE7E1] hover:bg-white/10',
                )}
              >
                <Bell className="w-5 h-5 shrink-0" />
                <span className="truncate">{dict.nav.notifications}</span>
                {unreadNotifications > 0 && (
                  <span className="ml-auto rounded-full bg-[#D9A441] px-2 py-0.5 text-[11px] font-bold text-[#26332E]">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            </nav>

            <div className="p-3 border-t border-white/10 space-y-2 shrink-0 bg-[#133E30]">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void setLocale(locale === 'fr' ? 'en' : 'fr')}
                  className="flex items-center justify-center rounded-[10px] bg-white/10 hover:bg-white/15 px-2.5 py-2 text-xs font-semibold text-white min-h-[40px] cursor-pointer"
                >
                  {locale === 'fr' ? 'FR → EN' : 'EN → FR'}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleTheme()}
                  className="flex items-center justify-center gap-1.5 rounded-[10px] bg-white/10 hover:bg-white/15 px-2.5 py-2 text-xs font-semibold text-white min-h-[40px] cursor-pointer"
                >
                  {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  <span>{theme === 'light' ? (locale === 'fr' ? 'Sombre' : 'Dark') : locale === 'fr' ? 'Clair' : 'Light'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setHelpOpen(true);
                }}
                className="w-full flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-[#DCE7E1] hover:bg-white/10 min-h-[42px] cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>{dict.guide.helpButton}</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-[#FDE8E8] hover:bg-[#C45D54]/25 min-h-[42px] cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{dict.common.logout}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1 w-full max-w-2xl mx-auto p-3 sm:p-5 min-w-0">{children}</main>

      {/* Bottom 4-tab mobile navigation */}
      <nav
        aria-label="Employee mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-[var(--bg-surface)]/95 backdrop-blur border-t border-[var(--border-subtle)] grid grid-cols-4 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={clsx(
                'relative flex flex-col items-center justify-center py-2 px-1 gap-0.5 text-[11px] font-medium min-h-[60px] transition-colors',
                active ? 'text-[var(--brand-primary)] font-semibold' : 'text-[var(--text-muted)]',
              )}
            >
              {active && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--brand-primary)]" aria-hidden="true" />
              )}
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      <HelpGuideModal open={helpOpen} onOpenChange={setHelpOpen} mode="employee" />
    </div>
  );
}
