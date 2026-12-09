import type { ReactNode } from 'react';
import { NewsLevelBadge, RatingBadge, RATING_CONFIG } from '@/components/ui';
import type { SymbolSnapshot } from '@/services/symbolService';
import { DASH, fmtCount, fmtDaysAgo, fmtDecimal, toNum } from './symbolFormat';

export type SnapshotStatus = 'loading' | 'ready' | 'error';

interface SymbolKeyTilesProps {
  status: SnapshotStatus;
  /** El snapshot cuando `status === 'ready'`. */
  snapshot: SymbolSnapshot | null;
  onRetry: () => void;
}

const TILE_COUNT = 6;

const CARD_CLASS = 'rounded-xl border bg-white';
const CARD_STYLE = { borderColor: 'var(--c-border)' } as const;
const GRID_CLASS = 'grid h-full grid-cols-2 gap-3';

/**
 * Las seis tarjetas clave del modal de ticker (portfolios-backend#369), en
 * rejilla de 2 columnas × 3 filas: Rating, Smart Momentum, Trend Strength,
 * Trend Runway, Profit Factor y Noticias. Un dato ausente es «—» (nunca 0 ni
 * `NaN`); noticias sin fila es «Sin cobertura».
 *
 * Mientras el snapshot carga se pinta un esqueleto; si falla, un aviso con
 * «Reintentar» (el gráfico, que no depende del snapshot, sigue funcionando).
 */
export function SymbolKeyTiles({ status, snapshot, onRetry }: SymbolKeyTilesProps) {
  if (status === 'error' || (status === 'ready' && !snapshot)) {
    return (
      <div
        data-testid="symbol-snapshot-error"
        role="alert"
        className={`${CARD_CLASS} flex h-full min-h-[160px] flex-col items-center justify-center gap-3 p-6 text-center`}
        style={CARD_STYLE}
      >
        <p className="text-sm" style={{ color: 'var(--c-text-soft)' }}>
          No se pudieron cargar los indicadores de este símbolo.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#16304f] focus:outline-none focus:ring-2 focus:ring-[#1e3a5f] focus:ring-offset-2"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (status === 'loading' || !snapshot) {
    return (
      <div data-testid="symbol-tiles-skeleton" aria-busy="true" className={GRID_CLASS}>
        {Array.from({ length: TILE_COUNT }, (_, i) => (
          <div key={i} className={`${CARD_CLASS} flex min-h-[96px] flex-col gap-2.5 p-4`} style={CARD_STYLE}>
            <span className="h-3 w-20 animate-pulse rounded" style={{ background: 'var(--c-bg-softer)' }} />
            <span className="h-6 w-16 animate-pulse rounded" style={{ background: 'var(--c-bg-softer)' }} />
            <span className="h-3 w-24 animate-pulse rounded" style={{ background: 'var(--c-bg-softer)' }} />
          </div>
        ))}
      </div>
    );
  }

  const s = snapshot;
  const hasRating = s.rating !== null && s.rating !== undefined && s.rating in RATING_CONFIG;
  const hasRunway = toNum(s.trend_runway) !== null;
  const hasRunwayParts = toNum(s.price_runway) !== null || toNum(s.time_runway) !== null;
  const newsTop =
    s.news_top_title && s.news_top_url ? { title: s.news_top_title, url: s.news_top_url } : null;

  return (
    <div data-testid="symbol-key-tiles" className={GRID_CLASS}>
      <Tile
        testId="rating"
        label="Rating"
        value={hasRating ? <Sans><RatingBadge rating={s.rating} /></Sans> : DASH}
        note={hasRating ? fmtDaysAgo(s.days_since_rating) : null}
      />
      <Tile testId="smart-momentum" label="Smart Momentum" value={fmtDecimal(s.smart_momentum)} />
      <Tile testId="trend-strength" label="Trend Strength" value={fmtDecimal(s.trend_strength)} />
      <Tile
        testId="trend-runway"
        label="Trend Runway"
        value={fmtDecimal(s.trend_runway, 3)}
        note={
          hasRunway || hasRunwayParts
            ? `Price ${fmtDecimal(s.price_runway)} · Time ${fmtDecimal(s.time_runway)}`
            : null
        }
      />
      <Tile
        testId="profit-factor"
        label="Profit Factor"
        value={fmtDecimal(s.pf_hist)}
        note={fmtCount(s.n_trades, 'trade', 'trades')}
      />
      <Tile
        testId="news"
        label="Noticias"
        value={
          <Sans>
          <NewsLevelBadge
            level={s.news_level}
            score={s.news_score}
            evidence={s.news_evidence}
            nNotes30d={s.news_n_notes_30d}
            events7d={s.news_events_7d}
            date={s.news_date}
            topNews={newsTop}
          />
          </Sans>
        }
        note={fmtCount(s.news_n_notes_30d, 'nota', 'notas') ?? DASH}
      />
    </div>
  );
}

/** Los badges van en la tipografía de la interfaz, no en la monoespaciada del valor. */
function Sans({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center" style={{ fontFamily: 'var(--font-sans)' }}>
      {children}
    </span>
  );
}

function Tile({
  testId,
  label,
  value,
  note,
}: {
  testId: string;
  label: string;
  value: ReactNode;
  note?: string | null;
}) {
  return (
    <div
      data-testid={`symbol-tile-${testId}`}
      className={`${CARD_CLASS} flex min-h-[96px] flex-col justify-between gap-1.5 p-4`}
      style={CARD_STYLE}
    >
      <span
        data-testid="tile-label"
        className="text-[10.5px] font-semibold uppercase tracking-wider"
        style={{ color: 'var(--c-text-dim)' }}
      >
        {label}
      </span>
      <span
        data-testid="tile-value"
        className="flex min-h-[28px] items-center text-[22px] font-semibold leading-7"
        style={{
          color: 'var(--c-text)',
          fontFamily: 'var(--font-mono)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
      <span
        data-testid="tile-note"
        className="min-h-[16px] text-xs leading-4"
        style={{ color: 'var(--c-text-dim)' }}
      >
        {note ?? ''}
      </span>
    </div>
  );
}
