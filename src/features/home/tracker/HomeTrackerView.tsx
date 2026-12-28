import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { fmtDate, fmtMoney, toLocalDate } from '@/lib/format';
import { getPerformanceCurve, listPortfolioPositions } from '@/services/portfolioService';
import { getTracker, trackerRebalancesSource } from '@/features/tracker/service';
import type { TrackerStatus } from '@/features/tracker/types';
import { rangeStart, type RangeId } from '../ranges';
import { useRequest } from '../useRequest';
import { HomeAlertsPanel } from '../alerts/HomeAlertsPanel';
import { ActivityCard, type ActivityRow } from '../sections/ActivityCard';
import { CurveCard } from '../sections/CurveCard';
import { summarizeCurve } from '../sections/curveSummary';
import { KpiRow, type Kpi } from '../sections/KpiRow';
import { PositionsCard } from '../sections/PositionsCard';
import { num, signedPct, tone } from '../sections/format';

const STATUS_LABEL: Record<TrackerStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  error: 'Error',
};

/** Días desde los que un rebalanceo cuenta como próximo. */
export const DUE_SOON_DAYS = 7;

function daysBetween(fromIso: string, toIso: string): number {
  const ms = toLocalDate(toIso).getTime() - toLocalDate(fromIso).getTime();
  return Math.round(ms / 86_400_000);
}

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, '0')}`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

interface HomeTrackerViewProps {
  strategyId: string;
  /** Portafolio que materializa el tracker: de ahí salen la curva y las posiciones. */
  portfolioId: string;
  name: string;
  /** Hueco junto al título donde va la insignia de estado. */
  badgeSlot: HTMLElement | null;
}

/** Cuerpo de la home para un tracker fijado (portfolios-backend#435). */
export function HomeTrackerView({ strategyId, portfolioId, name, badgeSlot }: HomeTrackerViewProps) {
  const [range, setRange] = useState<RangeId>('YTD');

  const tracker = useRequest(`tracker:${strategyId}`, (signal) => getTracker(strategyId, signal));
  const positions = useRequest(`positions:${portfolioId}`, (signal) =>
    listPortfolioPositions(portfolioId, { sort_by: 'weight', sort_order: 'desc' }, signal),
  );
  const curve = useRequest(`curve:${portfolioId}:${range}`, (signal) =>
    getPerformanceCurve(portfolioId, { benchmark: 'SPY', start: rangeStart(range) }, signal),
  );
  // Toda la historia: la diferencia contra el benchmark desde el inicio y la última fecha de precios.
  const sinceStart = useRequest(`curve:${portfolioId}:all`, (signal) =>
    getPerformanceCurve(portfolioId, { benchmark: 'SPY' }, signal),
  );
  const rebalances = useRequest(`tracker-rebalances:${strategyId}`, () =>
    trackerRebalancesSource(strategyId).getIndex(),
  );

  const t = tracker.data;
  const all = summarizeCurve(sinceStart.data);
  const benchmark = sinceStart.data?.benchmark ?? 'SPY';
  const diff = all.ret !== null && all.bench !== null ? all.ret - all.bench : null;
  const totalPct = num(t?.pnl_total_pct);
  const trackerUrl = `/dashboard/strategy/${strategyId}`;

  const kpis: Kpi[] = [
    {
      id: 'return',
      label: 'Return since start',
      value: signedPct(totalPct, 1),
      tone: tone(totalPct),
      sub: t ? `Since ${fmtDate(t.started_at)}` : undefined,
    },
    {
      id: 'vs',
      label: `vs ${benchmark}`,
      value: diff === null ? '—' : `${signedPct(diff, 1).replace('%', '')} pts`,
      tone: tone(diff),
      sub:
        sinceStart.status === 'ready'
          ? all.bench !== null
            ? `${benchmark} ${signedPct(all.bench, 1)} in the same period`
            : `${benchmark} not available`
          : undefined,
    },
    {
      id: 'value',
      label: 'Value',
      value: t ? fmtMoney(t.total_value) : '—',
      sub: t && num(t.cash) !== null ? `${fmtMoney(t.cash)} in cash` : undefined,
    },
    {
      id: 'holdings',
      label: 'Holdings',
      value: t?.holdings_count !== undefined ? String(t.holdings_count) : '—',
    },
  ];

  // «Próximo» se mide contra la última fecha con precios, no contra el reloj.
  const asOf = all.lastDate ?? todayIso();
  const next = t?.next_rebalance_date ?? null;
  const daysLeft = next ? daysBetween(asOf, next) : null;
  const schedule =
    daysLeft === null ? 'none' : daysLeft <= DUE_SOON_DAYS ? 'soon' : 'on-schedule';

  const activity: ActivityRow[] = (rebalances.data?.items ?? []).map((r) => {
    const trades = (r.n_entries ?? 0) + (r.n_exits ?? 0) + (r.n_adjust ?? 0);
    return {
      id: String(r.seq),
      date: r.decision_date,
      what: r.skipped ? 'Rebalance skipped' : 'Rebalance',
      detail: r.skipped ? '' : plural(trades, 'trade', 'trades'),
    };
  });

  const notice =
    t?.status === 'paused'
      ? 'This tracker is paused: it is not being evaluated.'
      : t?.last_error
        ? `The last evaluation failed: ${t.last_error}`
        : null;

  return (
    <>
      {t &&
        badgeSlot &&
        createPortal(
          <span className={`home-status ${t.status}`} data-testid="home-tracker-status">
            {STATUS_LABEL[t.status] ?? t.status}
          </span>,
          badgeSlot,
        )}
      {tracker.status === 'error' && (
        <div className="home-notice error" role="alert" data-testid="home-tracker-error">
          <span>Couldn&apos;t load this tracker.</span>
          <button type="button" className="home-link-btn" onClick={tracker.retry}>
            Try again
          </button>
        </div>
      )}
      {notice && (
        <div
          className={`home-notice ${t?.status === 'paused' ? 'warn' : 'error'}`}
          role="status"
          data-testid="home-tracker-notice"
        >
          <span>{notice}</span>
          <Link to={trackerUrl} className="home-link">
            Open tracker
          </Link>
        </div>
      )}
      <KpiRow items={kpis} />
      <div className="home-cols">
        <div className="home-col-main">
          <CurveCard name={name} range={range} onRange={setRange} curve={curve} />
          <PositionsCard
            title="Top holdings"
            ownerLabel="tracker"
            linkLabel="All holdings"
            linkTo={trackerUrl}
            positions={positions}
          />
        </div>
        <div className="home-col-side">
          <HomeAlertsPanel
            portfolioId={portfolioId}
            ownerLabel="tracker"
            holdings={positions.data?.items}
          />
          <section className="card home-card-pad" data-testid="home-rebalance">
            <h2 className="card-title">Next rebalance</h2>
            {tracker.status === 'loading' && <p className="home-rebalance-note">Loading…</p>}
            {tracker.status === 'error' && (
              <p className="home-rebalance-note">Not available.</p>
            )}
            {t && (
              <>
                <div className="home-rebalance-date" data-testid="home-rebalance-date">
                  {next ? fmtDate(next) : 'Not scheduled'}
                </div>
                <p className="home-rebalance-note">
                  {schedule !== 'none' && (
                    <span
                      className={`home-chip ${schedule === 'soon' ? 'warn' : ''}`}
                      data-testid="home-rebalance-chip"
                    >
                      {schedule === 'soon' ? 'Due soon' : 'On schedule'}
                    </span>
                  )}{' '}
                  {daysLeft === null
                    ? 'This tracker has no rebalance date.'
                    : daysLeft > 0
                      ? `In ${plural(daysLeft, 'day', 'days')}, counted from ${fmtDate(asOf)}.`
                      : daysLeft === 0
                        ? `Today, ${fmtDate(asOf)}.`
                        : `${plural(-daysLeft, 'day', 'days')} overdue as of ${fmtDate(asOf)}.`}
                </p>
                <Link
                  to={trackerUrl}
                  className="home-btn-secondary"
                  data-testid="home-rebalance-action"
                >
                  See expected trades
                </Link>
              </>
            )}
          </section>
          <ActivityCard
            status={rebalances.status}
            rows={activity}
            onRetry={rebalances.retry}
            linkLabel="Rebalance history"
            linkTo={trackerUrl}
            emptyText="No rebalances yet."
          />
        </div>
      </div>
    </>
  );
}
