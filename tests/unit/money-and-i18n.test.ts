import { describe, it, expect } from 'vitest';
import { toMinorUnits, computeLineAmountsMinor, formatMoney } from '@/lib/format/money';
import { computeDynamicAgeDays, formatAgeLabel, findRecommendedPhaseForAge } from '@/lib/format/age';
import { computeExpectedBirthDate, formatWithdrawalCountdown, getWithdrawalCountdown } from '@/lib/format/withdrawal';
import { computeTargetDimensions, formatByteSize } from '@/lib/media/compress-image';
import { fr } from '@/i18n/fr';
import { en } from '@/i18n/en';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('Monetary minor-unit arithmetic', () => {
  it('handles XOF (0 decimals) and EUR/USD (2 decimals) without floating-point errors', () => {
    expect(toMinorUnits('25000', 'XOF')).toBe(25000);
    expect(toMinorUnits('19.99', 'EUR')).toBe(1999);
    expect(toMinorUnits('0.1', 'USD') + toMinorUnits('0.2', 'USD')).toBe(30);

    const line = computeLineAmountsMinor({
      quantity: 3,
      unitPriceMinor: 3500,
      discountMinor: 500,
      taxRateBps: 1800,
    });
    expect(line.grossMinor).toBe(10500);
    expect(line.netSubtotalMinor).toBe(10000);
    expect(line.taxMinor).toBe(1800);
    expect(line.lineTotalMinor).toBe(11800);

    expect(formatMoney(null, 'XOF', 'fr')).toBe('Données insuffisantes');
    expect(formatMoney(undefined, 'EUR', 'en')).toBe('Insufficient data');
  });
});

describe('i18n dictionary completeness', () => {
  it('maintains 100% key parity between French (default) and English', () => {
    const frKeys = collectKeys(fr as unknown as Record<string, unknown>);
    const enKeys = collectKeys(en as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(frKeys);
    expect(fr.common.insufficientData).toBe('Données insuffisantes');
    expect(en.common.insufficientData).toBe('Insufficient data');
  });
});

describe('Dynamic age calculation & phase matching', () => {
  it('computes age dynamically from birthDate and age_recorded_at anchor and selects the matching phase', () => {
    const now = new Date('2026-11-21T12:00:00Z').getTime();
    const tenDaysAgo = new Date(now - 10 * 86400_000).toISOString();
    expect(computeDynamicAgeDays({ birth_date: tenDaysAgo }, now)).toBe(10);
    expect(computeDynamicAgeDays({ approximate_age_days: 20, age_recorded_at: tenDaysAgo }, now)).toBe(30);
    expect(computeDynamicAgeDays({ age_unknown: true, birth_date: tenDaysAgo }, now)).toBeNull();

    expect(formatAgeLabel(42, 'pig', 'fr')).toBe('42 j (6 sem.)');
    expect(formatAgeLabel(90, 'cattle', 'fr')).toBe('90 j (3 mois)');
    expect(formatAgeLabel(null, 'pig', 'en')).toBe('Unknown age');

    const phases = [
      { id: 'p1', min_age_days: 0, target_age_days: 28, is_restricted: false },
      { id: 'p2', min_age_days: 28, target_age_days: 70, is_restricted: false },
      { id: 'pSecret', min_age_days: 50, target_age_days: null, is_restricted: true },
      { id: 'p3', min_age_days: 70, target_age_days: 120, is_restricted: false },
    ];
    expect(findRecommendedPhaseForAge(phases, 15)?.id).toBe('p1');
    expect(findRecommendedPhaseForAge(phases, 55)?.id).toBe('p2');
    expect(findRecommendedPhaseForAge(phases, 80)?.id).toBe('p3');
  });
});

describe('Image compression dimensions, withdrawal countdown & gestation math', () => {
  it('computes proportional resize dimensions without upscaling small images', () => {
    expect(computeTargetDimensions(4000, 3000, 1280)).toEqual({ width: 1280, height: 960, scaled: true });
    expect(computeTargetDimensions(1500, 3000, 1280)).toEqual({ width: 640, height: 1280, scaled: true });
    expect(computeTargetDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600, scaled: false });
    expect(formatByteSize(150 * 1024, 'fr')).toBe('150 Ko');
    expect(formatByteSize(2.5 * 1024 * 1024, 'en')).toBe('2.5 MB');
  });

  it('computes withdrawal countdown and species gestation dates accurately', () => {
    const now = new Date('2026-11-22T12:00:00Z').getTime();
    const in5Days = new Date(now + 5 * 86400_000).toISOString();
    const past = new Date(now - 86400_000).toISOString();

    expect(getWithdrawalCountdown(in5Days, now).active).toBe(true);
    expect(getWithdrawalCountdown(in5Days, now).daysRemaining).toBe(5);
    expect(formatWithdrawalCountdown(in5Days, 'fr', now)).toContain('5 j');
    expect(formatWithdrawalCountdown(past, 'fr', now)).toBeNull();

    expect(computeExpectedBirthDate('pig', '2026-01-01')).toBe('2026-04-25');
    expect(computeExpectedBirthDate('cattle', '2026-01-01')).toBe('2026-10-11');
    expect(computeExpectedBirthDate('poultry', '2026-01-01')).toBeNull();
  });
});
