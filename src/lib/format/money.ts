export const CURRENCY_DECIMALS: Record<string, number> = {
  XOF: 0,
  XAF: 0,
  GNF: 0,
  BIF: 0,
  DJF: 0,
  KMF: 0,
  RWF: 0,
  UGX: 0,
  MGA: 0,
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  PYG: 0,
  TND: 3,
  EUR: 2,
  USD: 2,
  GBP: 2,
  CAD: 2,
  CHF: 2,
  MAD: 2,
  DZD: 2,
  NGN: 2,
  GHS: 2,
  KES: 2,
  ZAR: 2,
  CDF: 2,
};

export function getCurrencyDecimals(currency: string): number {
  const upper = currency.toUpperCase();
  return CURRENCY_DECIMALS[upper] ?? 2;
}

export function getCurrencyFactor(currency: string): number {
  return 10 ** getCurrencyDecimals(currency);
}

/**
 * Convert a human display decimal string or number (e.g. "12.50" EUR or "25000" XOF)
 * safely into integer minor units using string parsing to avoid IEEE-754 rounding drift.
 */
export function toMinorUnits(amount: string | number, currency: string): number {
  const decimals = getCurrencyDecimals(currency);
  const str = String(amount).trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Invalid monetary amount: ${amount}`);
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPart, fracPartRaw = ''] = unsigned.split('.');
  const paddedFrac = (fracPartRaw + '0'.repeat(decimals + 1)).slice(0, decimals);
  const nextDigit = Number((fracPartRaw + '0'.repeat(decimals + 1)).charAt(decimals) || '0');
  let minor = Number(intPart) * 10 ** decimals + Number(paddedFrac || '0');
  if (nextDigit >= 5) minor += 1;
  return negative ? -minor : minor;
}

export function computeLineAmountsMinor(params: {
  quantity: number;
  unitPriceMinor: number;
  discountMinor?: number;
  taxRateBps?: number;
}): {
  grossMinor: number;
  discountMinor: number;
  netSubtotalMinor: number;
  taxMinor: number;
  lineTotalMinor: number;
} {
  // Multiply quantity in thousandths (milli-units) using integer rounding
  const qtyMilli = Math.round(params.quantity * 1000);
  const grossMinor = Math.round((params.unitPriceMinor * qtyMilli) / 1000);
  const discountMinor = Math.min(Math.max(0, Math.round(params.discountMinor ?? 0)), grossMinor);
  const netSubtotalMinor = grossMinor - discountMinor;
  const taxRateBps = Math.max(0, Math.round(params.taxRateBps ?? 0));
  const taxMinor = Math.round((netSubtotalMinor * taxRateBps) / 10000);
  return {
    grossMinor,
    discountMinor,
    netSubtotalMinor,
    taxMinor,
    lineTotalMinor: netSubtotalMinor + taxMinor,
  };
}

export function formatMoney(
  minorUnits: number | null | undefined,
  currency = 'XOF',
  locale: 'fr' | 'en' = 'fr',
): string {
  if (minorUnits === null || minorUnits === undefined || !Number.isFinite(minorUnits)) {
    return locale === 'fr' ? 'Données insuffisantes' : 'Insufficient data';
  }
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  const value = minorUnits / factor;
  const intlLocale = locale === 'fr' ? 'fr-FR' : 'en-US';
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${value.toFixed(decimals)} ${currency.toUpperCase()}`;
  }
}
