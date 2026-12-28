import { Link } from 'react-router-dom';
import { fmtDate } from '@/lib/format';
import { SectionError, SectionLoading } from './SectionState';

export const MAX_ACTIVITY = 4;

export interface ActivityRow {
  id: string;
  /** ISO date. */
  date: string;
  what: string;
  detail: string;
}

interface ActivityCardProps {
  status: 'loading' | 'error' | 'ready';
  rows: ActivityRow[];
  onRetry: () => void;
  linkLabel: string;
  linkTo: string;
  emptyText: string;
}

/** Actividad reciente del elemento: sus últimos rebalanceos, del más nuevo al más viejo. */
export function ActivityCard({
  status,
  rows,
  onRetry,
  linkLabel,
  linkTo,
  emptyText,
}: ActivityCardProps) {
  const shown = [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_ACTIVITY);

  return (
    <section className="card" data-testid="home-activity">
      <div className="card-head">
        <h2 className="card-title">Recent activity</h2>
        <Link to={linkTo} className="home-link">
          {linkLabel}
        </Link>
      </div>
      {status === 'loading' && <SectionLoading label="Loading activity…" />}
      {status === 'error' && <SectionError what="the recent activity" onRetry={onRetry} />}
      {status === 'ready' && shown.length === 0 && (
        <div className="home-section-state" data-testid="home-activity-empty">
          {emptyText}
        </div>
      )}
      {status === 'ready' && shown.length > 0 && (
        <ul className="home-rows">
          {shown.map((r) => (
            <li key={r.id} className="home-row" data-testid="home-activity-row">
              <span className="home-row-date">{fmtDate(r.date)}</span>
              <span className="home-row-main">
                <span className="home-row-title">{r.what}</span>{' '}
                <span className="home-row-detail">{r.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
