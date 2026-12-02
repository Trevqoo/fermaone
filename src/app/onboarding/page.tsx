'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  HeartPulse,
  Layers,
  Plus,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  Wheat,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useFerma } from '@/components/providers/FermaProvider';
import { Button, Card, Field, Input, Select } from '@/components/ui/primitives';
import { CountrySelect } from '@/components/ui/CountrySelect';
import { UniverseCreationLoader } from '@/components/ui/UniverseCreationLoader';
import { SpeciesIcon } from '@/components/icons/SpeciesIcon';
import { WORLD_CURRENCIES } from '@/lib/geo/countries';

interface BuildingDraft {
  id: string;
  name: string;
  speciesCode: string;
  capacity: number;
}

const SPECIES_CATALOG_META: Array<{
  code: string;
  fr: string;
  en: string;
  defaultBuildingFr: string;
  defaultBuildingEn: string;
  defaultCapacity: number;
  defaultLotFr: string;
  defaultLotEn: string;
  defaultCount: number;
  defaultAgeDays: number;
  defaultFeedFr: string;
  defaultFeedEn: string;
  defaultDailyKg: number;
  defaultInitialStockKg: number;
  stages: Array<{ min: number; max: number | null; fr: string; en: string }>;
}> = [
  {
    code: 'pig',
    fr: 'Porcs',
    en: 'Pigs',
    defaultBuildingFr: 'Porcherie A',
    defaultBuildingEn: 'Pig House A',
    defaultCapacity: 150,
    defaultLotFr: 'Porcs Lot 1',
    defaultLotEn: 'Pigs Lot 1',
    defaultCount: 50,
    defaultAgeDays: 35,
    defaultFeedFr: 'Aliment Porc Croissance',
    defaultFeedEn: 'Pig Grower Feed',
    defaultDailyKg: 1.5,
    defaultInitialStockKg: 500,
    stages: [
      { min: 0, max: 28, fr: 'Naissance / Allaitement', en: 'Newborn / Suckling' },
      { min: 28, max: 70, fr: 'Post-sevrage', en: 'Post-weaning' },
      { min: 70, max: 120, fr: 'Croissance', en: 'Growth' },
      { min: 120, max: 175, fr: 'Finition', en: 'Finishing' },
      { min: 175, max: null, fr: 'Reproduction / Adulte', en: 'Breeding / Adult' },
    ],
  },
  {
    code: 'poultry',
    fr: 'Volailles',
    en: 'Poultry',
    defaultBuildingFr: 'Poulailler A',
    defaultBuildingEn: 'Poultry House A',
    defaultCapacity: 300,
    defaultLotFr: 'Volailles Lot 1',
    defaultLotEn: 'Poultry Flock 1',
    defaultCount: 200,
    defaultAgeDays: 10,
    defaultFeedFr: 'Aliment Volaille Démarrage',
    defaultFeedEn: 'Poultry Starter Feed',
    defaultDailyKg: 0.08,
    defaultInitialStockKg: 300,
    stages: [
      { min: 0, max: 14, fr: 'Démarrage / Poussinière', en: 'Brooding' },
      { min: 14, max: 35, fr: 'Croissance', en: 'Grower' },
      { min: 35, max: null, fr: 'Finition / Ponte', en: 'Finisher / Laying' },
    ],
  },
  {
    code: 'cattle',
    fr: 'Bovins',
    en: 'Cattle',
    defaultBuildingFr: 'Étable Bovins A',
    defaultBuildingEn: 'Cattle Barn A',
    defaultCapacity: 60,
    defaultLotFr: 'Bovins Lot 1',
    defaultLotEn: 'Cattle Herd 1',
    defaultCount: 20,
    defaultAgeDays: 240,
    defaultFeedFr: 'Concentré & Fourrage Bovin',
    defaultFeedEn: 'Cattle Concentrate & Forage',
    defaultDailyKg: 4.5,
    defaultInitialStockKg: 1000,
    stages: [
      { min: 0, max: 180, fr: 'Veau', en: 'Calf' },
      { min: 180, max: 540, fr: 'Croissance / Génisse', en: 'Grower / Heifer' },
      { min: 540, max: null, fr: 'Production adulte', en: 'Adult Production' },
    ],
  },
  {
    code: 'sheep',
    fr: 'Moutons',
    en: 'Sheep',
    defaultBuildingFr: 'Bergerie A',
    defaultBuildingEn: 'Sheep Barn A',
    defaultCapacity: 100,
    defaultLotFr: 'Ovins Lot 1',
    defaultLotEn: 'Sheep Flock 1',
    defaultCount: 40,
    defaultAgeDays: 60,
    defaultFeedFr: 'Aliment Ovin Croissance',
    defaultFeedEn: 'Sheep Grower Feed',
    defaultDailyKg: 0.8,
    defaultInitialStockKg: 400,
    stages: [
      { min: 0, max: 90, fr: 'Agneau', en: 'Lamb' },
      { min: 90, max: null, fr: 'Engraissement', en: 'Fattening' },
    ],
  },
  {
    code: 'goat',
    fr: 'Chèvres',
    en: 'Goats',
    defaultBuildingFr: 'Chèvrerie A',
    defaultBuildingEn: 'Goat Barn A',
    defaultCapacity: 100,
    defaultLotFr: 'Caprins Lot 1',
    defaultLotEn: 'Goat Herd 1',
    defaultCount: 35,
    defaultAgeDays: 60,
    defaultFeedFr: 'Aliment Caprin',
    defaultFeedEn: 'Goat Feed',
    defaultDailyKg: 0.7,
    defaultInitialStockKg: 350,
    stages: [
      { min: 0, max: 90, fr: 'Chevreau', en: 'Kid' },
      { min: 90, max: null, fr: 'Adulte', en: 'Adult' },
    ],
  },
  {
    code: 'fish',
    fr: 'Poissons',
    en: 'Fish',
    defaultBuildingFr: 'Bassin Piscicole A',
    defaultBuildingEn: 'Aquaculture Pond A',
    defaultCapacity: 1000,
    defaultLotFr: 'Alevins Bassin 1',
    defaultLotEn: 'Pond 1 Batch',
    defaultCount: 500,
    defaultAgeDays: 20,
    defaultFeedFr: 'Granulés Flottants Pisciculture',
    defaultFeedEn: 'Floating Fish Pellets',
    defaultDailyKg: 0.02,
    defaultInitialStockKg: 200,
    stages: [
      { min: 0, max: 45, fr: 'Alevins', en: 'Fingerlings' },
      { min: 45, max: null, fr: 'Grossissement', en: 'Grow-out' },
    ],
  },
];

function getSpeciesMeta(code: string) {
  return SPECIES_CATALOG_META.find((s) => s.code === code) || SPECIES_CATALOG_META[0];
}

function detectStageLabel(speciesCode: string, ageDays: number, lang: 'fr' | 'en'): string {
  const meta = getSpeciesMeta(speciesCode);
  const found =
    meta.stages.find((st) => ageDays >= st.min && (st.max === null || ageDays <= st.max)) ||
    meta.stages[meta.stages.length - 1];
  return lang === 'fr' ? found.fr : found.en;
}

function OnboardingWizardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySpecies = searchParams.get('species');
  const { session, dict, locale, setLocale, refreshSession } = useFerma();
  const W = dict.onboardingWizard;

  const initialSpecies = useMemo(() => {
    if (querySpecies && SPECIES_CATALOG_META.some((s) => s.code === querySpecies)) {
      return querySpecies;
    }
    return 'pig';
  }, [querySpecies]);

  const initialMeta = getSpeciesMeta(initialSpecies);

  const [step, setStep] = useState(1);
  const [orgNameOverride, setOrgName] = useState<string | null>(null);
  const [farmNameOverride, setFarmName] = useState<string | null>(null);
  const [countryOverride, setCountry] = useState<string | null>(null);
  const [currencyOverride, setCurrency] = useState<string | null>(null);
  const [timezoneOverride, setTimezone] = useState<string | null>(null);

  const orgName = orgNameOverride ?? session?.organization.name ?? '';
  const farmName = farmNameOverride ?? session?.farms[0]?.name ?? '';
  const country = countryOverride ?? session?.organization.country ?? 'CI';
  const currency = currencyOverride ?? session?.organization.currency ?? 'XOF';
  const language: 'fr' | 'en' = locale || session?.user.locale || 'fr';
  const timezone = timezoneOverride ?? session?.organization.timezone ?? 'Africa/Abidjan';

  // Step 2: Multi-species & buildings
  const [selectedSpecies, setSelectedSpecies] = useState<string[]>([initialSpecies]);
  const [buildings, setBuildings] = useState<BuildingDraft[]>([
    {
      id: `bld-${initialSpecies}-1`,
      name: locale === 'fr' ? initialMeta.defaultBuildingFr : initialMeta.defaultBuildingEn,
      speciesCode: initialSpecies,
      capacity: initialMeta.defaultCapacity,
    },
  ]);
  const [includeIsolationZone, setIncludeIsolationZone] = useState(true);
  const [enableStarterVaccinePlan, setEnableStarterVaccinePlan] = useState(true);

  // Step 3: Optional first lot & starter feed program
  const [enableFirstLot, setEnableFirstLot] = useState(true);
  const [lotSpeciesCode, setLotSpeciesCode] = useState(initialSpecies);
  const [lotName, setLotName] = useState(locale === 'fr' ? initialMeta.defaultLotFr : initialMeta.defaultLotEn);
  const [animalCount, setAnimalCount] = useState(initialMeta.defaultCount);
  const [lotAgeDays, setLotAgeDays] = useState(initialMeta.defaultAgeDays);

  const [enableStarterFeed, setEnableStarterFeed] = useState(true);
  const [feedName, setFeedName] = useState(locale === 'fr' ? initialMeta.defaultFeedFr : initialMeta.defaultFeedEn);
  const [dailyFeedKg, setDailyFeedKg] = useState(initialMeta.defaultDailyKg);
  const [initialStockKg, setInitialStockKg] = useState(initialMeta.defaultInitialStockKg);

  // Step 4: Optional first employee (direct username + password)
  const [enableFirstEmployee, setEnableFirstEmployee] = useState(false);
  const [empFullName, setEmpFullName] = useState('');
  const [empUsername, setEmpUsername] = useState('');
  const [empUsernameTouched, setEmpUsernameTouched] = useState(false);
  const [empPassword, setEmpPassword] = useState('');
  const [showEmpPassword, setShowEmpPassword] = useState(false);
  const [empSpeciesCodes, setEmpSpeciesCodes] = useState<string[]>([initialSpecies]);

  const [saving, setSaving] = useState(false);
  const [buildFinished, setBuildFinished] = useState(false);
  const [error, setError] = useState('');
  const [completedEmployeeCreds, setCompletedEmployeeCreds] = useState<{
    fullName: string;
    username: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  function handleLanguageChange(nextLang: 'fr' | 'en') {
    void setLocale(nextLang);
  }

  function toggleSpecies(code: string) {
    setSelectedSpecies((prev) => {
      const exists = prev.includes(code);
      if (exists && prev.length === 1) {
        return prev; // Keep at least 1 species selected
      }
      const next = exists ? prev.filter((c) => c !== code) : [...prev, code];

      if (!exists) {
        const meta = getSpeciesMeta(code);
        setBuildings((bPrev) => {
          if (bPrev.some((b) => b.speciesCode === code)) return bPrev;
          return [
            ...bPrev,
            {
              id: `bld-${code}-${bPrev.length + 1}`,
              name: language === 'fr' ? meta.defaultBuildingFr : meta.defaultBuildingEn,
              speciesCode: code,
              capacity: meta.defaultCapacity,
            },
          ];
        });
        setEmpSpeciesCodes((ePrev) => (ePrev.includes(code) ? ePrev : [...ePrev, code]));
      } else {
        setBuildings((bPrev) => bPrev.filter((b) => b.speciesCode !== code));
        setEmpSpeciesCodes((ePrev) => ePrev.filter((c) => c !== code));
        if (lotSpeciesCode === code && next[0]) {
          applyLotSpeciesDefaults(next[0]);
        }
      }
      return next;
    });
  }

  function applyLotSpeciesDefaults(code: string) {
    const meta = getSpeciesMeta(code);
    setLotSpeciesCode(code);
    setLotName(language === 'fr' ? meta.defaultLotFr : meta.defaultLotEn);
    setAnimalCount(meta.defaultCount);
    setLotAgeDays(meta.defaultAgeDays);
    setFeedName(language === 'fr' ? meta.defaultFeedFr : meta.defaultFeedEn);
    setDailyFeedKg(meta.defaultDailyKg);
    setInitialStockKg(meta.defaultInitialStockKg);
  }

  function addExtraBuilding() {
    const spCode = selectedSpecies[0] || 'pig';
    const meta = getSpeciesMeta(spCode);
    const countForSp = buildings.filter((b) => b.speciesCode === spCode).length + 1;
    const suffix = String.fromCharCode(64 + Math.min(26, countForSp));
    setBuildings((prev) => [
      ...prev,
      {
        id: `bld-${spCode}-${Date.now()}`,
        name:
          language === 'fr'
            ? `${meta.defaultBuildingFr.replace(/\s+[A-Z]$/, '')} ${suffix}`
            : `${meta.defaultBuildingEn.replace(/\s+[A-Z]$/, '')} ${suffix}`,
        speciesCode: spCode,
        capacity: meta.defaultCapacity,
      },
    ]);
  }

  function handleEmpNameChange(val: string) {
    setEmpFullName(val);
    if (!empUsernameTouched) {
      const firstToken = val
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');
      const spSuffix = getSpeciesMeta(empSpeciesCodes[0] || selectedSpecies[0] || 'pig')
        .fr.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (firstToken) {
        setEmpUsername(`${firstToken}.${spSuffix}`);
      }
    }
  }

  async function submitOnboarding(skipToBlank = false) {
    setBuildFinished(false);
    setSaving(true);
    setError('');
    const minWait = new Promise((resolve) => setTimeout(resolve, 2100));
    try {
      if (!skipToBlank && enableFirstEmployee) {
        if (!empFullName.trim() || !empUsername.trim() || empPassword.length < 8) {
          setError(
            language === 'fr'
              ? 'Veuillez renseigner le nom, le pseudo et un mot de passe d’au moins 8 caractères pour l’employé (ou désactivez l’option).'
              : 'Please fill in employee name, username, and a password of at least 8 characters (or turn off the toggle).',
          );
          setSaving(false);
          return;
        }
      }

      const payload = skipToBlank
        ? {
            organizationName: orgName || undefined,
            farmName: farmName || undefined,
            country,
            currency,
            language,
            timezone,
          }
        : {
            organizationName: orgName || undefined,
            farmName: farmName || undefined,
            country,
            currency,
            language,
            timezone,
            speciesCodes: selectedSpecies,
            buildings: buildings.map((b) => ({
              name: b.name,
              speciesCode: b.speciesCode,
              capacity: b.capacity,
            })),
            includeIsolationZone,
            enableStarterVaccinePlan,
            firstLot: {
              enabled: enableFirstLot,
              speciesCode: lotSpeciesCode,
              name: lotName,
              animalCount,
              ageDays: lotAgeDays,
            },
            starterFeed: {
              enabled: enableFirstLot && enableStarterFeed,
              feedName,
              dailyFeedPerAnimalKg: dailyFeedKg,
              initialStockKg,
            },
            firstEmployee: {
              enabled: enableFirstEmployee,
              fullName: empFullName,
              username: empUsername,
              password: empPassword,
              speciesCodes: empSpeciesCodes.length > 0 ? empSpeciesCodes : selectedSpecies,
            },
          };

      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaving(false);
        setError(data.message || (language === 'fr' ? 'Erreur lors de la configuration' : 'Setup error'));
        return;
      }

      await Promise.all([refreshSession(), minWait]);
      setBuildFinished(true);
      await new Promise((resolve) => setTimeout(resolve, 480));

      if (!skipToBlank && enableFirstEmployee && data.createdEmployee) {
        setSaving(false);
        setCompletedEmployeeCreds({
          fullName: data.createdEmployee.fullName,
          username: data.createdEmployee.username,
          password: empPassword,
        });
        return;
      }

      router.push('/dashboard');
    } catch {
      setSaving(false);
      setError(language === 'fr' ? 'Erreur réseau' : 'Network error');
    }
  }

  function copyEmployeeCredentials() {
    if (!completedEmployeeCreds) return;
    const text =
      language === 'fr'
        ? `FermaOne — Accès Employé\nNom : ${completedEmployeeCreds.fullName}\nPseudo : ${completedEmployeeCreds.username}\nMot de passe : ${completedEmployeeCreds.password}`
        : `FermaOne — Employee Login\nName: ${completedEmployeeCreds.fullName}\nUsername: ${completedEmployeeCreds.username}\nPassword: ${completedEmployeeCreds.password}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 2500);
  }

  const detectedStage = detectStageLabel(lotSpeciesCode, lotAgeDays, language);
  const totalDailyFeedKg = Number((animalCount * dailyFeedKg).toFixed(2));

  if (completedEmployeeCreds) {
    return (
      <AppShell>
        <div className="max-w-xl mx-auto py-8 space-y-6">
          <Card className="p-6 sm:p-8 space-y-6 border-2 border-[var(--brand-primary)] shadow-[var(--shadow-3)]">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[var(--status-success-bg)] text-[var(--brand-primary)] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)]">
                  {W.readyModalTitle}
                </h1>
                <p className="text-sm text-[var(--text-muted)] mt-1">{W.readyModalSubtitle}</p>
              </div>
            </div>

            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-forest)]">
                {W.employeeCredsBoxTitle}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 border border-[var(--border-subtle)]">
                  <p className="text-[11px] text-[var(--text-muted)]">{dict.auth.fullName}</p>
                  <p className="font-bold text-[var(--text-primary)] truncate">{completedEmployeeCreds.fullName}</p>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 border border-[var(--border-subtle)]">
                  <p className="text-[11px] text-[var(--text-muted)]">{dict.auth.username}</p>
                  <p className="font-mono font-bold text-[var(--brand-primary)] truncate">
                    {completedEmployeeCreds.username}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 border border-[var(--border-subtle)]">
                  <p className="text-[11px] text-[var(--text-muted)]">{dict.auth.password}</p>
                  <p className="font-mono font-bold text-[var(--text-primary)] truncate">
                    {completedEmployeeCreds.password}
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={copyEmployeeCredentials} className="w-full sm:w-auto">
                {copiedCreds ? <Check className="w-4 h-4 text-[var(--brand-primary)]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCreds ? W.copiedCredsMsg : W.copyCredsBtn}</span>
              </Button>
            </div>

            <Button onClick={() => router.push('/dashboard')} className="w-full py-3 text-base">
              <span>{W.enterDashboardBtn}</span>
            </Button>
          </Card>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <UniverseCreationLoader
        open={saving}
        finished={buildFinished}
        locale={language}
        titleFr="Construction de votre univers FermaOne..."
        titleEn="Building your FermaOne universe..."
        subtitleFr={`Nous assemblons votre ferme « ${farmName || orgName || 'Site Principal'} » sur mesure.`}
        subtitleEn={`Assembling your tailored farm "${farmName || orgName || 'Main Site'}".`}
        speciesCodes={selectedSpecies}
        steps={[
          {
            labelFr: `Génération du Plan illustré (${buildings.length} bâtiment(s)${includeIsolationZone ? ' + Infirmerie' : ''})`,
            labelEn: `Generating Illustrated Blueprint (${buildings.length} building(s)${includeIsolationZone ? ' + Quarantine' : ''})`,
          },
          {
            labelFr: enableStarterVaccinePlan
              ? 'Activation des jalons vaccinaux & contrôles préventifs par âge'
              : 'Configuration de vos espèces & étapes de croissance',
            labelEn: enableStarterVaccinePlan
              ? 'Activating age-based vaccination & preventive health milestones'
              : 'Configuring your species & growth stages',
          },
          {
            labelFr: enableFirstLot
              ? `Installation du lot « ${lotName} » (${animalCount}) & rations automatiques`
              : 'Préparation de vos bâtiments & stocks (prêts pour vos premiers lots)',
            labelEn: enableFirstLot
              ? `Placing "${lotName}" (${animalCount}) & automatic daily rations`
              : 'Preparing buildings & inventory (ready for animal intake)',
          },
          {
            labelFr: enableFirstEmployee && empUsername
              ? `Création du compte employé terrain @${empUsername}`
              : 'Finalisation de votre tableau de bord professionnel',
            labelEn: enableFirstEmployee && empUsername
              ? `Creating field employee login @${empUsername}`
              : 'Finalizing your executive dashboard',
          },
        ]}
      />
      <div className="max-w-6xl mx-auto space-y-6 pb-10">
        {/* Top Banner Header */}
        <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-[var(--shadow-1)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-bold text-[var(--brand-forest)]">
              <Sparkles className="w-3.5 h-3.5" />
              {W.badge}
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)]">{W.headerTitle}</h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">{W.headerSubtitle}</p>
          </div>
          <div className="inline-flex items-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => handleLanguageChange('fr')}
              className={`px-3 py-1.5 rounded-[8px] cursor-pointer ${
                language === 'fr' ? 'bg-[var(--brand-forest)] text-white' : 'text-[var(--text-muted)]'
              }`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange('en')}
              className={`px-3 py-1.5 rounded-[8px] cursor-pointer ${
                language === 'en' ? 'bg-[var(--brand-forest)] text-white' : 'text-[var(--text-muted)]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* 4-Step Visual Progress Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { n: 1, label: W.step1Short, icon: Layers },
            { n: 2, label: W.step2Short, icon: Building2 },
            { n: 3, label: W.step3Short, icon: Wheat },
            { n: 4, label: W.step4Short, icon: Users },
          ].map((st) => {
            const Icon = st.icon;
            const active = step === st.n;
            const done = step > st.n;
            return (
              <button
                key={st.n}
                type="button"
                onClick={() => setStep(st.n)}
                className={`rounded-[14px] border p-3 text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                  active
                    ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)] text-[var(--brand-forest)] font-bold shadow-xs'
                    : done
                      ? 'border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                    active || done
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {done ? <Check className="w-4 h-4" /> : <Icon className="w-3.5 h-3.5" />}
                </span>
                <span className="text-xs truncate">{st.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="rounded-[12px] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] p-3.5 text-sm font-medium">
            {error}
          </div>
        )}

        {/* Main 2-Column Grid: Active Step Form (Left 8 cols) + Live Universe Preview (Right 4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <Card className="p-5 sm:p-7 space-y-6 shadow-[var(--shadow-2)]">
              {/* STEP 1: IDENTITY & CURRENCY */}
              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{W.step1Title}</h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{W.step1Desc}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label={dict.auth.organizationName} required>
                      <Input
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        placeholder={language === 'fr' ? 'Ex : Ferme des Collines' : 'e.g. Green Hills Farm'}
                      />
                    </Field>
                    <Field label={dict.auth.farmName} required>
                      <Input
                        value={farmName}
                        onChange={(e) => setFarmName(e.target.value)}
                        placeholder={language === 'fr' ? 'Ex : Site Principal' : 'e.g. Main Site'}
                      />
                    </Field>
                    <div className="block space-y-1.5">
                      <span className="block text-sm font-medium text-[var(--text-primary)]">
                        {dict.onboarding.country}
                      </span>
                      <CountrySelect
                        value={country}
                        locale={language}
                        onChange={(sel) => {
                          setCountry(sel.code);
                          setCurrency(sel.currency);
                          setTimezone(sel.timezone);
                        }}
                      />
                    </div>
                    <Field label={dict.onboarding.currency}>
                      <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                        {WORLD_CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {language === 'fr' ? c.labelFr : c.labelEn}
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
                    <Field label={dict.onboarding.timezone}>
                      <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                    </Field>
                  </div>
                </div>
              )}

              {/* STEP 2: MULTI-SPECIES, BUILDINGS, ISOLATION ZONE & AGE VACCINES */}
              {step === 2 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{W.step2Title}</h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{W.step2Desc}</p>
                  </div>

                  {/* Multi-select Species Tiles */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {W.selectSpeciesLabel}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {SPECIES_CATALOG_META.map((sp) => {
                        const isSelected = selectedSpecies.includes(sp.code);
                        return (
                          <button
                            key={sp.code}
                            type="button"
                            onClick={() => toggleSpecies(sp.code)}
                            className={`p-3.5 rounded-[14px] border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)] shadow-xs'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <SpeciesIcon species={sp.code} withBadge className="w-6 h-6 shrink-0" />
                              <span className="font-bold text-sm truncate">
                                {language === 'fr' ? sp.fr : sp.en}
                              </span>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-[var(--brand-primary)] text-white'
                                  : 'border border-[var(--border-strong)]'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Editable Starter Buildings List */}
                  <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        {W.buildingsPreviewTitle} ({buildings.length})
                      </p>
                      <button
                        type="button"
                        onClick={addExtraBuilding}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-primary)] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{W.addBuildingBtn}</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {buildings.map((bld, idx) => (
                        <div
                          key={bld.id}
                          className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                        >
                          <div className="sm:col-span-5">
                            <Input
                              value={bld.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBuildings((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                                );
                              }}
                              placeholder={dict.onboarding.buildingName}
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <Select
                              value={bld.speciesCode}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBuildings((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, speciesCode: val } : item)),
                                );
                              }}
                            >
                              {selectedSpecies.map((code) => {
                                const m = getSpeciesMeta(code);
                                return (
                                  <option key={code} value={code}>
                                    {language === 'fr' ? m.fr : m.en}
                                  </option>
                                );
                              })}
                            </Select>
                          </div>
                          <div className="sm:col-span-2">
                            <Input
                              type="number"
                              min={1}
                              value={bld.capacity}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                setBuildings((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, capacity: val } : item)),
                                );
                              }}
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            {buildings.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setBuildings((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-2 text-[var(--text-muted)] hover:text-[var(--status-danger)] cursor-pointer"
                                aria-label={dict.common.delete}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Biosecurity Isolation Zone & Age Vaccination Plan Toggles */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <label className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-start gap-3 cursor-pointer hover:border-[var(--brand-primary)]">
                      <input
                        type="checkbox"
                        checked={includeIsolationZone}
                        onChange={(e) => setIncludeIsolationZone(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[var(--brand-primary)]"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-sm text-[var(--text-primary)]">
                          <ShieldAlert className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
                          <span>{W.isolationToggleTitle}</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">{W.isolationToggleDesc}</p>
                      </div>
                    </label>

                    <label className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-start gap-3 cursor-pointer hover:border-[var(--brand-primary)]">
                      <input
                        type="checkbox"
                        checked={enableStarterVaccinePlan}
                        onChange={(e) => setEnableStarterVaccinePlan(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[var(--brand-primary)]"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-sm text-[var(--text-primary)]">
                          <HeartPulse className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
                          <span>{W.vaccinePlanToggleTitle}</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">{W.vaccinePlanToggleDesc}</p>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 3: FIRST ANIMAL LOT & STARTER FEEDING PROGRAM (OPTIONAL) */}
              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{W.step3Title}</h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{W.step3Desc}</p>
                  </div>

                  <label className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableFirstLot}
                      onChange={(e) => setEnableFirstLot(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[var(--brand-primary)]"
                    />
                    <div>
                      <p className="font-bold text-sm text-[var(--text-primary)]">{W.enableFirstLotTitle}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{W.enableFirstLotDesc}</p>
                    </div>
                  </label>

                  {enableFirstLot && (
                    <div className="space-y-5 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <Field label={dict.livestock.species}>
                          <Select
                            value={lotSpeciesCode}
                            onChange={(e) => applyLotSpeciesDefaults(e.target.value)}
                          >
                            {selectedSpecies.map((code) => {
                              const m = getSpeciesMeta(code);
                              return (
                                <option key={code} value={code}>
                                  {language === 'fr' ? m.fr : m.en}
                                </option>
                              );
                            })}
                          </Select>
                        </Field>
                        <Field label={dict.onboarding.lotName}>
                          <Input value={lotName} onChange={(e) => setLotName(e.target.value)} />
                        </Field>
                        <Field label={dict.onboarding.animalCount}>
                          <Input
                            type="number"
                            min={1}
                            value={animalCount}
                            onChange={(e) => setAnimalCount(Math.max(1, Number(e.target.value) || 1))}
                          />
                        </Field>
                        <Field label={W.lotAgeDaysLabel}>
                          <Input
                            type="number"
                            min={0}
                            value={lotAgeDays}
                            onChange={(e) => setLotAgeDays(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </Field>
                      </div>

                      <div className="rounded-xl bg-[var(--status-success-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--brand-forest)] flex items-center justify-between">
                        <span>{W.autoStageDetected}</span>
                        <span className="font-extrabold">{detectedStage}</span>
                      </div>

                      {/* Starter Feed Program Sub-card */}
                      <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
                        <label className="flex items-start gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enableStarterFeed}
                            onChange={(e) => setEnableStarterFeed(e.target.checked)}
                            className="mt-1 w-4 h-4 accent-[var(--brand-primary)]"
                          />
                          <div>
                            <p className="font-bold text-sm text-[var(--text-primary)]">{W.enableStarterFeedTitle}</p>
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">{W.enableStarterFeedDesc}</p>
                          </div>
                        </label>

                        {enableStarterFeed && (
                          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                            <Field label={dict.onboarding.feedName}>
                              <Input value={feedName} onChange={(e) => setFeedName(e.target.value)} />
                            </Field>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <Field label={dict.onboarding.dailyPerAnimal}>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min={0.01}
                                  value={dailyFeedKg}
                                  onChange={(e) => setDailyFeedKg(Math.max(0.01, Number(e.target.value) || 0.01))}
                                />
                              </Field>
                              <Field label={W.initialStockKgLabel}>
                                <Input
                                  type="number"
                                  min={0}
                                  value={initialStockKg}
                                  onChange={(e) => setInitialStockKg(Math.max(0, Number(e.target.value) || 0))}
                                />
                              </Field>
                            </div>
                            <div className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs flex items-center justify-between">
                              <span className="text-[var(--text-muted)]">{W.totalDailyRationPreview}</span>
                              <span className="font-bold text-[var(--brand-forest)]">
                                {totalDailyFeedKg} kg / {language === 'fr' ? 'jour' : 'day'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 4: FIRST FIELD WORKER (DIRECT USERNAME + PASSWORD — NO EMAIL!) */}
              {step === 4 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{W.step4Title}</h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{W.step4Desc}</p>
                  </div>

                  <label className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableFirstEmployee}
                      onChange={(e) => setEnableFirstEmployee(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[var(--brand-primary)]"
                    />
                    <div>
                      <p className="font-bold text-sm text-[var(--text-primary)]">{W.enableEmployeeTitle}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{W.enableEmployeeDesc}</p>
                    </div>
                  </label>

                  {enableFirstEmployee && (
                    <div className="space-y-4 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <Field label={W.employeeFullName} required>
                          <Input
                            value={empFullName}
                            onChange={(e) => handleEmpNameChange(e.target.value)}
                            placeholder={language === 'fr' ? 'Ex : Koffi Yao' : 'e.g. Koffi Yao'}
                          />
                        </Field>
                        <Field label={W.employeeUsername} required hint={dict.auth.usernameHint}>
                          <Input
                            value={empUsername}
                            onChange={(e) => {
                              setEmpUsernameTouched(true);
                              setEmpUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''));
                            }}
                            placeholder="koffi.porcs"
                          />
                        </Field>
                        <Field label={W.employeePassword} required>
                          <div className="relative">
                            <Input
                              type={showEmpPassword ? 'text' : 'password'}
                              minLength={8}
                              value={empPassword}
                              onChange={(e) => setEmpPassword(e.target.value)}
                              placeholder="••••••••"
                              className="pr-9"
                            />
                            <button
                              type="button"
                              onClick={() => setShowEmpPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] p-1 cursor-pointer"
                            >
                              {showEmpPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </Field>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-[var(--text-muted)]">{W.employeeSpeciesScope}</p>
                        <div className="flex flex-wrap gap-2">
                          {selectedSpecies.map((code) => {
                            const m = getSpeciesMeta(code);
                            const active = empSpeciesCodes.includes(code);
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() =>
                                  setEmpSpeciesCodes((prev) =>
                                    prev.includes(code)
                                      ? prev.length > 1
                                        ? prev.filter((c) => c !== code)
                                        : prev
                                      : [...prev, code],
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                                  active
                                    ? 'border-[var(--brand-primary)] bg-[var(--status-success-bg)] text-[var(--brand-forest)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                                }`}
                              >
                                <SpeciesIcon species={code} className="w-4 h-4" />
                                <span>{language === 'fr' ? m.fr : m.en}</span>
                                {active && <Check className="w-3.5 h-3.5 text-[var(--brand-primary)]" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Live Mobile Worker Preview Box */}
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[var(--brand-forest)]">
                          <Smartphone className="w-4 h-4 text-[var(--brand-primary)]" />
                          <span>{dict.guide.employeePreviewTitle}</span>
                        </div>
                        <p className="text-xs text-[var(--text-primary)] font-medium">
                          {dict.guide.employeePreviewTabs}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {dict.guide.employeePreviewHidden}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Navigation Footer inside Step Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  {step > 1 && (
                    <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={saving}>
                      {dict.common.back}
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => void submitOnboarding(true)} disabled={saving}>
                    {W.skipToEmptyBtn}
                  </Button>
                </div>

                {step < 4 ? (
                  <Button onClick={() => setStep((s) => s + 1)}>
                    <span>{dict.common.next}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                ) : (
                  <Button onClick={() => void submitOnboarding(false)} disabled={saving}>
                    <span>{saving ? W.launching : W.launchButton}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </Card>
          </div>

          {/* Right Column: Live Universe Preview Card */}
          <div className="lg:col-span-4">
            <Card className="p-5 space-y-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)] sticky top-20">
              <div className="flex items-center gap-2 pb-2 border-b border-[var(--border-subtle)]">
                <Sparkles className="w-4 h-4 text-[var(--brand-primary)]" />
                <h3 className="font-bold text-sm text-[var(--text-primary)]">{W.summaryCardTitle}</h3>
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
                  <p className="text-[11px] text-[var(--text-muted)]">{W.summaryOrgFarm}</p>
                  <p className="font-bold text-[var(--text-primary)]">
                    {orgName || '—'} • {farmName || '—'}
                  </p>
                  <p className="text-[11px] text-[var(--brand-forest)] font-semibold">
                    {country} • {currency} • {language.toUpperCase()}
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1.5">
                  <p className="text-[11px] text-[var(--text-muted)]">{W.summarySpecies}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSpecies.map((code) => {
                      const m = getSpeciesMeta(code);
                      return (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-1 font-semibold"
                        >
                          <SpeciesIcon species={code} className="w-3.5 h-3.5" />
                          <span>{language === 'fr' ? m.fr : m.en}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
                  <p className="text-[11px] text-[var(--text-muted)]">{W.summaryBuildings}</p>
                  <ul className="space-y-1 font-semibold text-[var(--text-primary)]">
                    {buildings.map((b) => (
                      <li key={b.id} className="flex items-center justify-between">
                        <span className="truncate">{b.name}</span>
                        <span className="text-[var(--text-muted)]">{b.capacity} max</span>
                      </li>
                    ))}
                  </ul>
                  {includeIsolationZone && (
                    <p className="text-[11px] font-semibold text-[var(--status-warning-text)] pt-1">
                      {W.summaryIsolation}
                    </p>
                  )}
                  {enableStarterVaccinePlan && (
                    <p className="text-[11px] font-semibold text-[var(--brand-primary)]">
                      ✓ {W.summaryVaccines}
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
                  <p className="text-[11px] text-[var(--text-muted)]">{W.summaryFirstLot}</p>
                  {enableFirstLot ? (
                    <>
                      <p className="font-bold text-[var(--text-primary)]">
                        {lotName} ({animalCount}) • J+{lotAgeDays}
                      </p>
                      <p className="text-[11px] text-[var(--brand-forest)]">{detectedStage}</p>
                      {enableStarterFeed && (
                        <p className="text-[11px] text-[var(--text-muted)] pt-0.5">
                          ✓ {feedName} ({totalDailyFeedKg} kg/j • Stock: {initialStockKg} kg)
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-[var(--text-muted)]">{W.summaryNoLot}</p>
                  )}
                </div>

                {enableFirstEmployee && empUsername && (
                  <div className="rounded-xl bg-[var(--status-success-bg)] p-3 space-y-0.5 text-[var(--brand-forest)]">
                    <p className="text-[11px] font-semibold">{W.summaryEmployee}</p>
                    <p className="font-bold">
                      {empFullName} ({empUsername})
                    </p>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--bg-canvas)]" />}>
      <OnboardingWizardContent />
    </Suspense>
  );
}
