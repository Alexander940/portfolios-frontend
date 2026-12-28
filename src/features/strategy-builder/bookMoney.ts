// Money of a backtest result in the currency its book was simulated in
// (`BacktestResultOut.currency`): dollars — the historical texts, byte for
// byte — or pesos for a Colombian strategy (`general.currency = 'COP'`).
//
// The currency travels by context so the result views (overview, rebalances,
// rebalance detail, fills) need no extra prop; outside a provider — the
// tracker and the portfolio screens, whose ledger is in dollars — it is USD.
import { createContext, useContext, useMemo } from 'react';

import { formatMoney, isUsd, normalizeCurrency } from '@/lib/format';

import { formatUsd } from './mapping';
import { fmtUsdExact } from './rebalances';

export interface BookMoney {
  /** ISO code of the book currency ('USD' | 'COP'). */
  currency: string;
  /** Abbreviated size: `$1.2M` / `COP 949,1 M`. */
  abbr: (v: number | null | undefined) => string;
  /** Exact amount, no decimals: `-$1,260` / `-COP 1.260.000`. */
  exact: (v: number | null | undefined) => string;
  /** A share price: `$12.38` / `COP 2.120`. */
  price: (v: number | null | undefined) => string;
  /** A bare chart-axis number (no symbol): `278,658` / `949,1 M`. */
  axis: (v: number) => string;
}

const fmt2 = (v: number) =>
  v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "949,1" — one decimal, Colombian separators, independent of the ICU data. */
function millions(abs: number): string {
  const [int, frac] = (abs / 1e6).toFixed(1).split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac}`;
}

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

export function bookMoney(currency?: string | null): BookMoney {
  const code = normalizeCurrency(currency);
  if (isUsd(code)) {
    return {
      currency: code,
      abbr: (v) => (finite(v) ? formatUsd(Math.round(v)) : '—'),
      exact: fmtUsdExact,
      price: (v) => (finite(v) ? `$${fmt2(v)}` : '—'),
      axis: (v) => v.toLocaleString(undefined, { maximumFractionDigits: 0 }),
    };
  }
  // Pesos (and any other currency `formatMoney` knows): no dollar sign, and
  // sizes in millions — a Colombian book starts at COP 100 M.
  const sign = (v: number) => (v < 0 ? '-' : '');
  return {
    currency: code,
    abbr: (v) => {
      if (!finite(v)) return '—';
      if (Math.abs(v) < 1e6) return formatMoney(Math.round(v), code, 0);
      return `${sign(v)}${code} ${millions(Math.abs(v))} M`;
    },
    exact: (v) => (finite(v) ? formatMoney(Math.round(v), code, 0) : '—'),
    price: (v) => (finite(v) ? formatMoney(v, code) : '—'),
    axis: (v) =>
      Math.abs(v) >= 1e6
        ? `${sign(v)}${millions(Math.abs(v))} M`
        : formatMoney(v, code, 0).replace(`${code} `, ''),
  };
}

const BookCurrencyContext = createContext<string>('USD');

/** `<BookCurrencyProvider value={result.currency}>` around a result's views. */
export const BookCurrencyProvider = BookCurrencyContext.Provider;

/** Formatters for the book currency of the surrounding result (USD outside). */
export function useBookMoney(): BookMoney {
  const currency = useContext(BookCurrencyContext);
  return useMemo(() => bookMoney(currency), [currency]);
}
