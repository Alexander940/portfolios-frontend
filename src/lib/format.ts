/**
 * Shared formatting helpers (numbers, money, percentages, dates).
 *
 * `fmtNumber`/`toLocalDate`/`fmtDate` moved here from
 * `features/portfolio/lib/format.ts` so other features (tracker) can share
 * them without cross-feature imports; the portfolio module re-exports them.
 *
 * All numeric helpers accept `number | string` because the backend serializes
 * Pydantic Decimals as strings.
 */

/** Locale-aware number formatting with a fixed number of decimals. */
export function fmtNumber(
  n: number | string | null | undefined,
  decimals = 2,
): string {
  if (n === null || n === undefined) return '—';
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** "$1,234.56" / "-$1,234.56"; '—' for null/undefined/NaN. */
export function fmtMoney(
  n: number | string | null | undefined,
  decimals = 2,
): string {
  return formatMoney(n, 'USD', decimals);
}

/* ------------------------------------------------------------------ *
 * Money by currency (portfolios-backend#408, epic #409)
 * ------------------------------------------------------------------ */

type MoneyValue = number | string | null | undefined;

/** Finite number or `null` (`''`, non-numeric strings and NaN are `null`). */
function toFinite(n: MoneyValue): number | null {
  if (n === null || n === undefined) return null;
  if (typeof n === 'string' && n.trim() === '') return null;
  const num = typeof n === 'number' ? n : Number(n);
  return Number.isFinite(num) ? num : null;
}

/** Upper-cased ISO code; absent/blank → `'USD'` (an older backend sends none). */
export function normalizeCurrency(currency: string | null | undefined): string {
  const code = (currency ?? '').trim().toUpperCase();
  return code === '' ? 'USD' : code;
}

/** `true` for dollars, and for a missing currency (treated as dollars). */
export function isUsd(currency: string | null | undefined): boolean {
  return normalizeCurrency(currency) === 'USD';
}

/**
 * Colombian-style number: "." for thousands, "," for decimals
 * (26500 → "26.500"; 3445.69 with 2 decimals → "3.445,69"). Built by hand
 * so the output does not depend on the ICU data of the browser / Node.
 */
function fmtEsCo(abs: number, decimals: number): string {
  const [int, frac] = abs.toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return frac ? `${grouped},${frac}` : grouped;
}

/**
 * The single money formatter by currency.
 *
 * - Dollars (or no currency): EXACTLY the historical text — "$1,234.56" /
 *   "-$1,234.56" with the browser locale, the same as `$${fmtNumber(x, 2)}`.
 * - Pesos: no decimals, "." thousands separator and the code: "COP 26.500".
 * - Any other currency: the code and two decimals: "EUR 12.34".
 * - Null / undefined / non-numeric: '—' (the dash the tables already use).
 */
export function formatMoney(
  n: MoneyValue,
  currency?: string | null,
  decimals = 2,
): string {
  const code = normalizeCurrency(currency);
  // Dollars keep the historical coercion (`Number(n)`, so `''` → 0) to stay
  // byte-for-byte identical to the old `fmtMoney`.
  const num =
    code === 'USD'
      ? n === null || n === undefined || !Number.isFinite(Number(n))
        ? null
        : Number(n)
      : toFinite(n);
  if (num === null) return '—';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (code === 'USD') {
    const text = abs.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return `${sign}$${text}`;
  }
  if (code === 'COP') return `${sign}COP ${fmtEsCo(abs, 0)}`;
  const text = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${code} ${text}`;
}

/**
 * Whether a row should show its local price (#408): a non-dollar currency AND
 * a usable `price_local`. Otherwise the caller keeps its historical USD text.
 */
export function showsLocalPrice(
  currency: string | null | undefined,
  priceLocal: MoneyValue,
): boolean {
  return !isUsd(currency) && toFinite(priceLocal) !== null;
}

/**
 * Applied exchange rate (local units per dollar) for a tooltip:
 * COP → "TRM 3.445,69"; other currencies → "USD/EUR 0.9200". `null` when
 * there is no rate (dollar rows, or an older backend).
 */
export function formatFxRate(rate: MoneyValue, currency?: string | null): string | null {
  const num = toFinite(rate);
  if (num === null) return null;
  const code = normalizeCurrency(currency);
  if (code === 'COP') return `TRM ${fmtEsCo(num, 2)}`;
  return `USD/${code} ${num.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
}

/** "1.23%" (or "+1.23%" with `signed`); '—' for null/undefined/NaN. */
export function fmtPct(
  n: number | string | null | undefined,
  decimals = 2,
  signed = false,
): string {
  if (n === null || n === undefined) return '—';
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num)) return '—';
  const sign = signed && num > 0 ? '+' : '';
  return `${sign}${num.toFixed(decimals)}%`;
}

/**
 * Parse an ISO string into a Date for *display*, preserving the calendar day.
 *
 * `new Date("2026-06-18")` parses a date-only string as UTC midnight, which
 * `toLocaleDateString` then renders in the browser's LOCAL zone — shifting the
 * day backwards for negative-UTC users (in UTC-3 the 18th renders as the 17th).
 * Parse date-only strings (`YYYY-MM-DD`) as a LOCAL date so the day is
 * preserved; full timestamps (with a time component) are real instants and are
 * parsed as-is.
 */
export function toLocalDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(iso);
}

/** Short, human-readable date ("Jun 16, 2026") from an ISO string. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return toLocalDate(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
