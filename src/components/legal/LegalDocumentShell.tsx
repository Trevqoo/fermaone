'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { useFerma } from '@/components/providers/FermaProvider';

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export function LegalDocumentShell({
  activeDoc,
  title,
  subtitle,
  updatedLabel,
  sections,
}: {
  activeDoc: 'terms' | 'privacy';
  title: string;
  subtitle: string;
  updatedLabel: string;
  sections: LegalSection[];
}) {
  const { locale, setLocale, session } = useFerma();
  const backHref = session
    ? session.role.code === 'employee'
      ? '/worker/tasks'
      : '/dashboard'
    : '/?site=1';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/?site=1" className="shrink-0">
            <FermaOneLogo />
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="inline-flex rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => void setLocale('fr')}
                className={`px-2.5 py-1 rounded-[8px] font-semibold cursor-pointer transition-colors ${
                  locale === 'fr'
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => void setLocale('en')}
                className={`px-2.5 py-1 rounded-[8px] font-semibold cursor-pointer transition-colors ${
                  locale === 'en'
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                EN
              </button>
            </div>
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-sand)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {locale === 'fr' ? (session ? 'Retour à l’application' : 'Retour au site') : session ? 'Back to app' : 'Back to site'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/legal/terms"
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
              activeDoc === 'terms'
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-sand)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {locale === 'fr' ? 'Conditions d’utilisation' : 'Terms of Service'}
          </Link>
          <Link
            href="/legal/privacy"
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
              activeDoc === 'privacy'
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-sand)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {locale === 'fr' ? 'Politique de confidentialité' : 'Privacy Policy'}
          </Link>
        </div>

        <section className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-3 shadow-sm">
          <div className="inline-flex items-center rounded-full bg-[var(--brand-primary-tint)] text-[var(--brand-primary)] px-3 py-1 text-[11px] font-semibold">
            {updatedLabel}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">{subtitle}</p>
        </section>

        <div className="space-y-4">
          {sections.map((sec) => (
            <article
              key={sec.id}
              id={sec.id}
              className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3"
            >
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">{sec.heading}</h2>
              {sec.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {p}
                </p>
              ))}
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                  {sec.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-6">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <span>© {new Date().getFullYear()} FermaOne.</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/legal/terms" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Conditions d’utilisation' : 'Terms of Service'}
            </Link>
            <Link href="/legal/privacy" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Confidentialité' : 'Privacy Policy'}
            </Link>
            <Link href="/login" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Connexion' : 'Sign in'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
