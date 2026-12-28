import type { PerformanceCurveResponse } from '@/services/portfolioService';
import { num } from './format';

export interface CurveSummary {
  /** Retorno del elemento en el rango, en %. */
  ret: number | null;
  /** Retorno del benchmark en el rango, en %. */
  bench: number | null;
  /** Retorno del último día del rango, en %. */
  day: number | null;
  lastDate: string | null;
  prevDate: string | null;
}

/** Cifras que las tarjetas leen de la curva del rango elegido. */
export function summarizeCurve(curve: PerformanceCurveResponse | null): CurveSummary {
  const points = curve?.points ?? [];
  if (points.length === 0) {
    return { ret: null, bench: null, day: null, lastDate: null, prevDate: null };
  }
  const last = points[points.length - 1];
  const prev = points.length > 1 ? points[points.length - 2] : null;
  const lastValue = num(last.portfolio_value);
  const prevValue = prev ? num(prev.portfolio_value) : null;
  return {
    ret: num(last.portfolio_return_pct),
    bench: curve?.benchmark_available === false ? null : num(last.benchmark_return_pct),
    day:
      lastValue !== null && prevValue !== null && prevValue !== 0
        ? (lastValue / prevValue - 1) * 100
        : null,
    lastDate: last.date,
    prevDate: prev?.date ?? null,
  };
}
