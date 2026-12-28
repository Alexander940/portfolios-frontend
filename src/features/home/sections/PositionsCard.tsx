import { Link } from 'react-router-dom';
import { CurrencyBadge, RatingBadge } from '@/components/ui';
import { fmtMoney, fmtPct } from '@/lib/format';
import type { PortfolioPositionDetailList } from '@/services/portfolioService';
import type { RequestState } from '../useRequest';
import { num, signedPct, tone } from './format';
import { SectionError, SectionLoading } from './SectionState';

export const TOP_POSITIONS = 6;

interface PositionsCardProps {
  title: string;
  /** "portfolio" | "tracker": sólo para el texto del estado vacío. */
  ownerLabel: string;
  linkLabel: string;
  linkTo: string;
  positions: RequestState<PortfolioPositionDetailList> & { retry: () => void };
}

/** Las posiciones de mayor peso del elemento (la API ya las ordena por peso). */
export function PositionsCard({
  title,
  ownerLabel,
  linkLabel,
  linkTo,
  positions,
}: PositionsCardProps) {
  const data = positions.status === 'ready' ? positions.data : null;
  const rows = (data?.items ?? []).slice(0, TOP_POSITIONS);
  const total = data ? Math.max(data.total, data.items.length) : 0;

  return (
    <section className="card" data-testid="home-positions">
      <div className="card-head">
        <div>
          <h2 className="card-title">{title}</h2>
          {data && total > 0 && (
            <div className="card-sub" data-testid="home-positions-count">
              {rows.length} of {total}, by weight
            </div>
          )}
        </div>
        <Link to={linkTo} className="home-link">
          {linkLabel}
        </Link>
      </div>

      {positions.status === 'loading' && <SectionLoading label="Loading positions…" />}
      {positions.status === 'error' && (
        <SectionError what="the positions" onRetry={positions.retry} />
      )}
      {data && rows.length === 0 && (
        <div className="home-section-state" data-testid="home-positions-empty">
          This {ownerLabel} has no positions yet.
        </div>
      )}
      {data && rows.length > 0 && (
        <div className="home-table-scroll">
          <table className="tbl home-positions-tbl">
            <thead>
              <tr>
                <th scope="col">Symbol</th>
                <th scope="col" className="num">Weight</th>
                <th scope="col" className="num">Value</th>
                <th scope="col" className="num">Since buy</th>
                <th scope="col" className="num">Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const pnl = num(p.unrealized_pnl_pct);
                return (
                  <tr key={p.position_id} data-testid="home-position-row">
                    <th scope="row" className="name-cell">
                      <span className="home-symbol">
                        <span className="home-ticker">{p.ticker}</span>
                        <CurrencyBadge currency={p.currency} />
                        <span className="home-company">{p.name}</span>
                      </span>
                    </th>
                    <td className="num">{fmtPct(p.weight_pct, 1)}</td>
                    <td className="num">{fmtMoney(p.current_value)}</td>
                    <td className={`num ${tone(pnl) ?? ''}`}>{signedPct(pnl, 1)}</td>
                    <td className="num">
                      <RatingBadge rating={p.current_rating} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
