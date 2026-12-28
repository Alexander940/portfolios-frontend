import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtMoney } from '@/lib/format';
import {
  getPerformanceCurve,
  getPortfolio,
  listPortfolioPositions,
  listRebalanceHistory,
  type RebalanceHistoryItem,
} from '@/services/portfolioService';
import { rangeStart, type RangeId } from '../ranges';
import { useRequest } from '../useRequest';
import { HomeAlertsPanel } from '../alerts/HomeAlertsPanel';
import { ActivityCard, MAX_ACTIVITY, type ActivityRow } from '../sections/ActivityCard';
import { CurveCard } from '../sections/CurveCard';
import { summarizeCurve } from '../sections/curveSummary';
import { KpiRow, type Kpi } from '../sections/KpiRow';
import { PositionsCard } from '../sections/PositionsCard';
import { num, signedMoney, signedPct, tone, vsBenchmark } from '../sections/format';

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function rebalanceDetail(r: RebalanceHistoryItem): string {
  const d = r.diff_summary;
  const sells = (d?.exits ?? 0) + (d?.reductions ?? 0);
  const buys = (d?.entries ?? 0) + (d?.increases ?? 0);
  return `${plural(sells, 'sell', 'sells')}, ${plural(buys, 'buy', 'buys')}`;
}

/**
 * Cuerpo de la home para un portafolio fijado (portfolios-backend#434).
 * Cada sección pide lo suyo y falla por separado.
 */
export function HomePortfolioView({ portfolioId, name }: { portfolioId: string; name: string }) {
  const [range, setRange] = useState<RangeId>('YTD');

  const portfolio = useRequest(`portfolio:${portfolioId}`, (signal) =>
    getPortfolio(portfolioId, signal),
  );
  const positions = useRequest(`positions:${portfolioId}`, (signal) =>
    listPortfolioPositions(portfolioId, { sort_by: 'weight', sort_order: 'desc' }, signal),
  );
  const curve = useRequest(`curve:${portfolioId}:${range}`, (signal) =>
    getPerformanceCurve(portfolioId, { benchmark: 'SPY', start: rangeStart(range) }, signal),
  );
  const rebalances = useRequest(`rebalances:${portfolioId}`, (signal) =>
    listRebalanceHistory(portfolioId, { limit: MAX_ACTIVITY }, signal),
  );

  const summary = summarizeCurve(curve.data);
  const benchmark = curve.data?.benchmark ?? 'SPY';
  const items = positions.data?.items ?? null;
  const invested = items
    ? items.reduce((sum, p) => sum + (num(p.current_value) ?? 0), 0)
    : null;
  const pnl = items ? items.reduce((sum, p) => sum + (num(p.unrealized_pnl) ?? 0), 0) : null;
  const cost = invested !== null && pnl !== null ? invested - pnl : null;
  const pnlPct = pnl !== null && cost ? (pnl / cost) * 100 : null;
  const count = positions.data ? Math.max(positions.data.total, items?.length ?? 0) : null;

  const kpis: Kpi[] = [
    {
      id: 'value',
      label: 'Invested value',
      value: positions.status === 'ready' ? fmtMoney(invested) : '—',
      sub: count !== null ? plural(count, 'position', 'positions') : undefined,
    },
    {
      id: 'day',
      label: 'Day change',
      value: signedPct(summary.day),
      tone: tone(summary.day),
      sub: summary.prevDate ? `vs ${fmtDate(summary.prevDate)}` : undefined,
    },
    {
      id: 'return',
      label: `Return ${range}`,
      value: signedPct(summary.ret, 1),
      tone: tone(summary.ret),
      sub:
        curve.status === 'ready'
          ? vsBenchmark(
              summary.ret !== null && summary.bench !== null ? summary.ret - summary.bench : null,
              benchmark,
            )
          : undefined,
    },
    {
      id: 'pnl',
      label: 'Unrealized P&L',
      value: positions.status === 'ready' ? signedMoney(pnl) : '—',
      tone: tone(pnl),
      sub: pnlPct !== null ? `${signedPct(pnlPct, 1)} on cost` : undefined,
    },
  ];

  const detailUrl = `/dashboard/analysis/${portfolioId}`;
  const isViewer = portfolio.data?.permission === 'viewer';
  const activity: ActivityRow[] = (rebalances.data?.items ?? []).map((r) => ({
    id: r.rebalance_id,
    date: r.rebalance_date,
    what: 'Rebalance',
    detail: rebalanceDetail(r),
  }));

  return (
    <>
      <KpiRow items={kpis} />
      <div className="home-cols">
        <div className="home-col-main">
          <CurveCard name={name} range={range} onRange={setRange} curve={curve} />
          <PositionsCard
            title="Top positions"
            ownerLabel="portfolio"
            linkLabel="All positions"
            linkTo={detailUrl}
            positions={positions}
          />
        </div>
        <div className="home-col-side">
          <HomeAlertsPanel
            portfolioId={portfolioId}
            ownerLabel="portfolio"
            holdings={positions.data?.items}
          />
          <section className="card home-card-pad" data-testid="home-rebalance">
            <h2 className="card-title">Last rebalance</h2>
            {portfolio.status === 'loading' && (
              <p className="home-rebalance-note">Loading…</p>
            )}
            {portfolio.status === 'error' && (
              <p className="home-rebalance-note" role="alert">
                Couldn&apos;t load the portfolio.{' '}
                <button type="button" className="home-link-btn" onClick={portfolio.retry}>
                  Try again
                </button>
              </p>
            )}
            {portfolio.status === 'ready' && (
              <>
                <div className="home-rebalance-date" data-testid="home-rebalance-date">
                  {portfolio.data.last_rebalance_date
                    ? fmtDate(portfolio.data.last_rebalance_date)
                    : 'Never rebalanced'}
                </div>
                <p className="home-rebalance-note">
                  Portfolios are rebalanced on demand; there is no schedule.
                </p>
                {!isViewer && (
                  <Link
                    to={detailUrl}
                    className="home-btn-secondary"
                    data-testid="home-rebalance-action"
                  >
                    Preview rebalance
                  </Link>
                )}
              </>
            )}
          </section>
          <ActivityCard
            status={rebalances.status}
            rows={activity}
            onRetry={rebalances.retry}
            linkLabel="Rebalance history"
            linkTo={detailUrl}
            emptyText="No rebalances yet."
          />
        </div>
      </div>
    </>
  );
}
