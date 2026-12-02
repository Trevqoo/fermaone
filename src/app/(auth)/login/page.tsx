'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { Button, Card, Field, Input } from '@/components/ui/primitives';
import { useFerma } from '@/components/providers/FermaProvider';

const DEMO_EMAIL_ROLES = [
  { email: 'owner@soleildor.demo', label: 'Propriétaire (Soleil d’Or)' },
  { email: 'koffi.porcs', label: 'Employé Porcs (pseudo: koffi.porcs)' },
  { email: 'awa.volailles', label: 'Employée Volailles (awa.volailles)' },
  { email: 'vet@soleildor.demo', label: 'Vétérinaire' },
  { email: 'finance@soleildor.demo', label: 'Finance / Comptabilité' },
  { email: 'owner@horizonvert.demo', label: 'Tenant B (Horizon Vert)' },
];

export default function LoginPage() {
  const router = useRouter();
  const { dict, locale, setLocale, refreshSession } = useFerma();
  const W = dict.onboardingWizard;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, ...(mfaStep ? { totpCode } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || (locale === 'fr' ? 'Erreur de connexion' : 'Sign-in error'));
        return;
      }
      if (data.mfaRequired) {
        setMfaStep(true);
        return;
      }
      await refreshSession();
      if (data.roleCode === 'employee') {
        router.push('/worker/tasks');
      } else {
        router.push('/dashboard');
      }
    } catch {
      setError(locale === 'fr' ? 'Erreur réseau' : 'Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
        {/* Left Editorial Panel */}
        <div className="lg:col-span-5 rounded-[24px] overflow-hidden border border-[var(--border-subtle)] bg-[#174B3A] text-white flex flex-col justify-between shadow-[var(--shadow-3)]">
          <div className="relative h-44 sm:h-52 lg:h-60 overflow-hidden">
            <img
              src="/images/worker-mobile-qr.jpg?v=2"
              alt="FermaOne"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#174B3A] via-[#174B3A]/35 to-black/20" />
            <div className="absolute top-4 left-4">
              <Link
                href="/?site=1"
                className="inline-flex items-center rounded-xl bg-white/95 px-3 py-1.5 shadow-sm"
              >
                <FermaOneLogo />
              </Link>
            </div>
          </div>

          <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-xl font-extrabold leading-snug">{W.loginDualAccessTitle}</h2>
              <div className="space-y-2.5 text-xs sm:text-sm">
                <div className="rounded-xl bg-white/12 border border-white/20 p-3 flex items-start gap-2.5">
                  <UserCheck className="w-4 h-4 text-[#8FAF96] shrink-0 mt-0.5" />
                  <span>{W.loginOwnerHint}</span>
                </div>
                <div className="rounded-xl bg-white/12 border border-white/20 p-3 flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-[#8FAF96] shrink-0 mt-0.5" />
                  <span>{W.loginWorkerHint}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/15 flex items-center gap-2 text-xs text-white/80">
              <ShieldCheck className="w-4 h-4 text-[#8FAF96] shrink-0" />
              <span>{dict.landing.footerSecurity}</span>
            </div>
          </div>
        </div>

        {/* Right Login Form Column */}
        <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
          <Card className="p-6 sm:p-8 space-y-5 shadow-[var(--shadow-2)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)]">
                  {dict.auth.loginTitle}
                </h1>
                <p className="text-sm text-[var(--text-muted)] mt-1">{dict.auth.loginSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => void setLocale(locale === 'fr' ? 'en' : 'fr')}
                className="min-h-[38px] px-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
              >
                {locale === 'fr' ? 'EN' : 'FR'}
              </button>
            </div>

            {error && (
              <div className="rounded-[10px] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] px-3.5 py-2.5 text-sm font-medium">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-4">
              <Field label={dict.auth.emailOrUsername} required>
                <Input
                  type="text"
                  data-testid="login-identifier"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nom@ferme.com ou koffi.porcs"
                  autoComplete="username"
                />
              </Field>

              <Field label={dict.auth.password} required>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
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

              {mfaStep && (
                <Field label={dict.auth.totpCode} hint={dict.auth.mfaRequiredMsg} required>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                  />
                </Field>
              )}

              <Button type="submit" disabled={submitting} className="w-full py-3 text-base">
                {submitting ? dict.common.loading : dict.auth.signIn}
              </Button>
            </form>

            <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-subtle)]">
              <Link href="/forgot-password" className="text-[var(--brand-primary)] hover:underline">
                {dict.auth.forgotPassword}
              </Link>
              <Link href="/register" className="font-semibold text-[var(--brand-primary)] hover:underline">
                {dict.auth.createAccount}
              </Link>
            </div>
          </Card>

          {process.env.NODE_ENV !== 'production' && (
            <Card className="p-4 space-y-2.5 bg-[var(--bg-subtle)]">
              <p className="text-xs font-semibold text-[var(--text-primary)]">{dict.auth.demoAccountsTitle}</p>
              <p className="text-[11px] text-[var(--text-muted)]">{dict.auth.demoAccountsHint}</p>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_EMAIL_ROLES.map((item) => (
                  <button
                    key={item.email}
                    type="button"
                    onClick={() => setEmail(item.email)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--bg-sand)] cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </Card>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[var(--text-muted)] pt-1">
            <Link href="/legal/terms" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Conditions d’utilisation' : 'Terms of Service'}
            </Link>
            <span>•</span>
            <Link href="/legal/privacy" className="hover:text-[var(--text-primary)] hover:underline">
              {locale === 'fr' ? 'Confidentialité' : 'Privacy Policy'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
