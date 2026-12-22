import type { ReactNode } from 'react';
import { DealBadge, NewsLevelBadge, RatingBadge, RATING_CONFIG, normalizeNewsLevel } from '@/components/ui';
import { MARKET_CAP_CATEGORY_OPTIONS } from '@/features/screener/constants/filterDefinitions';
import { fmtDate, isUsd } from '@/lib/format';
import { shortTagDescription } from '@/lib/newsTaxonomy';
import type { DealInfo, DealPaymentType, DealStatus } from '@/services/portfolioService';
import type { SymbolSnapshot } from '@/services/symbolService';
import type { SnapshotStatus } from './SymbolKeyTiles';
import {
  DASH,
  fmtBool,
  fmtCompactUsd,
  fmtDecimal,
  fmtInteger,
  fmtMultiple,
  fmtPercent,
  fmtPoints,
  fmtPrice,
  fmtSigned,
  fractionToPct,
  signOf,
  toNum,
  type Direction,
  type Numeric,
} from './symbolFormat';
import { SYMBOL_PANELS, enumLabel, rowId, type PanelRow, type SnapshotField } from './symbolPanels';

interface SymbolIndicatorPanelsProps {
  status: SnapshotStatus;
  /** El snapshot cuando `status === 'ready'`. */
  snapshot: SymbolSnapshot | null;
}

const GRID_CLASS = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4';
const CARD_CLASS = 'min-w-0 rounded-xl border bg-white px-4 pb-2 pt-3.5';
const CARD_STYLE = { borderColor: 'var(--c-border)' } as const;
const TITLE_CLASS = 'mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#1e3a5f]';

/**
 * Los ocho paneles de indicadores del modal de ticker (portfolios-backend#370):
 * pinta el catálogo `symbolPanels.ts` en una rejilla de 4 columnas (2 en
 * tablet, 1 en móvil), cada panel como filas «etiqueta … valor».
 *
 * Mientras el snapshot carga se pinta un esqueleto. Si falló no se pinta nada:
 * el aviso (con «Reintentar») es uno solo y ya lo muestra `SymbolKeyTiles`.
 */
export function SymbolIndicatorPanels({ status, snapshot }: SymbolIndicatorPanelsProps) {
  if (status === 'error' || (status === 'ready' && !snapshot)) return null;

  if (status === 'loading' || !snapshot) {
    return (
      <div data-testid="symbol-panels-skeleton" aria-busy="true" className={GRID_CLASS}>
        {SYMBOL_PANELS.map((panel) => (
          <div
            key={panel.id}
            data-testid="symbol-panel-skeleton"
            className={`${CARD_CLASS} flex flex-col gap-3 pb-4`}
            style={CARD_STYLE}
          >
            <span className="h-3 w-28 animate-pulse rounded" style={{ background: 'var(--c-bg-softer)' }} />
            {panel.rows.map((row) => (
              <span
                key={rowId(row)}
                className="h-3 w-full animate-pulse rounded"
                style={{ background: 'var(--c-bg-softer)' }}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div data-testid="symbol-indicator-panels" className={GRID_CLASS}>
      {SYMBOL_PANELS.map((panel) => (
        <section
          key={panel.id}
          data-testid="symbol-panel"
          data-panel={panel.id}
          aria-label={panel.title}
          className={CARD_CLASS}
          style={CARD_STYLE}
        >
          <h3 data-testid="symbol-panel-title" className={TITLE_CLASS}>
            {panel.title}
          </h3>
          <dl className="m-0">
            {panel.rows.map((row, index) => (
              <Row key={rowId(row)} row={row} snapshot={snapshot} isFirst={index === 0} />
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

function toneColor(direction: Direction | 'none'): string {
  if (direction === 'up') return 'var(--c-pos)';
  if (direction === 'down') return 'var(--c-neg)';
  return 'var(--c-text)';
}

function Row({
  row,
  snapshot,
  isFirst,
}: {
  row: PanelRow;
  snapshot: SymbolSnapshot;
  isFirst: boolean;
}) {
  const { node, direction } = renderValue(row, snapshot);
  const toned = row.tone === 'sign';
  return (
    <div
      data-testid="symbol-panel-row"
      data-row={rowId(row)}
      className="flex min-w-0 items-center justify-between gap-3 py-[5px] text-[12.5px] leading-5"
      style={isFirst ? undefined : { borderTop: '1px solid var(--c-border)' }}
    >
      <dt data-testid="row-label" className="shrink-0" style={{ color: 'var(--c-text-dim)' }}>
        {row.label}
      </dt>
      <dd
        data-testid="row-value"
        data-tone={toned ? direction : undefined}
        // Solo el título de la nota se recorta; el resto de valores parte línea
        className={`m-0 min-w-0 text-right font-semibold ${
          row.format === 'newsLink' ? 'truncate' : 'break-words'
        }`}
        style={{
          color: toned ? toneColor(direction) : 'var(--c-text)',
          fontFamily: 'var(--font-mono)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {node}
      </dd>
    </div>
  );
}

/** Los badges van en la tipografía de la interfaz, no en la monoespaciada del valor. */
function Sans({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center align-middle" style={{ fontFamily: 'var(--font-sans)' }}>
      {children}
    </span>
  );
}

interface Rendered {
  node: ReactNode;
  /** Signo del valor (solo se usa si la fila tiene `tone: 'sign'`). */
  direction: Direction | 'none';
}

const plain = (node: ReactNode): Rendered => ({ node, direction: 'none' });

/** El campo como número coaccionable (`null` si no lo es). */
function numeric(s: SymbolSnapshot, field: SnapshotField | undefined): Numeric {
  if (!field) return null;
  const value = s[field];
  return typeof value === 'number' || typeof value === 'string' ? value : null;
}

function text(s: SymbolSnapshot, field: SnapshotField | undefined): string | null {
  if (!field) return null;
  const value = s[field];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function bool(s: SymbolSnapshot, field: SnapshotField): boolean | null {
  const value = s[field];
  return typeof value === 'boolean' ? value : null;
}

const MARKET_CAP_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  MARKET_CAP_CATEGORY_OPTIONS.map((o) => [o.value, o.label]),
);

const DEAL_STATUSES: readonly DealStatus[] = ['rumored', 'announced', 'pending', 'completed', 'terminated'];
const DEAL_PAYMENTS: readonly DealPaymentType[] = ['cash', 'stock', 'mixed'];

/** El deal pendiente del snapshot con la forma que espera `DealBadge`. */
function dealFromSnapshot(s: SymbolSnapshot): DealInfo {
  const status = DEAL_STATUSES.find((v) => v === s.deal_status) ?? 'pending';
  return {
    status,
    acquirer: s.deal_acquirer,
    payment_type: DEAL_PAYMENTS.find((v) => v === s.deal_payment_type) ?? null,
    deal_price: toNum(s.deal_price),
    exchange_ratio: toNum(s.deal_exchange_ratio),
    announced_date: s.deal_announced_date,
    expected_close_date: null,
    closed_date: null,
    spread_pct: null,
  };
}

function renderValue(row: PanelRow, s: SymbolSnapshot): Rendered {
  const signed = row.tone === 'sign';
  const aux = row.also?.[0];

  switch (row.format) {
    case 'rating': {
      const rating = toNum(numeric(s, row.field));
      if (rating === null || !(rating in RATING_CONFIG)) return plain(DASH);
      return plain(
        <Sans>
          <RatingBadge rating={rating} />
        </Sans>,
      );
    }
    case 'integer':
      return plain(fmtInteger(numeric(s, row.field)));
    case 'decimal':
      return plain(fmtDecimal(numeric(s, row.field), row.decimals ?? 2));
    case 'percent': {
      const pct = toNum(numeric(s, row.field));
      return { node: fmtPercent(pct, signed), direction: signOf(pct) };
    }
    case 'percentFromFraction': {
      const pct = fractionToPct(numeric(s, row.field));
      return { node: fmtPercent(pct, signed), direction: signOf(pct) };
    }
    case 'pointsDiffFromFraction': {
      const a = fractionToPct(numeric(s, row.field));
      const b = fractionToPct(numeric(s, aux));
      const diff = a === null || b === null ? null : a - b;
      return { node: fmtPoints(diff), direction: signOf(diff, 1) };
    }
    case 'multiple':
      return plain(fmtMultiple(numeric(s, row.field)));
    case 'money':
      // Precios por acción en la moneda del símbolo (#408); `marketCap`, en USD.
      return plain(fmtPrice(numeric(s, row.field), 2, s.currency));
    case 'reportMoney':
      // Moneda del reporte desconocida fuera del dólar: número sin símbolo.
      return plain(
        isUsd(s.currency)
          ? fmtPrice(numeric(s, row.field))
          : fmtDecimal(numeric(s, row.field), row.decimals ?? 2),
      );
    case 'marketCap': {
      const cap = fmtCompactUsd(numeric(s, row.field));
      const category = text(s, aux);
      if (cap === DASH || !category) return plain(cap);
      return plain(`${cap} · ${MARKET_CAP_CATEGORY_LABELS[category] ?? category}`);
    }
    case 'boolean':
      return plain(fmtBool(bool(s, row.field)));
    case 'date': {
      const iso = text(s, row.field);
      return plain(iso ? fmtDate(iso) : DASH);
    }
    case 'trade': {
      const inTrade = bool(s, row.field);
      if (inTrade === null) return plain(DASH);
      if (!inTrade) return plain('No');
      const dir = toNum(numeric(s, aux));
      return plain(dir === 1 ? 'Long' : dir === -1 ? 'Short' : 'Sí');
    }
    case 'enum': {
      const value = text(s, row.field);
      return plain(value && row.enum ? enumLabel(row.enum, value) : (value ?? DASH));
    }
    case 'newsLevel':
      return plain(
        <Sans>
          <NewsLevelBadge level={text(s, row.field)} score={numeric(s, aux)} />
        </Sans>,
      );
    case 'newsScore': {
      // Sin cobertura no es «cero neutral»: no hay score que mostrar
      const score = toNum(numeric(s, row.field));
      if (score === null || normalizeNewsLevel(text(s, aux)) === 'sin_cobertura') return plain(DASH);
      return { node: fmtSigned(score, 0), direction: signOf(score, 0) };
    }
    case 'newsEvents': {
      const value = s[row.field];
      const tags = Array.isArray(value) ? value : [];
      if (tags.length === 0) return plain(DASH);
      return plain(
        <span title={tags.map((tag) => `${tag}: ${shortTagDescription(tag)}`).join('\n')}>
          {tags.join(' · ')}
        </span>,
      );
    }
    case 'newsLink': {
      const title = text(s, row.field);
      const url = text(s, aux);
      if (!title) return plain(DASH);
      if (!url) return plain(<span title={title}>{title}</span>);
      return plain(
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={title}
          className="underline decoration-dotted underline-offset-2 hover:decoration-solid"
          style={{ color: 'var(--c-accent-text)', fontFamily: 'var(--font-sans)' }}
        >
          {title}
        </a>,
      );
    }
    case 'deal': {
      // Un símbolo sin ningún deal llega con `pending_deal: null` (el LEFT JOIN
      // del screener no encuentra fila): es «No», no un dato ausente.
      if (bool(s, row.field) !== true) return plain('No');
      return plain(
        <Sans>
          <DealBadge deal={dealFromSnapshot(s)} />
        </Sans>,
      );
    }
  }
}
