'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  PawPrint,
  Map as MapIcon,
  Sparkles,
  HeartPulse,
  CalendarCheck2,
  Package,
  ShoppingBag,
  Wallet,
  FileBarChart,
  Bell,
  Settings,
  Menu,
  X,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  WifiOff,
  Wifi,
  Search,
  HelpCircle,
  Shield,
} from 'lucide-react';
import { clsx } from 'clsx';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { QuickActionFab } from '@/components/layout/QuickActionFab';
import { HelpGuideModal } from '@/components/guide/HelpGuideModal';
import { useFerma } from '@/components/providers/FermaProvider';
import { Badge, Input, Modal } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toaster';
import { useQuery } from '@tanstack/react-query';

export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const toast = useToast();
  const {
    session,
    dict,
    locale,
    setLocale,
    theme,
    toggleTheme,
    setActiveFarm,
    isOnline,
    pendingSyncCount,
    conflictSyncCount,
    syncing,
    triggerSync,
    unreadNotifications,
    logout,
    hasPermission,
  } = useFerma();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  // Global Ctrl+K / Cmd+K shortcut + Escape to close mobile drawer
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchQuery('');
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape' && mobileOpen) {
        setMobileOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const { data: searchLots } = useQuery({
    queryKey: ['quick-search-lots', session?.activeFarmId],
    queryFn: async () => {
      const res = await fetch('/api/lots');
      return res.ok ? (res.json() as Promise<{ lots: Array<Record<string, unknown>> }>) : { lots: [] };
    },
    enabled: searchOpen && !!session && hasPermission('animals.read'),
  });
  const { data: searchBuildings } = useQuery({
    queryKey: ['quick-search-buildings', session?.activeFarmId],
    queryFn: async () => {
      const res = await fetch('/api/buildings');
      return res.ok ? (res.json() as Promise<{ buildings: Array<Record<string, unknown>> }>) : { buildings: [] };
    },
    enabled: searchOpen && !!session && hasPermission('animals.read'),
  });
  const { data: searchProducts } = useQuery({
    queryKey: ['quick-search-products'],
    queryFn: async () => {
      const res = await fetch('/api/inventory/products');
      return res.ok ? (res.json() as Promise<{ products: Array<Record<string, unknown>> }>) : { products: [] };
    },
    enabled: searchOpen && !!session && hasPermission('stock.read'),
  });

  const navSections = [
    {
      label: dict.nav.sections.livestock,
      items: [
        { href: '/dashboard', label: dict.nav.dashboard, icon: LayoutDashboard, perm: null },
        { href: '/animals', label: dict.nav.animals, icon: PawPrint, perm: 'animals.read' },
        { href: '/farm-map', label: dict.nav.farmMap, icon: MapIcon, perm: 'animals.read' },
      ],
    },
    {
      label: dict.nav.sections.operations,
      items: [
        { href: '/tasks', label: dict.nav.tasks, icon: CalendarCheck2, perm: 'tasks.complete' },
        { href: '/programs', label: dict.nav.programs, icon: Sparkles, perm: 'programs.manage' },
        { href: '/health', label: dict.nav.health, icon: HeartPulse, perm: 'health.read' },
      ],
    },
    {
      label: dict.nav.sections.commerce,
      items: [
        { href: '/inventory', label: dict.nav.inventory, icon: Package, perm: 'stock.read' },
        { href: '/sales', label: dict.nav.sales, icon: ShoppingBag, perm: 'sales.create' },
      ],
    },
    {
      label: dict.nav.sections.management,
      items: [
        ...(session?.user.isPlatformAdmin
          ? [{ href: '/admin', label: dict.nav.platformAdmin, icon: Shield, perm: null }]
          : []),
        { href: '/finance', label: dict.nav.finance, icon: Wallet, perm: 'finance.read' },
        { href: '/reports', label: dict.nav.reports, icon: FileBarChart, perm: 'reports.export' },
        { href: '/notifications', label: dict.nav.notifications, icon: Bell, perm: null },
        { href: '/settings', label: dict.nav.settings, icon: Settings, perm: null },
      ],
    },
  ]
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => !item.perm || hasPermission(item.perm)),
    }))
    .filter((sec) => sec.items.length > 0);

  const qLower = searchQuery.trim().toLowerCase();
  const matchedLots = (searchLots?.lots || [])
    .filter((l) => !qLower || `${l.code} ${l.name} ${l.building_name || ''}`.toLowerCase().includes(qLower))
    .sort((a, b) => {
      if (!qLower) return String(a.code).localeCompare(String(b.code));
      const aCode = String(a.code || '').toLowerCase();
      const bCode = String(b.code || '').toLowerCase();
      const aScore = aCode === qLower ? 0 : aCode.startsWith(qLower) ? 1 : 2;
      const bScore = bCode === qLower ? 0 : bCode.startsWith(qLower) ? 1 : 2;
      return aScore !== bScore ? aScore - bScore : aCode.localeCompare(bCode);
    })
    .slice(0, 8);
  const matchedBuildings = (searchBuildings?.buildings || [])
    .filter((b) => !qLower || `${b.code} ${b.name}`.toLowerCase().includes(qLower))
    .slice(0, 5);
  const matchedProducts = (searchProducts?.products || [])
    .filter((p) => !qLower || `${p.sku} ${p.name}`.toLowerCase().includes(qLower))
    .slice(0, 5);

  const renderLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-2.5 lg:space-y-1.5 px-2.5 py-2.5 lg:py-2 overflow-y-auto" aria-label="Main navigation">
      {navSections.map((section) => (
        <div key={section.label} className="space-y-0.5">
          {!collapsed && (
            <p className="px-3 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#9AB8A8]">
              {section.label}
            </p>
          )}
          {section.items.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={clsx(
                  'flex items-center gap-3 rounded-[10px] px-3 py-2.5 lg:py-1 text-sm lg:text-[13px] font-medium transition-colors min-h-[44px] lg:min-h-[32px]',
                  active
                    ? 'bg-[#28785A] text-white shadow-xs'
                    : 'text-[#DCE7E1] hover:bg-white/10 hover:text-white',
                )}
              >
                <Icon className="w-5 h-5 lg:w-4 lg:h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && item.href === '/notifications' && unreadNotifications > 0 && (
                  <span className="ml-auto rounded-full bg-[#D9A441] px-2 py-0.5 text-[11px] font-bold text-[#26332E]">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={clsx(
          'hidden lg:flex flex-col bg-[#174B3A] text-white shrink-0 transition-all duration-150 sticky top-0 h-screen',
          collapsed ? 'w-[74px]' : 'w-[252px]',
        )}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
          <Link href="/dashboard" className="min-w-0">
            <FermaOneLogo compact={collapsed} lightText />
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded-lg text-[#DCE7E1] hover:bg-white/10 cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderLinks()}

        <div className="p-2.5 border-t border-white/10 space-y-1 shrink-0">
          {!collapsed && session && (
            <div className="px-2 py-0.5">
              <p className="text-xs font-semibold text-white truncate">{session.user.fullName}</p>
              <p className="text-[11px] text-[#B7CEC2] truncate">
                {locale === 'fr' ? session.role.nameFr : session.role.nameEn}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center gap-3 rounded-[10px] px-3 py-1.5 text-sm text-[#DCE7E1] hover:bg-white/10 min-h-[36px] cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{dict.common.logout}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          data-testid="owner-mobile-drawer"
        >
          <div className="fixed inset-0 bg-black/55 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-[284px] max-w-[86vw] bg-[#174B3A] text-white flex flex-col h-full shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
              <FermaOneLogo lightText />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={dict.common.close}
                className="w-10 h-10 inline-flex items-center justify-center rounded-[10px] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {session && (
              <div className="px-4 py-2.5 bg-white/5 border-b border-white/10 shrink-0 space-y-2">
                <div>
                  <p className="text-xs font-bold text-white truncate">{session.user.fullName}</p>
                  <p className="text-[11px] text-[#B7CEC2] truncate">
                    {locale === 'fr' ? session.role.nameFr : session.role.nameEn} • {session.organization.name}
                  </p>
                </div>
                {session.user.isPlatformAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className={clsx(
                      'flex items-center gap-2 rounded-[9px] px-2.5 py-2 text-xs font-bold transition-colors',
                      pathname.startsWith('/admin')
                        ? 'bg-[#D9A441] text-[#174B3A]'
                        : 'bg-[#D9A441]/20 text-[#F7D488] hover:bg-[#D9A441]/30',
                    )}
                  >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{dict.nav.platformAdmin}</span>
                  </Link>
                )}
              </div>
            )}

            {renderLinks(() => setMobileOpen(false))}

            <div className="p-3 border-t border-white/10 space-y-2 shrink-0 bg-[#133E30]">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void setLocale(locale === 'fr' ? 'en' : 'fr')}
                  className="flex items-center justify-center gap-1.5 rounded-[10px] bg-white/10 hover:bg-white/15 px-2.5 py-2 text-xs font-semibold text-white min-h-[40px] cursor-pointer"
                >
                  <span>{locale === 'fr' ? 'FR → EN' : 'EN → FR'}</span>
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
                  setMobileOpen(false);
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

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {session?.organization.isDemo && (
          <div className="bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium text-center border-b border-[var(--border-subtle)]">
            {dict.common.demoBanner} — {session.organization.name}
          </div>
        )}

        <header className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-subtle)] px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileOpen}
              className="lg:hidden shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            {session && session.farms.length > 0 && (
              <select
                aria-label="Farm switcher"
                value={session.activeFarmId || ''}
                onChange={(e) => void setActiveFarm(e.target.value)}
                className="h-[38px] sm:h-[40px] py-1 flex-1 min-w-0 max-w-[230px] sm:max-w-[260px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate"
              >
                {session.farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { setSearchQuery(''); setSearchOpen(true); }}
              aria-label={dict.nav.quickSearchPlaceholder}
              className="min-h-[38px] w-[38px] md:w-auto md:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Search className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span className="hidden md:inline">{dict.common.search}</span>
              <kbd className="hidden lg:inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                Ctrl+K
              </kbd>
            </button>
            {/* Sync / Online indicator */}
            <button
              type="button"
              onClick={async () => {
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
              }}
              title={dict.common.syncNow}
              aria-label={dict.common.syncNow}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] cursor-pointer min-h-[38px] min-w-[38px]"
            >
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[var(--status-danger)]" />
              )}
              <span className="hidden md:inline">
                {syncing
                  ? dict.common.syncing
                  : !isOnline
                    ? dict.common.offline
                    : pendingSyncCount > 0
                      ? `${pendingSyncCount} ${dict.common.pendingSync}`
                      : dict.common.online}
              </span>
              {pendingSyncCount > 0 && (
                <RefreshCw className={clsx('w-3 h-3', syncing && 'animate-spin')} />
              )}
              {conflictSyncCount > 0 && (
                <Badge tone="danger">{conflictSyncCount}</Badge>
              )}
            </button>

            {/* Locale FR/EN switch (Tablet/Desktop header — also inside Mobile Drawer) */}
            <button
              type="button"
              data-testid="locale-toggle"
              onClick={() => void setLocale(locale === 'fr' ? 'en' : 'fr')}
              className="hidden md:inline-flex items-center justify-center min-h-[38px] px-2.5 rounded-[10px] border border-[var(--border-subtle)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <span>{locale === 'fr' ? 'FR → EN' : 'EN → FR'}</span>
            </button>

            {/* Help & Visual Guide (Tablet/Desktop header — also inside Mobile Drawer) */}
            <button
              type="button"
              aria-label={dict.guide.helpButton}
              title={dict.guide.helpButton}
              onClick={() => setHelpOpen(true)}
              className="hidden md:inline-flex min-h-[38px] px-2.5 items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer text-[var(--brand-forest)]"
            >
              <HelpCircle className="w-4 h-4 text-[var(--brand-primary)]" />
              <span className="hidden xl:inline">{dict.guide.helpButton}</span>
            </button>

            {/* Theme toggle (Tablet/Desktop header — also inside Mobile Drawer) */}
            <button
              type="button"
              aria-label={dict.common.theme}
              onClick={() => void toggleTheme()}
              className="hidden md:inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] cursor-pointer"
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
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 pb-20 sm:pb-24 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      <Modal open={searchOpen} onOpenChange={setSearchOpen} title={dict.nav.quickSearchPlaceholder}>
        <div className="space-y-4">
          <Input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={dict.nav.quickSearchPlaceholder}
          />
          <div className="space-y-3 max-h-72 overflow-y-auto text-sm">
            {matchedLots.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">{dict.nav.animals}</p>
                {matchedLots.map((l) => (
                  <Link
                    key={String(l.id)}
                    href={`/animals/lots/${l.id}`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="font-medium">{String(l.code)} — {String(l.name)}</span>
                    <Badge tone="sand">{String(l.living_count)}</Badge>
                  </Link>
                ))}
              </div>
            )}
            {matchedBuildings.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">{dict.nav.farmMap}</p>
                {matchedBuildings.map((b) => (
                  <Link
                    key={String(b.id)}
                    href="/farm-map"
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="font-medium">{String(b.code)} — {String(b.name)}</span>
                    <span className="text-xs text-[var(--text-muted)]">{String(b.occupancy)}/{String(b.max_capacity)}</span>
                  </Link>
                ))}
              </div>
            )}
            {matchedProducts.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">{dict.nav.inventory}</p>
                {matchedProducts.map((p) => (
                  <Link
                    key={String(p.id)}
                    href="/inventory"
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="font-medium">{String(p.name)}</span>
                    <span className="text-xs text-[var(--text-muted)]">{String(p.availableQty)} {String(p.unit)}</span>
                  </Link>
                ))}
              </div>
            )}
            {matchedLots.length === 0 && matchedBuildings.length === 0 && matchedProducts.length === 0 && (
              <p className="text-xs text-[var(--text-muted)] text-center py-4">{dict.common.noResults}</p>
            )}
          </div>
        </div>
      </Modal>
      <HelpGuideModal open={helpOpen} onOpenChange={setHelpOpen} mode="owner" />
      <QuickActionFab />
    </div>
  );
}
