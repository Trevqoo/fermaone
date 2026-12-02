'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckSquare,
  Compass,
  Map as MapIcon,
  PawPrint,
  QrCode,
  ShieldAlert,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useFerma } from '@/components/providers/FermaProvider';
import { Button, Modal } from '@/components/ui/primitives';

export function HelpGuideModal({
  open,
  onOpenChange,
  mode = 'owner',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: 'owner' | 'employee';
}) {
  const { dict } = useFerma();
  const [tab, setTab] = useState<'workflow' | 'glossary'>('workflow');
  const g = dict.guide;

  if (mode === 'employee') {
    const workerCards = [
      {
        icon: CheckSquare,
        tone: 'text-[var(--brand-primary)] bg-[var(--status-success-bg)]',
        title: g.workerSteps.w1Title,
        desc: g.workerSteps.w1Desc,
        href: '/worker/tasks',
      },
      {
        icon: PawPrint,
        tone: 'text-[var(--brand-forest)] bg-[var(--bg-sand)]',
        title: g.workerSteps.w2Title,
        desc: g.workerSteps.w2Desc,
        href: '/worker/animals',
      },
      {
        icon: QrCode,
        tone: 'text-[var(--brand-primary)] bg-[var(--status-success-bg)]',
        title: g.workerSteps.w3Title,
        desc: g.workerSteps.w3Desc,
        href: '/worker/scanner',
      },
      {
        icon: ShieldAlert,
        tone: 'text-[var(--status-danger-text)] bg-[var(--status-danger-bg)]',
        title: g.workerSteps.w4Title,
        desc: g.workerSteps.w4Desc,
        href: '/worker/report',
      },
    ];

    return (
      <Modal open={open} onOpenChange={onOpenChange} title={g.workerHelpTitle} description={g.workerHelpSubtitle}>
        <div className="space-y-3">
          {workerCards.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.href}
                href={c.href}
                onClick={() => onOpenChange(false)}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <span className={`h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0 ${c.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-[var(--text-primary)]">{c.title}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">{c.desc}</p>
                </div>
              </Link>
            );
          })}
          <div className="flex justify-end pt-1">
            <Button type="button" onClick={() => onOpenChange(false)}>
              {dict.common.close}
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  const workflowSteps = [
    {
      icon: MapIcon,
      title: g.workflowSteps.s1Title,
      desc: g.workflowSteps.s1Desc,
      cta: g.workflowSteps.s1Cta,
      href: '/farm-map',
      accent: 'bg-[var(--status-success-bg)] text-[var(--brand-primary)]',
    },
    {
      icon: Sparkles,
      title: g.workflowSteps.s2Title,
      desc: g.workflowSteps.s2Desc,
      cta: g.workflowSteps.s2Cta,
      href: '/programs',
      accent: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
    },
    {
      icon: Users,
      title: g.workflowSteps.s3Title,
      desc: g.workflowSteps.s3Desc,
      cta: g.workflowSteps.s3Cta,
      href: '/settings',
      accent: 'bg-[var(--bg-sand)] text-[var(--brand-forest)]',
    },
    {
      icon: Wallet,
      title: g.workflowSteps.s4Title,
      desc: g.workflowSteps.s4Desc,
      cta: g.workflowSteps.s4Cta,
      href: '/finance',
      accent: 'bg-[var(--status-success-bg)] text-[var(--brand-forest)]',
    },
  ];

  const glossaryItems = [
    { term: g.glossary.lotTerm, def: g.glossary.lotDef },
    { term: g.glossary.phaseTerm, def: g.glossary.phaseDef },
    { term: g.glossary.gmqTerm, def: g.glossary.gmqDef },
    { term: g.glossary.icTerm, def: g.glossary.icDef },
    { term: g.glossary.withdrawalTerm, def: g.glossary.withdrawalDef },
    { term: g.glossary.quarantineTerm, def: g.glossary.quarantineDef },
  ];

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={g.helpTitle} description={g.helpSubtitle}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-canvas)] p-1 border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setTab('workflow')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'workflow'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{g.workflowTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('glossary')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'glossary'
                ? 'bg-[var(--brand-primary)] text-white'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{g.glossaryTab}</span>
          </button>
        </div>

        {tab === 'workflow' ? (
          <div className="space-y-2.5">
            {workflowSteps.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.href}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex items-start gap-3"
                >
                  <span className={`h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0 ${s.accent}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-bold text-sm text-[var(--text-primary)]">{s.title}</p>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{s.desc}</p>
                    <Link
                      href={s.href}
                      onClick={() => onOpenChange(false)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline pt-0.5"
                    >
                      {s.cta} <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {glossaryItems.map((item) => (
              <div
                key={item.term}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1"
              >
                <p className="font-bold text-xs text-[var(--brand-forest)]">{item.term}</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{item.def}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Button type="button" onClick={() => onOpenChange(false)}>
            {dict.common.close}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
