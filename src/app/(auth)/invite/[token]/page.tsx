'use client';

import React, { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FermaOneLogo } from '@/components/brand/FermaOneLogo';
import { Button, Card, Field, Input } from '@/components/ui/primitives';
import { useFerma } from '@/components/providers/FermaProvider';

export default function InviteAcceptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const { dict, locale, refreshSession } = useFerma();
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/team/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, password, locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Lien invalide');
        return;
      }
      await refreshSession();
      router.push('/worker/tasks');
    } catch {
      setError('Erreur réseau');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-5">
        <FermaOneLogo />
        <Card className="p-6 space-y-4">
          <h1 className="text-xl font-bold">{dict.auth.inviteTitle}</h1>
          {error && <div className="rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3 text-sm">{error}</div>}
          <form onSubmit={onSubmit} className="space-y-4">
            <Field label={dict.auth.fullName} required>
              <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </Field>
            <Field label={dict.auth.password} required>
              <Input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? dict.common.loading : dict.auth.acceptInvite}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
