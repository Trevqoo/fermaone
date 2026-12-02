'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Globe,
  HeartPulse,
  Layers,
  Menu,
  Moon,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { useFerma } from '@/components/providers/FermaProvider';

interface LandingPageClientProps {
  isAuthenticated?: boolean;
  dashboardHref?: string;
}

export function LandingPageClient({
  isAuthenticated = false,
  dashboardHref = '/dashboard',
}: LandingPageClientProps) {
  const { dict, locale, setLocale, theme, toggleTheme } = useFerma();
  const L = dict.landing;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const speciesShowcase = [
    {
      code: 'pig',
      name: locale === 'fr' ? 'Porcs' : 'Pigs',
      stages: L.speciesCards.pigStages,
      highlight: L.speciesCards.pigHighlight,
    },
    {
      code: 'poultry',
      name: locale === 'fr' ? 'Volailles' : 'Poultry',
      stages: L.speciesCards.poultryStages,
      highlight: L.speciesCards.poultryHighlight,
    },
    {
      code: 'cattle',
      name: locale === 'fr' ? 'Bovins' : 'Cattle',
      stages: L.speciesCards.cattleStages,
      highlight: L.speciesCards.cattleHighlight,
    },
    {
      code: 'sheep',
      name: locale === 'fr' ? 'Moutons' : 'Sheep',
      stages: L.speciesCards.sheepStages,
      highlight: L.speciesCards.sheepHighlight,
    },
    {
      code: 'goat',
      name: locale === 'fr' ? 'Chèvres' : 'Goats',
      stages: L.speciesCards.goatStages,
      highlight: L.speciesCards.goatHighlight,
    },
    {
      code: 'fish',
      name: locale === 'fr' ? 'Poissons' : 'Fish',
      stages: L.speciesCards.fishStages,
      highlight: L.speciesCards.fishHighlight,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col overflow-x-hidden">
      {/* Sticky Modern Header — Universally Responsive (320px to 4K) */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link href="/" className="shrink-0 flex items-center">
              <FermaOneLogo responsiveSize />
            </Link>
            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[var(--text-muted)]">
              <a href="#comment-ca-marche" className="hover:text-[var(--text-primary)] transition-colors">
                {L.navHowItWorks}
              </a>
              <a href="#fonctionnalites" className="hover:text-[var(--text-primary)] transition-colors">
                {L.navFeatures}
              </a>
              <a href="#especes" className="hover:text-[var(--text-primary)] transition-colors">
                {L.navSpecies}
              </a>
              <a href="#terrain-mobile" className="hover:text-[var(--text-primary)] transition-colors">
                {L.navFieldApp}
              </a>
            </nav>
          </div>

          {/* Desktop & Tablet Controls (>= md) */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {/* Well-delimited utility capsule: FR / EN + Theme */}
            <div className="inline-flex items-center gap-1 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 p-1">
              <div
                role="group"
                aria-label={dict.common.language}
                data-testid="landing-lang-switcher"
                className="inline-flex items-center text-xs font-semibold"
              >
                <button
                  type="button"
                  data-testid="lang-btn-fr"
                  onClick={() => void setLocale('fr')}
                  className={`px-2.5 py-1.5 rounded-[8px] transition-all cursor-pointer ${
                    locale === 'fr'
                      ? 'bg-[var(--brand-forest)] text-white shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  FR
                </button>
                <button
                  type="button"
                  data-testid="lang-btn-en"
                  onClick={() => void setLocale('en')}
                  className={`px-2.5 py-1.5 rounded-[8px] transition-all cursor-pointer ${
                    locale === 'en'
                      ? 'bg-[var(--brand-forest)] text-white shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  EN
                </button>
              </div>
              <span className="h-5 w-px bg-[var(--border-subtle)] mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => void toggleTheme()}
                aria-label={dict.common.theme}
                className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>

            <span className="h-6 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

            {isAuthenticated ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-[11px] bg-[var(--brand-primary)] border border-[#174B3A]/20 px-4 py-2 text-sm font-semibold text-white min-h-[40px] whitespace-nowrap hover:bg-[var(--brand-primary-hover)] shadow-sm transition-colors"
              >
                <span>{L.navOpenSpace}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-[11px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--text-primary)] min-h-[40px] whitespace-nowrap hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  {L.navLogin}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center gap-1.5 rounded-[11px] bg-[var(--brand-primary)] border border-[#174B3A]/20 px-4 py-2 text-sm font-semibold text-white min-h-[40px] whitespace-nowrap hover:bg-[var(--brand-primary-hover)] shadow-sm transition-colors"
                >
                  <span>{L.navRegister}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile Controls (< md): Strictly bounded CTA + Menu Drawer trigger */}
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            {isAuthenticated ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center justify-center gap-1 rounded-[10px] bg-[var(--brand-primary)] border border-[#174B3A]/20 px-3 py-1.5 text-xs font-bold text-white min-h-[38px] whitespace-nowrap shadow-xs hover:bg-[var(--brand-primary-hover)] transition-colors"
              >
                <span>{locale === 'fr' ? 'Mon espace' : 'My space'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <Link
                href="/register"
                data-testid="mobile-header-register-cta"
                className="inline-flex items-center justify-center gap-1 rounded-[10px] bg-[var(--brand-primary)] border border-[#174B3A]/20 px-2.5 min-[360px]:px-3.5 py-1.5 text-xs font-bold text-white min-h-[38px] whitespace-nowrap shadow-xs hover:bg-[var(--brand-primary-hover)] transition-colors"
              >
                <span>{L.navRegister}</span>
                <ArrowRight className="w-3.5 h-3.5 hidden min-[375px]:inline" />
              </Link>
            )}
            <button
              type="button"
              data-testid="landing-mobile-menu-btn"
              aria-label={mobileMenuOpen ? dict.common.close : 'Menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex items-center justify-center w-[38px] h-[38px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Panel */}
        {mobileMenuOpen && (
          <>
            <div
              className="fixed inset-0 top-[59px] z-30 bg-black/35 md:hidden"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              data-testid="landing-mobile-menu"
              className="relative z-40 md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 shadow-[var(--shadow-3)] space-y-4"
            >
              <nav aria-label="Mobile navigation" className="grid grid-cols-1 gap-1">
                {[
                  { href: '#comment-ca-marche', label: L.navHowItWorks },
                  { href: '#fonctionnalites', label: L.navFeatures },
                  { href: '#especes', label: L.navSpecies },
                  { href: '#terrain-mobile', label: L.navFieldApp },
                ].map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between rounded-[10px] px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[44px]"
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)]" />
                  </a>
                ))}
              </nav>

              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[var(--border-subtle)]">
                {isAuthenticated ? (
                  <Link
                    href={dashboardHref}
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex items-center justify-center gap-2 rounded-[11px] bg-[var(--brand-primary)] px-4 py-3 text-sm font-bold text-white min-h-[46px] shadow-xs"
                  >
                    <span>{L.navOpenSpace}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/register"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex items-center justify-center gap-2 rounded-[11px] bg-[var(--brand-primary)] px-4 py-3 text-sm font-bold text-white min-h-[46px] shadow-xs"
                    >
                      <span>{L.heroPrimaryCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex items-center justify-center rounded-[11px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] min-h-[46px]"
                    >
                      {L.navLogin}
                    </Link>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
                <div
                  role="group"
                  aria-label={dict.common.language}
                  className="inline-flex items-center rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => void setLocale('fr')}
                    className={`px-3 py-1.5 rounded-[7px] transition-all cursor-pointer ${
                      locale === 'fr'
                        ? 'bg-[var(--brand-forest)] text-white shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Français
                  </button>
                  <button
                    type="button"
                    onClick={() => void setLocale('en')}
                    className={`px-3 py-1.5 rounded-[7px] transition-all cursor-pointer ${
                      locale === 'en'
                        ? 'bg-[var(--brand-forest)] text-white shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    English
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void toggleTheme()}
                  aria-label={dict.common.theme}
                  className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] min-h-[34px] cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{theme === 'dark' ? (locale === 'fr' ? 'Clair' : 'Light') : locale === 'fr' ? 'Sombre' : 'Dark'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </header>

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative pt-8 pb-12 sm:py-16 lg:py-20 border-b border-[var(--border-subtle)] bg-gradient-to-b from-[var(--bg-surface)] via-[var(--bg-canvas)] to-[var(--bg-canvas)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-sand)]/70 px-3.5 py-1.5 text-xs font-semibold text-[var(--brand-forest)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--brand-primary)] shrink-0" />
                <span>{L.heroBadge}</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--text-primary)] leading-[1.12]">
                {L.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-[var(--text-muted)] leading-relaxed">
                {L.heroSubtitle}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <Link
                  href={isAuthenticated ? dashboardHref : '/register'}
                  className="inline-flex items-center justify-center gap-2 rounded-[12px] bg-[var(--brand-primary)] px-6 py-3.5 text-base font-semibold text-white min-h-[50px] hover:bg-[var(--brand-primary-hover)] shadow-[var(--shadow-2)] transition-all"
                >
                  <span>{isAuthenticated ? L.navOpenSpace : L.heroPrimaryCta}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                {!isAuthenticated && (
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-3.5 text-base font-semibold text-[var(--text-primary)] min-h-[50px] hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    {L.heroSecondaryCta}
                  </Link>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                {[L.heroCheck1, L.heroCheck2, L.heroCheck3].map((chk) => (
                  <div
                    key={chk}
                    className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                    <span>{chk.trim()}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Hero Photographic Frame + Floating Glass Status Badges */}
            <div className="lg:col-span-6">
              <div className="relative rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:p-3 shadow-[var(--shadow-3)]">
                <div className="relative overflow-hidden rounded-[18px] aspect-[16/10] bg-[var(--bg-sand)]">
                  <img
                    src="/images/hero-farm.jpg"
                    alt={L.heroTitle}
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />

                  {/* Bottom Overlay Glass KPI Bar inside Hero Photo */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-3 sm:left-3 sm:right-3 grid grid-cols-3 gap-1.5 sm:gap-3">
                    <div className="rounded-[10px] sm:rounded-[12px] bg-white/94 dark:bg-[#15221C]/94 backdrop-blur-md p-2 sm:p-3 border border-white/40 shadow-sm min-w-0">
                      <p className="text-[9px] sm:text-[11px] font-medium text-[var(--text-muted)] truncate">
                        {L.heroFloatKpi1Label}
                      </p>
                      <p className="text-xs sm:text-lg font-extrabold text-[var(--brand-primary)] mt-0.5 truncate">
                        {L.heroFloatKpi1Val}
                      </p>
                    </div>
                    <div className="rounded-[10px] sm:rounded-[12px] bg-white/94 dark:bg-[#15221C]/94 backdrop-blur-md p-2 sm:p-3 border border-white/40 shadow-sm min-w-0">
                      <p className="text-[9px] sm:text-[11px] font-medium text-[var(--text-muted)] truncate">
                        {L.heroFloatKpi2Label}
                      </p>
                      <p className="text-xs sm:text-lg font-extrabold text-[var(--brand-forest)] mt-0.5 truncate">
                        {L.heroFloatKpi2Val}
                      </p>
                    </div>
                    <div className="rounded-[10px] sm:rounded-[12px] bg-white/94 dark:bg-[#15221C]/94 backdrop-blur-md p-2 sm:p-3 border border-white/40 shadow-sm min-w-0">
                      <p className="text-[9px] sm:text-[11px] font-medium text-[var(--text-muted)] truncate">
                        {L.heroFloatKpi3Label}
                      </p>
                      <p className="text-xs sm:text-lg font-extrabold text-[var(--text-primary)] mt-0.5 truncate">
                        {L.heroFloatKpi3Val}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TRUST & METRICS BAR */}
        <section className="py-8 sm:py-10 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {[
              { icon: Layers, val: L.metrics.m1Val, label: L.metrics.m1Label },
              { icon: Smartphone, val: L.metrics.m2Val, label: L.metrics.m2Label },
              { icon: Building2, val: L.metrics.m3Val, label: L.metrics.m3Label },
              { icon: Wallet, val: L.metrics.m4Val, label: L.metrics.m4Label },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.val}
                  className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:p-5 flex items-start gap-3.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-[var(--status-success-bg)] text-[var(--brand-forest)] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-lg font-extrabold text-[var(--brand-forest)]">{m.val}</p>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{m.label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* HOW IT WORKS: 3-STEP GUIDED UNIVERSE ARCHITECT */}
        <section id="comment-ca-marche" className="py-12 sm:py-18 max-w-7xl mx-auto px-4 sm:px-8 space-y-8">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
              <Sparkles className="w-3.5 h-3.5" />
              {L.howItWorksBadge}
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {L.howItWorksTitle}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
              {L.howItWorksSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                badge: L.howSteps.s1Badge,
                title: L.howSteps.s1Title,
                desc: L.howSteps.s1Desc,
                icon: Globe,
              },
              {
                badge: L.howSteps.s2Badge,
                title: L.howSteps.s2Title,
                desc: L.howSteps.s2Desc,
                icon: Building2,
              },
              {
                badge: L.howSteps.s3Badge,
                title: L.howSteps.s3Title,
                desc: L.howSteps.s3Desc,
                icon: Users,
              },
            ].map((st, idx) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.badge}
                  className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-1)] flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center rounded-full bg-[var(--bg-sand)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                        {st.badge}
                      </span>
                      <span className="w-9 h-9 rounded-xl bg-[var(--status-success-bg)] text-[var(--brand-primary)] flex items-center justify-center font-bold text-sm">
                        <Icon className="w-4 h-4" />
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[var(--text-primary)]">{st.title}</h3>
                    <p className="text-sm text-[var(--text-muted)] leading-relaxed">{st.desc}</p>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-semibold text-[var(--brand-primary)]">
                    <span>
                      {idx === 0
                        ? 'Porcs • Volailles • Bovins • Ovins • Caprins • Poissons'
                        : idx === 1
                          ? 'Plan illustré + Infirmerie + Vaccins J-3/J0'
                          : 'Pseudo + Mot de passe (sans e-mail)'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3 ALTERNATING PHOTOGRAPHIC FEATURE SPOTLIGHTS */}
        <section id="fonctionnalites" className="py-12 sm:py-16 bg-[var(--bg-surface)] border-y border-[var(--border-subtle)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-16 sm:space-y-20">
            {/* Spotlight 1: Animal Health & Age Vaccines */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6">
                <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 shadow-[var(--shadow-2)]">
                  <div className="overflow-hidden rounded-[16px] aspect-[4/3] bg-[var(--bg-sand)]">
                    <img
                      src="/images/livestock-care.jpg"
                      alt={L.spotlights.sp1Title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
              <div className="lg:col-span-6 space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                  <HeartPulse className="w-3.5 h-3.5" />
                  {L.spotlights.sp1Badge}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] leading-tight">
                  {L.spotlights.sp1Title}
                </h2>
                <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
                  {L.spotlights.sp1Desc}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {[L.spotlights.sp1Point1, L.spotlights.sp1Point2, L.spotlights.sp1Point3].map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm font-medium text-[var(--text-primary)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Spotlight 2: Field Worker Mobile App & QR Code */}
            <div id="terrain-mobile" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 lg:order-2">
                <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 shadow-[var(--shadow-2)]">
                  <div className="overflow-hidden rounded-[16px] aspect-[4/3] bg-[var(--bg-sand)]">
                    <img
                      src="/images/worker-mobile-qr.jpg?v=2"
                      alt={L.spotlights.sp2Title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
              <div className="lg:col-span-6 lg:order-1 space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-sand)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                  <QrCode className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                  {L.spotlights.sp2Badge}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] leading-tight">
                  {L.spotlights.sp2Title}
                </h2>
                <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
                  {L.spotlights.sp2Desc}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {[L.spotlights.sp2Point1, L.spotlights.sp2Point2, L.spotlights.sp2Point3].map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm font-medium text-[var(--text-primary)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Spotlight 3: Illustrated Blueprint & True Profitability */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6">
                <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 shadow-[var(--shadow-2)]">
                  <div className="overflow-hidden rounded-[16px] aspect-[16/10] bg-[var(--bg-sand)]">
                    <img
                      src="/images/farm-panorama.jpg"
                      alt={L.spotlights.sp3Title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
              <div className="lg:col-span-6 space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                  <Wallet className="w-3.5 h-3.5" />
                  {L.spotlights.sp3Badge}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] leading-tight">
                  {L.spotlights.sp3Title}
                </h2>
                <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
                  {L.spotlights.sp3Desc}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {[L.spotlights.sp3Point1, L.spotlights.sp3Point2, L.spotlights.sp3Point3].map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm font-medium text-[var(--text-primary)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 6 SPECIES UNIVERSES SHOWCASE */}
        <section id="especes" className="py-12 sm:py-18 max-w-7xl mx-auto px-4 sm:px-8 space-y-8">
          <div className="max-w-3xl space-y-2.5">
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {L.speciesSectionTitle}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-muted)]">
              {L.speciesSectionSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {speciesShowcase.map((sp) => (
              <Link
                key={sp.code}
                href={`/register?species=${sp.code}`}
                className="group rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-1)] hover:border-[var(--brand-primary)] hover:shadow-[var(--shadow-2)] transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <SpeciesIcon species={sp.code} withBadge className="w-7 h-7" />
                      <h3 className="text-lg font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                        {sp.name}
                      </h3>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-[11px] font-semibold text-[var(--brand-forest)] leading-relaxed">
                    {sp.stages}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">{sp.highlight}</p>
                </div>

                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-bold text-[var(--brand-primary)]">
                  <span>{L.speciesStartCta}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* OWNER VS FIELD WORKER DUAL INTERFACE COMPARISON */}
        <section className="py-12 sm:py-16 bg-[var(--bg-subtle)] border-t border-[var(--border-subtle)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-8">
            <div className="max-w-3xl space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
                {L.dualRoleTitle}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-muted)]">{L.dualRoleSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Owner Card */}
              <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-1)] space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {L.ownerCardBadge}
                </span>
                <h3 className="text-xl font-bold text-[var(--text-primary)]">{L.ownerCardTitle}</h3>
                <ul className="space-y-2.5">
                  {L.ownerCardPoints.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm text-[var(--text-muted)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Field Worker Card */}
              <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-1)] space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-sand)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                  {L.workerCardBadge}
                </span>
                <h3 className="text-xl font-bold text-[var(--text-primary)]">{L.workerCardTitle}</h3>
                <ul className="space-y-2.5">
                  {L.workerCardPoints.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm text-[var(--text-muted)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--brand-primary)] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* FINAL CTA BANNER */}
        <section className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-8">
          <div className="rounded-[24px] bg-[#174B3A] text-white p-6 sm:p-10 lg:p-12 shadow-[var(--shadow-3)] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {L.ctaBannerTitle}
              </h2>
              <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                {L.ctaBannerSubtitle}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 w-full lg:w-auto shrink-0">
              <Link
                href="/register"
                className="inline-flex items-center justify-center gap-2 rounded-[12px] bg-white px-6 py-3.5 text-sm sm:text-base font-bold text-[#174B3A] min-h-[48px] hover:bg-[#F8F7F2] transition-colors"
              >
                <span>{L.ctaBannerPrimary}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-[12px] border border-white/30 bg-white/10 px-5 py-3.5 text-sm sm:text-base font-semibold text-white min-h-[48px] hover:bg-white/20 transition-colors"
              >
                {L.ctaBannerSecondary}
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* PROFESSIONAL FOOTER */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <FermaOneLogo />
            <p className="text-xs text-[var(--text-muted)]">{L.footerTagline}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{L.footerSecurity}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-muted)]">
            <Link href="/legal/terms" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Conditions d’utilisation' : 'Terms'}
            </Link>
            <span>•</span>
            <Link href="/legal/privacy" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Confidentialité' : 'Privacy'}
            </Link>
            <span>•</span>
            <button
              type="button"
              onClick={() => void setLocale('fr')}
              className={`cursor-pointer ${locale === 'fr' ? 'font-bold text-[var(--brand-primary)] underline' : 'hover:text-[var(--text-primary)]'}`}
            >
              Français
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => void setLocale('en')}
              className={`cursor-pointer ${locale === 'en' ? 'font-bold text-[var(--brand-primary)] underline' : 'hover:text-[var(--text-primary)]'}`}
            >
              English
            </button>
            <span>•</span>
            <span>© {new Date().getFullYear()} FermaOne. {L.footerRights}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
