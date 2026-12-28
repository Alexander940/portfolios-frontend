import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SymbolModal } from '@/components/symbol';
import { formatRatingLabel } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import {
  listAlertEvents,
  markEventsRead,
  notifyUnreadChanged,
} from '@/features/alerts/service';
import type { AlertEvent } from '@/features/alerts/types';
import { getRelevantEvents, type RelevantEvent } from '@/services/portfolioService';
import { useRequest } from '../useRequest';
import { SectionLoading } from '../sections/SectionState';

export const MAX_ALERT_ROWS = 6;
/** Se piden de más: el feed del portafolio trae también `mover`, que aquí no se muestra. */
const EVENTS_FETCH = 30;

type RowKind = 'alert' | 'trend' | 'deal';

const KIND_LABEL: Record<RowKind, string> = { alert: 'Alert', trend: 'Trend', deal: 'Deal' };

interface Row {
  id: string;
  kind: RowKind;
  ticker: string;
  text: string;
  date: string;
  unread: boolean;
  symbolId: string | null;
  name: string;
  alertEvent?: AlertEvent;
}

function rating(n: number | null): string {
  return n === null ? '—' : formatRatingLabel(n);
}

function eventText(e: RelevantEvent): string {
  if (e.event_type === 'deal') {
    const by = e.deal?.acquirer ? ` by ${e.deal.acquirer}` : '';
    return e.deal?.status && e.deal.status !== 'announced'
      ? `Acquisition${by}: ${e.deal.status}`
      : `Acquisition announced${by}`;
  }
  const verb = e.event_type === 'upgrade' ? 'Upgraded' : 'Downgraded';
  return `${verb} from ${rating(e.previous_rating)} to ${rating(e.current_rating)}`;
}

interface HomeAlertsPanelProps {
  /** Portafolio del elemento (el del tracker, si es un tracker). */
  portfolioId: string;
  /** "portfolio" | "tracker": texto del estado vacío. */
  ownerLabel: string;
  /** Posiciones del elemento: el feed del portafolio no trae `symbol_id`. */
  holdings?: { ticker: string; symbol_id: string; name: string }[];
}

/**
 * Lo último que se disparó o cambió en las posiciones del elemento elegido
 * (portfolios-backend#436): eventos de alertas + cambios de tendencia y deals.
 */
export function HomeAlertsPanel({ portfolioId, ownerLabel, holdings }: HomeAlertsPanelProps) {
  const alerts = useRequest(`alerts:${portfolioId}`, (signal) =>
    listAlertEvents({ portfolio_id: portfolioId, limit: MAX_ALERT_ROWS }, signal),
  );
  const events = useRequest(`events:${portfolioId}`, (signal) =>
    getRelevantEvents(
      { period: 'week', type: 'all', portfolio_id: portfolioId, limit: EVENTS_FETCH },
      signal,
    ),
  );
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  const [modal, setModal] = useState<{ symbolId: string; ticker: string; name: string } | null>(
    null,
  );

  const rows = useMemo(() => {
    const byTicker = new Map((holdings ?? []).map((h) => [h.ticker, h]));
    const out: Row[] = [];
    for (const a of alerts.data?.items ?? []) {
      out.push({
        id: `alert:${a.event_id}`,
        kind: 'alert',
        ticker: a.ticker,
        text: a.title,
        date: a.data_date,
        unread: !a.read_at && !readHere.has(a.event_id),
        symbolId: a.symbol_id,
        name: byTicker.get(a.ticker)?.name ?? a.ticker,
        alertEvent: a,
      });
    }
    for (const e of events.data?.items ?? []) {
      if (e.event_type === 'mover' || !e.as_of) continue;
      out.push({
        id: `${e.event_type}:${e.ticker}:${e.as_of}`,
        kind: e.event_type === 'deal' ? 'deal' : 'trend',
        ticker: e.ticker,
        text: eventText(e),
        date: e.as_of,
        unread: false,
        symbolId: byTicker.get(e.ticker)?.symbol_id ?? null,
        name: e.name,
      });
    }
    // Fecha descendente; `sort` es estable: a igual fecha, las alertas primero.
    return out.sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10))).slice(
      0,
      MAX_ALERT_ROWS,
    );
  }, [alerts.data, events.data, holdings, readHere]);

  const loading = alerts.status === 'loading' || events.status === 'loading';
  const bothFailed = alerts.status === 'error' && events.status === 'error';
  const oneFailed = !bothFailed && (alerts.status === 'error' || events.status === 'error');
  const retry = () => {
    if (alerts.status === 'error') alerts.retry();
    if (events.status === 'error') events.retry();
  };

  async function open(row: Row) {
    if (row.symbolId) setModal({ symbolId: row.symbolId, ticker: row.ticker, name: row.name });
    const event = row.alertEvent;
    if (!event || !row.unread) return;
    setReadHere((prev) => new Set(prev).add(event.event_id));
    try {
      await markEventsRead({ event_ids: [event.event_id] });
      notifyUnreadChanged();
    } catch {
      // No quedó leído en el servidor: la fila vuelve a su estado.
      setReadHere((prev) => {
        const next = new Set(prev);
        next.delete(event.event_id);
        return next;
      });
    }
  }

  const unreadCount = rows.filter((r) => r.unread).length;

  return (
    <section className="card" data-testid="home-alerts">
      <div className="card-head">
        <div>
          <h2 className="card-title">Alerts</h2>
          {unreadCount > 0 && (
            <div className="card-sub" data-testid="home-alerts-unread">
              {unreadCount} unread
            </div>
          )}
        </div>
        <Link to="/dashboard/alerts" className="home-link">
          Manage alerts
        </Link>
      </div>

      {loading && <SectionLoading label="Loading alerts…" />}
      {!loading && bothFailed && (
        <div className="home-section-state error" role="alert" data-testid="home-alerts-error">
          <span>Couldn&apos;t load the alerts.</span>
          <button type="button" className="home-link-btn" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      {!loading && oneFailed && (
        <div className="home-section-state error" role="alert" data-testid="home-alerts-partial">
          <span>
            {alerts.status === 'error'
              ? "Couldn't load your alert events; showing rating changes and deals only."
              : "Couldn't load rating changes and deals; showing your alert events only."}
          </span>
          <button type="button" className="home-link-btn" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      {!loading && !bothFailed && rows.length === 0 && (
        <div className="home-section-state" data-testid="home-alerts-empty">
          <span>No alerts on this {ownerLabel}.</span>
          <Link to="/dashboard/alerts" className="home-link">
            Create an alert
          </Link>
        </div>
      )}
      {!loading && rows.length > 0 && (
        <ul className="home-rows">
          {rows.map((row) => {
            const body = (
              <>
                <span className={`home-alert-kind ${row.kind}`}>{KIND_LABEL[row.kind]}</span>
                <span className="home-row-main">
                  <span className="home-alert-line">
                    {row.unread && (
                      <span className="home-alert-dot" data-testid="home-alert-unread">
                        <span className="home-sr-only">Unread. </span>
                      </span>
                    )}
                    <span className="home-ticker">{row.ticker}</span>
                    <span className="home-row-date-inline">{fmtDate(row.date.slice(0, 10))}</span>
                  </span>
                  <span className={`home-alert-text ${row.unread ? 'unread' : ''}`}>
                    {row.text}
                  </span>
                </span>
              </>
            );
            return (
              <li key={row.id} data-testid="home-alert-row" data-kind={row.kind}>
                {row.symbolId ? (
                  <button type="button" className="home-alert-row" onClick={() => void open(row)}>
                    {body}
                  </button>
                ) : (
                  <div className="home-alert-row">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {modal && (
        <SymbolModal
          isOpen
          onClose={() => setModal(null)}
          symbolId={modal.symbolId}
          ticker={modal.ticker}
          name={modal.name}
          exchange={null}
        />
      )}
    </section>
  );
}
