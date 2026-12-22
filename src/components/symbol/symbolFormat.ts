/**
 * Coacción y formato de los valores del modal de ticker (portfolios-backend#369).
 *
 * El backend serializa los `Decimal` como string ("143.9000"). TODA conversión
 * string → número del modal pasa por `toNum`: los componentes no llaman a
 * `Number()` ni a `parseFloat()`. Un dato ausente (`null`, `undefined`, cadena
 * vacía, no finito) es `null` y se pinta como «—»; nunca como 0 ni `NaN`.
 */
import type { DecimalValue } from '@/services/symbolService';
import { formatMoney, isUsd } from '@/lib/format';

export type Numeric = DecimalValue | null | undefined;

/** Lo que se muestra cuando falta un dato. */
export const DASH = '—';

/** Número finito o `null`. Único punto de coacción del modal. */
export function toNum(value: Numeric): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fixed(n: number, decimals: number): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** "73.42"; «—» si falta. */
export function fmtDecimal(value: Numeric, decimals = 2): string {
  const n = toNum(value);
  return n === null ? DASH : fixed(n, decimals);
}

/**
 * "$143.90" / "-$3.10"; «—» si falta. Con una moneda que no es el dólar
 * (`currency` del snapshot, #408) delega en `formatMoney`: "COP 26.500".
 */
export function fmtPrice(value: Numeric, decimals = 2, currency?: string | null): string {
  const n = toNum(value);
  if (n === null) return DASH;
  if (!isUsd(currency)) return formatMoney(n, currency, decimals);
  return `${n < 0 ? '-' : ''}$${fixed(Math.abs(n), decimals)}`;
}

/** "+1.84" / "-1.10" / "0.00"; «—» si falta. */
export function fmtSigned(value: Numeric, decimals = 2): string {
  const n = toNum(value);
  if (n === null) return DASH;
  const text = fixed(Math.abs(n), decimals);
  // Un valor que redondea a cero no lleva signo ("-0.00" no existe).
  if (toNum(text) === 0) return text;
  return `${n > 0 ? '+' : '-'}${text}`;
}

export type Direction = 'up' | 'down' | 'flat';

export interface PriceChange {
  abs: number;
  /** `null` cuando la base es 0 (no hay porcentaje que calcular). */
  pct: number | null;
  direction: Direction;
}

/** Variación de `from` a `to`; `null` si falta cualquiera de los dos. */
export function priceChange(to: Numeric, from: Numeric): PriceChange | null {
  const a = toNum(to);
  const b = toNum(from);
  if (a === null || b === null) return null;
  const abs = a - b;
  return {
    abs,
    pct: b !== 0 ? (abs / b) * 100 : null,
    direction: abs > 0 ? 'up' : abs < 0 ? 'down' : 'flat',
  };
}

/** "+1.84 (+1.30%)"; «—» si no hay variación que mostrar. */
export function fmtChange(change: PriceChange | null): string {
  if (!change) return DASH;
  const abs = fmtSigned(change.abs);
  return change.pct === null ? abs : `${abs} (${fmtSigned(change.pct)}%)`;
}

/** Token de color de una variación. */
export function directionColor(direction: Direction | 'none'): string {
  if (direction === 'up') return 'var(--c-pos)';
  if (direction === 'down') return 'var(--c-neg)';
  return 'var(--c-text-dim)';
}

/** "48.2M" / "1.3B" / "950"; «—» si falta o es 0 (una barra sin volumen). */
export function fmtVolume(value: Numeric): string {
  const n = toNum(value);
  if (n === null || n === 0) return DASH;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

/** "14 trades" / "1 trade"; `null` si falta (el llamador decide qué pintar). */
export function fmtCount(value: Numeric, singular: string, plural: string): string | null {
  const n = toNum(value);
  if (n === null) return null;
  const count = Math.round(n);
  return `${count.toLocaleString('en-US')} ${count === 1 ? singular : plural}`;
}

/** "hace 12 días" / "hace 1 día" / "hoy"; `null` si falta. */
export function fmtDaysAgo(value: Numeric): string | null {
  const n = toNum(value);
  if (n === null) return null;
  const days = Math.round(n);
  if (days <= 0) return 'hoy';
  return `hace ${days.toLocaleString('en-US')} ${days === 1 ? 'día' : 'días'}`;
}

/** Eje X del gráfico: "Dec 26" a partir de `YYYY-MM-DD`. */
export function fmtAxisDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

/**
 * Eje Y del gráfico: "$144". En otra moneda solo el número con separador de
 * miles ("26.500"): el código ya va en la cabecera y el eje mide 52 px.
 */
export function fmtAxisPrice(value: Numeric, currency?: string | null): string {
  const n = toNum(value);
  if (n === null) return '';
  if (!isUsd(currency)) return formatMoney(n, currency).replace(/^(-?)[A-Z]{3} /, '$1');
  return `$${n.toFixed(0)}`;
}

/* ------------------------------------------------------------------ *
 * Formatos de los paneles de indicadores (portfolios-backend#370)
 * ------------------------------------------------------------------ */

/** `fixed` sin el "-0.00" de un valor que redondea a cero. */
function fixedNoNegZero(n: number, decimals: number): string {
  const text = fixed(n, decimals);
  return toNum(text.replace(/,/g, '')) === 0 ? fixed(0, decimals) : text;
}

/** "1,234"; «—» si falta. */
export function fmtInteger(value: Numeric): string {
  const n = toNum(value);
  return n === null ? DASH : fixedNoNegZero(Math.round(n), 0);
}

/**
 * Porcentaje de un valor que YA está en porcentaje (−7.8 → "-7.80%").
 * Con `signed`, los positivos llevan "+". «—» si falta.
 */
export function fmtPercent(value: Numeric, signed = false, decimals = 2): string {
  const n = toNum(value);
  if (n === null) return DASH;
  return `${signed ? fmtSigned(n, decimals) : fixedNoNegZero(n, decimals)}%`;
}

/** Fracción → número en porcentaje (0.37 → 37); `null` si falta. */
export function fractionToPct(value: Numeric): number | null {
  const n = toNum(value);
  return n === null ? null : n * 100;
}

/** Porcentaje de un valor guardado como FRACCIÓN (0.37 → "37.00%"). */
export function fmtPercentFromFraction(value: Numeric, signed = false, decimals = 2): string {
  return fmtPercent(fractionToPct(value), signed, decimals);
}

/** Puntos porcentuales con signo: 16 → "+16.0 pp"; «—» si falta. */
export function fmtPoints(value: Numeric, decimals = 1): string {
  const n = toNum(value);
  return n === null ? DASH : `${fmtSigned(n, decimals)} pp`;
}

/** Múltiplo: 32.5 → "32.50x"; «—» si falta. */
export function fmtMultiple(value: Numeric, decimals = 2): string {
  const n = toNum(value);
  return n === null ? DASH : `${fixedNoNegZero(n, decimals)}x`;
}

/** "Sí" / "No"; «—» si falta. */
export function fmtBool(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return DASH;
  return value ? 'Sí' : 'No';
}

/** USD absolutos abreviados: "$3.50T" / "$850.00M" / "-$1.20B"; «—» si falta. */
export function fmtCompactUsd(value: Numeric): string {
  const n = toNum(value);
  if (n === null) return DASH;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

/** Signo de un valor ya redondeado a `decimals` (un −0.001 % no es rojo). */
export function signOf(value: Numeric, decimals = 2): Direction | 'none' {
  const n = toNum(value);
  if (n === null) return 'none';
  const rounded = toNum(n.toFixed(decimals)) ?? 0;
  return rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
}
