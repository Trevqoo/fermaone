'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { getDictionary, type Locale, type TranslationDictionary } from '@/i18n';
import { clearAllOfflineData } from '@/lib/offline/db';
import { getPendingOperationCounts, runForegroundSync } from '@/lib/offline/sync-client';
import { ToastProvider } from '@/components/ui/Toaster';

export interface SessionData {
  user: {
    id: string;
    email: string;
    fullName: string;
    locale: Locale;
    theme: 'light' | 'dark';
    mfaEnabled: boolean;
    isPlatformAdmin?: boolean;
  };
  organization: {
    id: string;
    name: string;
    currency: string;
    country: string;
    timezone: string;
    isDemo: boolean;
    subscriptionPlan?: string;
    subscriptionStatus?: string;
    trialEndsAt?: string | null;
    currentPeriodEndsAt?: string | null;
    maxFarms?: number;
    maxUsers?: number;
  };
  role: {
    id: string;
    code: string;
    nameFr: string;
    nameEn: string;
    isOwner: boolean;
  };
  activeFarmId: string | null;
  farms: Array<{
    id: string;
    code: string;
    name: string;
    currency: string;
    timezone: string;
    language: string;
  }>;
  permissions: string[];
  scopes: Array<{
    id: string;
    farmId: string | null;
    speciesId: string | null;
    buildingId: string | null;
    lotId: string | null;
  }>;
}

interface FermaContextValue {
  session: SessionData | null;
  loading: boolean;
  locale: Locale;
  theme: 'light' | 'dark';
  dict: TranslationDictionary;
  isOnline: boolean;
  pendingSyncCount: number;
  conflictSyncCount: number;
  syncing: boolean;
  unreadNotifications: number;
  refreshSession: () => Promise<void>;
  setLocale: (loc: Locale) => Promise<void>;
  toggleTheme: () => Promise<void>;
  setActiveFarm: (farmId: string) => Promise<void>;
  triggerSync: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const FermaContext = createContext<FermaContextValue | null>(null);

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function getServerOnlineSnapshot() {
  return true;
}

function isPublicRoute(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname.startsWith('/invite/') ||
    pathname.startsWith('/legal/')
  );
}

export function FermaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [queryClient] = useState(() => new QueryClient());
  const [session, setSession] = useState<SessionData | null>(null);
  const sessionRef = useRef<SessionData | null>(null);
  const prefQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [loading, setLoading] = useState(true);
  const [locale, setLocaleState] = useState<Locale>('fr');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const isOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getServerOnlineSnapshot);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [conflictSyncCount, setConflictSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshSyncCounts = useCallback(async (userId: string) => {
    const c = await getPendingOperationCounts(userId);
    setPendingSyncCount(c.pending);
    setConflictSyncCount(c.conflicts);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.status === 401) {
        sessionRef.current = null;
        setSession(null);
        await clearAllOfflineData();
        const storedLoc = typeof window !== 'undefined' ? window.localStorage.getItem('fermaone_locale') : null;
        if (storedLoc === 'fr' || storedLoc === 'en') {
          setLocaleState(storedLoc);
        }
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as SessionData;
      sessionRef.current = data;
      setSession(data);
      setLocaleState(data.user.locale || 'fr');
      setThemeState(data.user.theme || 'light');
      document.documentElement.setAttribute('data-theme', data.user.theme || 'light');
      await refreshSyncCounts(data.user.id);

      fetch('/api/notifications?unreadOnly=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((nData) => {
          if (nData && typeof nData.unreadCount === 'number') {
            setUnreadNotifications(nData.unreadCount);
          }
        })
        .catch(() => {});
    } catch {
      // Allow offline state when network is unreachable
    } finally {
      setLoading(false);
    }
  }, [refreshSyncCounts]);

  const triggerSync = useCallback(async () => {
    if (!session?.user.id) return;
    setSyncing(true);
    try {
      const res = await runForegroundSync(session.user.id);
      if (res.unauthorized) {
        sessionRef.current = null;
        setSession(null);
        router.push('/login');
        return;
      }
      await refreshSyncCounts(session.user.id);
      if (res.accepted > 0) {
        queryClient.invalidateQueries();
      }
    } finally {
      setSyncing(false);
    }
  }, [session?.user.id, refreshSyncCounts, queryClient, router]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const handleOnline = () => {
        void triggerSync();
      };
      const handleVisible = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          void triggerSync();
        }
      };

      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisible);
      return () => {
        window.removeEventListener('online', handleOnline);
        document.removeEventListener('visibilitychange', handleVisible);
      };
    }
  }, [triggerSync]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isPublicRoute(pathname)) {
        const storedLoc = typeof window !== 'undefined' ? window.localStorage.getItem('fermaone_locale') : null;
        if (storedLoc === 'fr' || storedLoc === 'en') {
          setLocaleState(storedLoc);
          document.documentElement.lang = storedLoc;
        } else {
          document.documentElement.lang = 'fr';
        }
        const storedTheme = typeof window !== 'undefined' ? window.localStorage.getItem('fermaone_theme') : null;
        if (storedTheme === 'light' || storedTheme === 'dark') {
          setThemeState(storedTheme);
          document.documentElement.setAttribute('data-theme', storedTheme);
        }
        setLoading(false);
        return;
      }
      if (!sessionRef.current) {
        setLoading(true);
        void refreshSession();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname, refreshSession]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const setLocale = useCallback(async (loc: Locale) => {
    setLocaleState(loc);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fermaone_locale', loc);
      document.documentElement.lang = loc;
    }
    if (sessionRef.current) {
      const updated: SessionData = {
        ...sessionRef.current,
        user: { ...sessionRef.current.user, locale: loc },
      };
      sessionRef.current = updated;
      setSession(updated);
      const task = prefQueueRef.current.then(async () => {
        await fetch('/api/auth/preferences', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locale: loc }),
        }).catch(() => {});
      });
      prefQueueRef.current = task;
      await task;
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setThemeState(nextTheme);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fermaone_theme', nextTheme);
    }
    document.documentElement.setAttribute('data-theme', nextTheme);
    if (session) {
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: nextTheme }),
      }).catch(() => {});
    }
  }, [theme, session]);

  const setActiveFarm = useCallback(
    async (farmId: string) => {
      if (!session) return;
      await fetch('/api/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeFarmId: farmId }),
      });
      await refreshSession();
      queryClient.invalidateQueries();
    },
    [session, refreshSession, queryClient],
  );

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await clearAllOfflineData();
    sessionRef.current = null;
    setSession(null);
    queryClient.clear();
    router.push('/login');
  }, [queryClient, router]);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!session) return false;
      return session.role.isOwner || session.permissions.includes(perm);
    },
    [session],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <FermaContext.Provider
        value={{
          session,
          loading,
          locale,
          theme,
          dict: getDictionary(locale),
          isOnline,
          pendingSyncCount,
          conflictSyncCount,
          syncing,
          unreadNotifications,
          refreshSession,
          setLocale,
          toggleTheme,
          setActiveFarm,
          triggerSync,
          logout,
          hasPermission,
        }}
      >
        <ToastProvider>{children}</ToastProvider>
      </FermaContext.Provider>
    </QueryClientProvider>
  );
}

export function useFerma() {
  const ctx = useContext(FermaContext);
  if (!ctx) throw new Error('useFerma must be used inside FermaProvider');
  return ctx;
}
