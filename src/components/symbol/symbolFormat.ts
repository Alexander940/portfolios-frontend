/**
 * Coacción y formato de los valores del modal de ticker (portfolios-backend#369).
 *
 * El backend serializa los `Decimal` como string ("143.9000"). TODA conversión
 * string → número del modal pasa por `toNum`: los componentes no llaman a
 * `Number()` ni a `parseFloat()`. Un dato ausente (`null`, `undefined`, cadena
 * vacía, no finito) es `null` y se pinta como «—»; nunca como 0 ni `NaN`.
 */
import type { DecimalValue } from '@/services/symbolService';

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

/** "$143.90" / "-$3.10"; «—» si falta. */
export function fmtPrice(value: Numeric, decimals = 2): string {
  const n = toNum(value);
  if (n === null) return DASH;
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

/** Eje Y del gráfico: "$144". */
export function fmtAxisPrice(value: Numeric): string {
  const n = toNum(value);
  return n === null ? '' : `$${n.toFixed(0)}`;
}
