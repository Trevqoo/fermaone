/**
 * Withdrawal countdown and species gestation helpers.
 */

export interface WithdrawalCountdown {
  active: boolean;
  daysRemaining: number;
  untilDate: Date | null;
}

export function getWithdrawalCountdown(
  withdrawalUntil: string | Date | null | undefined,
  nowMs: number = Date.now(),
): WithdrawalCountdown {
  if (!withdrawalUntil) return { active: false, daysRemaining: 0, untilDate: null };
  const d = withdrawalUntil instanceof Date ? withdrawalUntil : new Date(withdrawalUntil);
  if (!Number.isFinite(d.getTime())) return { active: false, daysRemaining: 0, untilDate: null };
  const diffMs = d.getTime() - nowMs;
  if (diffMs <= 0) return { active: false, daysRemaining: 0, untilDate: d };
  const daysRemaining = Math.max(1, Math.ceil(diffMs / 86400_000));
  return { active: true, daysRemaining, untilDate: d };
}

export function formatWithdrawalCountdown(
  withdrawalUntil: string | Date | null | undefined,
  locale: 'fr' | 'en' = 'fr',
  nowMs: number = Date.now(),
): string | null {
  const cd = getWithdrawalCountdown(withdrawalUntil, nowMs);
  if (!cd.active || !cd.untilDate) return null;
  const dateStr = cd.untilDate.toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
  });
  return locale === 'fr'
    ? `Vente bloquée encore ${cd.daysRemaining} j — libre le ${dateStr}`
    : `Sale blocked ${cd.daysRemaining}d — clear ${dateStr}`;
}

export const SPECIES_GESTATION_DAYS: Record<string, number | null> = {
  pig: 114,
  cattle: 283,
  sheep: 147,
  goat: 150,
  poultry: null,
  fish: null,
};

export function getSpeciesGestationDays(speciesCode: string): number | null {
  const key = speciesCode.toLowerCase();
  return key in SPECIES_GESTATION_DAYS ? SPECIES_GESTATION_DAYS[key] : null;
}

export function computeExpectedBirthDate(
  speciesCode: string,
  matingDate: string | Date,
): string | null {
  const days = getSpeciesGestationDays(speciesCode);
  if (!days) return null;
  const base = matingDate instanceof Date ? matingDate : new Date(matingDate);
  if (!Number.isFinite(base.getTime())) return null;
  const expected = new Date(base.getTime() + days * 86400_000);
  return expected.toISOString().slice(0, 10);
}
