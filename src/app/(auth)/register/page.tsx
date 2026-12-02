'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { Button, Card, Field, Input, Select } from '@/components/ui/primitives';
import { CountrySelect } from '@/components/ui/CountrySelect';
import { UniverseCreationLoader } from '@/components/ui/UniverseCreationLoader';
import { useFerma } from '@/components/providers/FermaProvider';
import { getCountryByCode, WORLD_CURRENCIES, type CountryOption } from '@/lib/geo/countries';

function RegisterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedSpecies = searchParams.get('species') || '';
  const { dict, locale, setLocale, refreshSession } = useFerma();
  const W = dict.onboardingWizard;

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [farmName, setFarmName] = useState('');
  const [country, setCountry] = useState('CI');
  const [currency, setCurrency] = useState('XOF');
  const [timezone, setTimezone] = useState('Africa/Abidjan');
  const language: 'fr' | 'en' = locale;
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [creationDone, setCreationDone] = useState(false);

  function handleCountryChange(selected: CountryOption) {
    setCountry(selected.code);
    setCurrency(selected.currency);
    setTimezone(selected.timezone);
  }

  function handleLanguageChange(nextLang: 'fr' | 'en') {
    void setLocale(nextLang);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setCreationDone(false);
    setSubmitting(true);
    const minWait = new Promise((resolve) => setTimeout(resolve, 2100));
    try {
      const tz = timezone || getCountryByCode(country)?.timezone || 'Africa/Abidjan';
      const resolvedFarmName =
        farmName.trim() ||
        (language === 'fr' ? `${organizationName} — Site Principal` : `${organizationName} — Main Site`);

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          password,
          organizationName,
          farmName: resolvedFarmName,
          country,
          currency,
          language,
          timezone: tz,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitting(false);
        setError(data.message || (locale === 'fr' ? 'Impossible de créer le compte' : 'Unable to create account'));
        return;
      }

      await Promise.all([refreshSession(), minWait]);
      setCreationDone(true);
      await new Promise((resolve) => setTimeout(resolve, 480));
      const targetUrl = preselectedSpecies
        ? `/onboarding?species=${encodeURIComponent(preselectedSpecies)}`
        : '/onboarding';
      router.push(targetUrl);
    } catch {
      setSubmitting(false);
      setError(locale === 'fr' ? 'Erreur réseau' : 'Network error');
    }
  }

  const countryMeta = getCountryByCode(country);
  const countryLabel = countryMeta ? (locale === 'fr' ? countryMeta.nameFr : countryMeta.nameEn) : country;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center p-4 sm:p-6 lg:p-10">
      <UniverseCreationLoader
        open={submitting}
        finished={creationDone}
        locale={locale}
        titleFr="Création de votre espace FermaOne..."
        titleEn="Creating your FermaOne workspace..."
        subtitleFr={`Nous préparons votre exploitation « ${organizationName || 'FermaOne'} » (${countryLabel} • ${currency}).`}
        subtitleEn={`Preparing your farm workspace "${organizationName || 'FermaOne'}" (${countryLabel} • ${currency}).`}
        steps={[
          {
            labelFr: 'Sécurisation de votre compte propriétaire & isolation des données',
            labelEn: 'Securing your owner account & tenant isolation',
          },
          {
            labelFr: `Initialisation du site « ${farmName || organizationName || 'Site Principal'} » (${currency})`,
            labelEn: `Initializing site "${farmName || organizationName || 'Main Site'}" (${currency})`,
          },
          {
            labelFr: 'Préparation des 6 espèces, magasins de stock & facturation PDF',
            labelEn: 'Preparing 6 species, warehouses & PDF invoice settings',
          },
          {
            labelFr: 'Ouverture de l’Architecte d’univers guidé',
            labelEn: 'Opening your guided Universe Architect',
          },
        ]}
      />

      <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
        {/* Left Visual & 3-Step Journey Column */}
        <div className="lg:col-span-5 rounded-[24px] overflow-hidden border border-[var(--border-subtle)] bg-[#174B3A] text-white flex flex-col justify-between relative shadow-[var(--shadow-3)]">
          <div className="relative h-44 sm:h-56 lg:h-64 overflow-hidden">
            <img src="/images/hero-farm.jpg" alt="FermaOne" className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#174B3A] via-[#174B3A]/35 to-black/25" />
            <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
              <Link
                href="/?site=1"
                className="inline-flex items-center rounded-xl bg-white/95 px-3 py-1.5 shadow-sm"
              >
                <FermaOneLogo />
              </Link>
              <span className="inline-flex items-center gap-1 rounded-full bg-black/45 backdrop-blur-xs px-3 py-1 text-[11px] font-semibold text-white">
                <Sparkles className="w-3 h-3 text-[#8FAF96]" />
                FR / EN
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-7 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">{W.registerJourneyTitle}</h2>
              <div className="space-y-3 pt-1">
                {[W.registerJourneyStep1, W.registerJourneyStep2, W.registerJourneyStep3].map((st, idx) => (
                  <div
                    key={st}
                    className={`rounded-xl p-3 border text-xs sm:text-sm font-medium flex items-start gap-2.5 ${
                      idx === 0
                        ? 'bg-white/15 border-white/30 text-white'
                        : 'bg-white/5 border-white/10 text-white/85'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#8FAF96] shrink-0 mt-0.5" />
                    <span>{st}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-white/15 flex items-center gap-2 text-xs text-white/80">
              <ShieldCheck className="w-4 h-4 text-[#8FAF96] shrink-0" />
              <span>{dict.landing.footerSecurity}</span>
            </div>
          </div>
        </div>

        {/* Right Registration Form Card */}
        <div className="lg:col-span-7 flex flex-col justify-center">
          <Card className="p-6 sm:p-8 space-y-5 shadow-[var(--shadow-2)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)]">
                  {dict.auth.registerTitle}
                </h1>
                <p className="text-sm text-[var(--text-muted)] mt-1">{dict.auth.registerSubtitle}</p>
              </div>
              <div className="inline-flex items-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-xs font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => handleLanguageChange('fr')}
                  className={`px-2.5 py-1 rounded-[8px] cursor-pointer ${
                    locale === 'fr' ? 'bg-[var(--brand-forest)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  FR
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageChange('en')}
                  className={`px-2.5 py-1 rounded-[8px] cursor-pointer ${
                    locale === 'en' ? 'bg-[var(--brand-forest)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-[10px] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] px-3.5 py-2.5 text-sm font-medium">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-4">
              <Field label={dict.auth.fullName} required>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={locale === 'fr' ? 'Ex : Kouadio Jean-Marc' : 'e.g. Jean-Marc Kouadio'}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={dict.auth.email} required>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contact@maferme.com"
                  />
                </Field>
                <Field
                  label={dict.auth.password}
                  required
                  hint={locale === 'fr' ? 'Min. 8 caractères' : 'Min. 8 characters'}
                >
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? W.hidePassword : W.showPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={dict.auth.organizationName} required>
                  <Input
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder={locale === 'fr' ? 'Ex : Ferme des Collines' : 'e.g. Green Hills Farm'}
                  />
                </Field>
                <Field label={dict.auth.farmName} required>
                  <Input
                    required
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    placeholder={locale === 'fr' ? 'Ex : Site Principal' : 'e.g. Main Site'}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="block space-y-1.5">
                  <span className="block text-sm font-medium text-[var(--text-primary)]">
                    {dict.onboarding.country}
                  </span>
                  <CountrySelect value={country} onChange={handleCountryChange} locale={locale} />
                </div>
                <Field label={dict.onboarding.currency}>
                  <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {WORLD_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {locale === 'fr' ? c.labelFr : c.labelEn}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={dict.common.language}>
                  <Select value={language} onChange={(e) => handleLanguageChange(e.target.value as 'fr' | 'en')}>
                    <option value="fr">Français</option>
                    <option value="en">English</option>
                  </Select>
                </Field>
              </div>

              <Button type="submit" disabled={submitting} className="w-full py-3 text-base">
                {submitting ? dict.common.loading : dict.auth.createAccount}
              </Button>
            </form>

            <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-subtle)]">
              <Link href="/?site=1" className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                ← {dict.common.appName}
              </Link>
              <Link href="/login" className="text-[var(--brand-primary)] font-semibold hover:underline">
                {dict.auth.backToLogin}
              </Link>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[var(--text-muted)]">
              <Link href="/legal/terms" className="hover:text-[var(--text-primary)] hover:underline">
                {locale === 'fr' ? 'Conditions d’utilisation' : 'Terms of Service'}
              </Link>
              <span>•</span>
              <Link href="/legal/privacy" className="hover:text-[var(--text-primary)] hover:underline">
                {locale === 'fr' ? 'Politique de confidentialité' : 'Privacy Policy'}
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--bg-canvas)]" />}>
      <RegisterContent />
    </Suspense>
  );
}
