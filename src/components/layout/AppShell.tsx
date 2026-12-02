'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useFerma } from '@/components/providers/FermaProvider';
import { OwnerShell } from './OwnerShell';
import { EmployeeShell } from './EmployeeShell';
import { Card } from '@/components/ui/primitives';

export function AppShell({
  children,
  requiredPermission,
}: {
  children: React.ReactNode;
  requiredPermission?: string;
}) {
  const { session, loading, dict, locale, hasPermission } = useFerma();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !session) {
      router.replace('/login');
    }
  }, [loading, session, router]);

  if (loading || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)] text-sm">
        {dict.common.loading}
      </div>
    );
  }

  const isEmployeeRole = session.role.code === 'employee';
  const Shell = isEmployeeRole ? EmployeeShell : OwnerShell;

  if (requiredPermission && !hasPermission(requiredPermission)) {
    const homeHref = isEmployeeRole ? '/worker/tasks' : hasPermission('animals.read') ? '/dashboard' : hasPermission('stock.read') ? '/inventory' : '/settings';
    const homeLabel = isEmployeeRole
      ? locale === 'fr' ? 'Retour à mes tâches du jour' : 'Back to my daily tasks'
      : locale === 'fr' ? 'Retour à mon espace' : 'Back to my workspace';

    return (
      <Shell>
        <Card className="p-6 sm:p-8 max-w-lg mx-auto mt-8 text-center space-y-4 border-[var(--status-warning)]">
          <div className="w-12 h-12 rounded-2xl bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">403 — {dict.common.accessDenied}</h2>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              {locale === 'fr'
                ? `Votre rôle (${session.role.nameFr}) ne dispose pas de l’autorisation nécessaire pour consulter cette section. Contactez le propriétaire de la ferme si vous avez besoin d’y accéder.`
                : `Your role (${session.role.nameEn}) does not include access to this section. Contact the farm owner if you need access.`}
            </p>
          </div>
          <div className="pt-1">
            <Link
              href={homeHref}
              className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-[var(--brand-primary)] text-white px-4 py-2.5 text-sm font-semibold hover:bg-[var(--brand-forest)] min-h-[42px]"
            >
              <ArrowLeft className="w-4 h-4" />
              {homeLabel}
            </Link>
          </div>
        </Card>
      </Shell>
    );
  }

  return <Shell>{children}</Shell>;
}
