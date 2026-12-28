import { useMemo } from 'react';
import { fmtDate } from '@/lib/format';
import type { PerformanceCurveResponse } from '@/services/portfolioService';
import type { RequestState } from '../useRequest';
import { RANGES, type RangeId } from '../ranges';
import { summarizeCurve } from './curveSummary';
import { num, signedPct } from './format';
import { SectionError, SectionLoading } from './SectionState';

const W = 1000;
const H = 220;
const TOP = 20;
const BOTTOM = 200;

function path(values: (number | null)[], lo: number, hi: number): string {
  const span = hi - lo || 1;
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    const y = BOTTOM - ((v - lo) / span) * (BOTTOM - TOP);
    d += `${pen ? 'L' : 'M'}${(i * step).toFixed(1)} ${y.toFixed(1)} `;
    pen = true;
  });
  return d.trim();
}

interface CurveCardProps {
  name: string;
  range: RangeId;
  onRange: (range: RangeId) => void;
  curve: RequestState<PerformanceCurveResponse> & { retry: () => void };
}

/** Curva del elemento contra el benchmark, en retorno acumulado del rango. */
export function CurveCard({ name, range, onRange, curve }: CurveCardProps) {
  const data = curve.status === 'ready' ? curve.data : null;
  const summary = summarizeCurve(data);
  const benchmark = data?.benchmark ?? 'SPY';

  const chart = useMemo(() => {
    const points = data?.points ?? [];
    if (points.length < 2) return null;
    const port = points.map((p) => num(p.portfolio_return_pct));
    const bench = points.map((p) => num(p.benchmark_return_pct));
    const all = [...port, ...bench].filter((v): v is number => v !== null);
    if (all.length === 0) return null;
    const lo = Math.min(...all, 0);
    const hi = Math.max(...all, 0);
    const line = path(port, lo, hi);
    return {
      port: line,
      area: line ? `${line} L${W} ${H} L0 ${H} Z` : '',
      bench: bench.some((v) => v !== null) ? path(bench, lo, hi) : '',
      ticks: [
        { top: TOP - 8, label: signedPct(hi, 0) },
        { top: (TOP + BOTTOM) / 2 - 8, label: signedPct((hi + lo) / 2, 0) },
        { top: BOTTOM - 8, label: signedPct(lo, 0) },
      ],
      from: points[0].date,
      to: points[points.length - 1].date,
    };
  }, [data]);

  return (
    <section className="card home-card-pad" data-testid="home-chart">
      <div className="home-chart-head">
        <div>
          <h2 className="card-title">Performance vs benchmark</h2>
          <div className="home-legend">
            <span className="home-legend-item">
              <span className="home-legend-line" aria-hidden="true" />
              <span className="home-legend-name">{name}</span>
              <b data-testid="home-chart-ret">{signedPct(summary.ret, 1)}</b>
            </span>
            <span className="home-legend-item">
              <span className="home-legend-line dashed" aria-hidden="true" />
              {benchmark}
              <b data-testid="home-chart-bench">{signedPct(summary.bench, 1)}</b>
            </span>
          </div>
        </div>
        <div className="home-ranges" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`home-range ${r === range ? 'on' : ''}`}
              aria-pressed={r === range}
              onClick={() => onRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {curve.status === 'loading' && <SectionLoading label="Loading the curve…" />}
      {curve.status === 'error' && (
        <SectionError what="the performance curve" onRetry={curve.retry} />
      )}
      {curve.status === 'ready' && !chart && (
        <div className="home-section-state" data-testid="home-chart-empty">
          No history in this range yet.
        </div>
      )}
      {curve.status === 'ready' && chart && (
        <>
          <div className="home-chart-plot">
            <svg
              role="img"
              aria-label={`Cumulative return of ${name} against ${benchmark} from ${fmtDate(
                chart.from,
              )} to ${fmtDate(chart.to)}`}
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="home-chart-svg"
            >
              <path
                d={`M0 ${TOP}H${W}M0 ${(TOP + BOTTOM) / 2}H${W}M0 ${BOTTOM}H${W}`}
                className="home-chart-grid"
                vectorEffect="non-scaling-stroke"
              />
              <path d={chart.area} className="home-chart-area" />
              {chart.bench && (
                <path
                  d={chart.bench}
                  className="home-chart-bench"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path d={chart.port} className="home-chart-port" vectorEffect="non-scaling-stroke" />
            </svg>
            {chart.ticks.map((t) => (
              <span key={t.top} className="home-chart-tick" style={{ top: t.top }}>
                {t.label}
              </span>
            ))}
          </div>
          <div className="home-chart-x">
            <span>{fmtDate(chart.from)}</span>
            <span>{fmtDate(chart.to)}</span>
          </div>
        </>
      )}
    </section>
  );
}
