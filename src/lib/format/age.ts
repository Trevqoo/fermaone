/**
 * Pure dynamic livestock age computation and lifecycle phase matching helpers.
 */

export interface LotAgeInput {
  birth_date?: string | Date | null;
  approximate_age_days?: number | null;
  age_recorded_at?: string | Date | null;
  created_at?: string | Date | null;
  age_unknown?: boolean | null;
}

export function computeDynamicAgeDays(input: LotAgeInput, nowMs: number = Date.now()): number | null {
  if (input.age_unknown) return null;

  if (input.birth_date) {
    const birthMs =
      input.birth_date instanceof Date ? input.birth_date.getTime() : new Date(input.birth_date).getTime();
    if (Number.isFinite(birthMs)) {
      return Math.max(0, Math.floor((nowMs - birthMs) / 86400_000));
    }
  }

  if (input.approximate_age_days !== null && input.approximate_age_days !== undefined) {
    const base = Number(input.approximate_age_days);
    if (!Number.isFinite(base)) return null;
    const anchorRaw = input.age_recorded_at || input.created_at;
    if (!anchorRaw) return Math.max(0, Math.floor(base));
    const anchorMs = anchorRaw instanceof Date ? anchorRaw.getTime() : new Date(anchorRaw).getTime();
    const elapsedDays = Number.isFinite(anchorMs) ? Math.max(0, Math.floor((nowMs - anchorMs) / 86400_000)) : 0;
    return Math.max(0, Math.floor(base) + elapsedDays);
  }

  return null;
}

export function formatAgeLabel(
  days: number | null | undefined,
  speciesCode: string,
  locale: 'fr' | 'en' = 'fr',
): string {
  if (days === null || days === undefined || !Number.isFinite(days)) {
    return locale === 'fr' ? 'Âge inconnu' : 'Unknown age';
  }
  const d = Math.max(0, Math.floor(days));
  if (locale === 'fr') {
    if (['cattle', 'sheep', 'goat'].includes(speciesCode) && d >= 60) {
      return `${d} j (${Math.floor(d / 30)} mois)`;
    }
    if (d >= 14) {
      return `${d} j (${Math.floor(d / 7)} sem.)`;
    }
    return `${d} j`;
  }
  if (['cattle', 'sheep', 'goat'].includes(speciesCode) && d >= 60) {
    return `${d} d (${Math.floor(d / 30)} mo)`;
  }
  if (d >= 14) {
    return `${d} d (${Math.floor(d / 7)} wk)`;
  }
  return `${d} d`;
}

export function findRecommendedPhaseForAge<
  T extends { id: string; min_age_days: number; target_age_days?: number | null; is_restricted?: boolean | null },
>(phases: T[], ageDays: number | null): T | null {
  const normalPhases = phases
    .filter((p) => !p.is_restricted)
    .sort((a, b) => Number(a.min_age_days) - Number(b.min_age_days));
  if (normalPhases.length === 0) return null;
  if (ageDays === null || !Number.isFinite(ageDays)) return normalPhases[0];

  let matched = normalPhases[0];
  for (const ph of normalPhases) {
    if (ageDays >= Number(ph.min_age_days)) {
      matched = ph;
    }
  }
  return matched;
}
