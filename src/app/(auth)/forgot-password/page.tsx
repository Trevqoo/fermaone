'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { Button, Card, Field, Input } from '@/components/ui/primitives';
import { useFerma } from '@/components/providers/FermaProvider';

function ForgotPasswordContent() {
  const { dict, locale } = useFerma();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token')?.trim() || '';
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>(initialToken ? 'confirm' : 'request');
  const [msg, setMsg] = useState(
    initialToken
      ? locale === 'fr'
        ? 'Lien de réinitialisation détecté. Choisissez votre nouveau mot de passe.'
        : 'Reset link detected. Choose your new password below.'
      : '',
  );
  const [err, setErr] = useState('');

  async function onRequest(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/auth/password-reset/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.message || 'Erreur');
      return;
    }
    if (data.devToken) {
      setToken(data.devToken);
      setMsg(
        locale === 'fr'
          ? 'Jeton local généré (développement). Choisissez votre nouveau mot de passe.'
          : 'Local token generated (development). Choose your new password.',
      );
    } else if (data.emailSent) {
      setMsg(
        locale === 'fr'
          ? 'Si ce compte existe, un e-mail de réinitialisation vient de vous être envoyé.'
          : 'If this account exists, a password reset email has just been sent.',
      );
    } else {
      setMsg(
        locale === 'fr'
          ? 'Si ce compte existe, une demande de réinitialisation a été préparée.'
          : 'If this account exists, a password reset request has been prepared.',
      );
    }
    setStep('confirm');
  }

  async function onConfirm(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/auth/password-reset/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.message || 'Erreur');
      return;
    }
    setStep('done');
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-5">
        <Link href="/?site=1">
          <FermaOneLogo />
        </Link>
        <Card className="p-6 space-y-4">
          <h1 className="text-xl font-bold">{dict.auth.resetPasswordTitle}</h1>
          {err && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{err}</div>}
          {msg && <div className="rounded-lg bg-[var(--status-success-bg)] text-[var(--status-success-text)] p-3 text-sm">{msg}</div>}

          {step === 'request' && (
            <form onSubmit={onRequest} className="space-y-4">
              <Field label={dict.auth.email} required>
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full">{dict.auth.sendResetLink}</Button>
            </form>
          )}

          {step === 'confirm' && (
            <form onSubmit={onConfirm} className="space-y-4">
              <Field label="Jeton / Token" required>
                <Input required value={token} onChange={(e) => setToken(e.target.value)} />
              </Field>
              <Field label={dict.auth.newPassword} required>
                <Input type="password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full">{dict.auth.confirmReset}</Button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-3">
              <p className="text-sm">
                {locale === 'fr' ? 'Mot de passe mis à jour avec succès.' : 'Password updated successfully.'}
              </p>
              <Link href="/login" className="inline-block text-sm font-semibold text-[var(--brand-primary)] hover:underline">
                {dict.auth.backToLogin}
              </Link>
            </div>
          )}

          <p className="text-xs pt-2">
            <Link href="/login" className="text-[var(--brand-primary)] hover:underline">
              {dict.auth.backToLogin}
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--bg-canvas)]" />}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
