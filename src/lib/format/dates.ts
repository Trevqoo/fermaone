export function formatDate(
  input: string | Date | null | undefined,
  locale: 'fr' | 'en' = 'fr',
  timezone?: string,
): string {
  if (!input) return locale === 'fr' ? 'Non précisé' : 'Not specified';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input);
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(date);
}

export function formatDateTime(
  input: string | Date | null | undefined,
  locale: 'fr' | 'en' = 'fr',
  timezone?: string,
): string {
  if (!input) return locale === 'fr' ? 'Non précisé' : 'Not specified';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input);
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(date);
}

export function formatDateOnly(
  input: string | Date | null | undefined,
  locale: 'fr' | 'en' = 'fr',
): string {
  if (!input) return locale === 'fr' ? 'Non précisé' : 'Not specified';
  let date: Date;
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    const iso = input.slice(0, 10);
    date = new Date(`${iso}T12:00:00`);
  } else {
    date = input instanceof Date ? input : new Date(input);
  }
  if (Number.isNaN(date.getTime())) return String(input);
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function toLocalDateInput(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInput(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${toLocalDateInput(date)}T${hh}:${mm}`;
}

export function formatNumber(
  value: number | string | null | undefined,
  locale: 'fr' | 'en' = 'fr',
  maximumFractionDigits = 2,
): string {
  if (value === null || value === undefined || value === '') {
    return locale === 'fr' ? 'Données insuffisantes' : 'Insufficient data';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return locale === 'fr' ? 'Données insuffisantes' : 'Insufficient data';
  return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    maximumFractionDigits,
  }).format(num);
}
