import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  RefreshCw,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { CurrencyBadge, DealBadge, NewsLevelBadge } from '@/components/ui';
import { formatMoney, isUsd } from '@/lib/format';
import type { DealInfo } from '@/services/portfolioService';
import { useScreenerStore } from '../stores';
import {
  formatCellValue,
  formatRatingValue,
  getColumnPreset,
  getRatingConfig,
  isValidRating,
} from '../constants';
import type { Stock, TableColumn } from '../types';

interface ResultsTableProps {
  data: Stock[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

const PINNED_COLUMNS_COUNT = 2;

export function ResultsTable({
  data,
  isLoading,
  error,
  onRetry,
}: ResultsTableProps) {
  const sortBy = useScreenerStore((state) => state.sortBy);
  const sortOrder = useScreenerStore((state) => state.sortOrder);
  const toggleSort = useScreenerStore((state) => state.toggleSort);
  const columnPreset = useScreenerStore((state) => state.columnPreset);

  const preset = getColumnPreset(columnPreset);
  const columns = preset.columns;

  if (error) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center' }}>
        <AlertCircle
          size={36}
          color="var(--c-neg)"
          style={{ margin: '0 auto 12px' }}
        />
        <h3
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--c-text)',
            margin: '0 0 6px',
          }}
        >
          Error loading data
        </h3>
        <p style={{ color: 'var(--c-text-dim)', margin: '0 0 16px', fontSize: 13 }}>
          {error}
        </p>
        <button type="button" className="topbar-btn primary" onClick={onRetry}>
          <RefreshCw size={14} />
          Try again
        </button>
      </div>
    );
  }

  if (!isLoading && data.length === 0) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center' }}>
        <div
          style={{
            width: 56,
            height: 56,
            background: 'var(--c-bg-soft)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 12px',
          }}
        >
          <ArrowUpDown size={24} color="var(--c-text-dim)" />
        </div>
        <h3
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--c-text)',
            margin: '0 0 6px',
          }}
        >
          No results found
        </h3>
        <p style={{ color: 'var(--c-text-dim)', margin: 0, fontSize: 13 }}>
          Try adjusting your filters to find more stocks.
        </p>
      </div>
    );
  }

  // Cumulative left offsets for sticky pinned columns
  const pinnedOffsets: number[] = [];
  let accumulated = 0;
  for (let i = 0; i < Math.min(PINNED_COLUMNS_COUNT, columns.length); i++) {
    pinnedOffsets.push(accumulated);
    accumulated += parseWidth(columns[i].width);
  }

  return (
    <div className="card">
      <div style={{ overflow: 'auto', maxHeight: 'max(360px, calc(100vh - 280px))' }}>
        <table
          className="tbl"
          style={{ borderCollapse: 'separate', borderSpacing: 0 }}
        >
          <thead>
            <tr>
              {columns.map((column, idx) => {
                const pinned = idx < PINNED_COLUMNS_COUNT;
                return (
                  <TableHeader
                    key={column.key}
                    column={column}
                    sortBy={sortBy}
                    sortOrder={sortOrder}
                    onSort={toggleSort}
                    pinned={pinned}
                    pinnedLeft={pinned ? pinnedOffsets[idx] : undefined}
                    isLastPinned={pinned && idx === PINNED_COLUMNS_COUNT - 1}
                  />
                );
              })}
            </tr>
          </thead>

          <tbody>
            {isLoading
              ? Array.from({ length: 10 }).map((_, idx) => (
                  <TableRowSkeleton
                    key={idx}
                    columns={columns}
                    pinnedOffsets={pinnedOffsets}
                  />
                ))
              : data.map((stock) => (
                  <TableRow
                    key={stock.symbol_id}
                    stock={stock}
                    columns={columns}
                    pinnedOffsets={pinnedOffsets}
                  />
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function parseWidth(width: string | undefined): number {
  if (!width) return 120;
  const n = parseInt(width, 10);
  return Number.isNaN(n) ? 120 : n;
}

// =============================================================================
// Header
// =============================================================================

interface TableHeaderProps {
  column: TableColumn;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onSort: (field: string) => void;
  pinned: boolean;
  pinnedLeft?: number;
  isLastPinned: boolean;
}

function TableHeader({
  column,
  sortBy,
  sortOrder,
  onSort,
  pinned,
  pinnedLeft,
  isLastPinned,
}: TableHeaderProps) {
  const isSorted = sortBy === column.key;

  return (
    <th
      className={`${column.sortable ? 'sortable' : ''} ${isSorted ? 'sorted' : ''}`}
      style={{
        width: column.width,
        minWidth: column.width,
        textAlign:
          column.align === 'right'
            ? 'right'
            : column.align === 'center'
            ? 'center'
            : 'left',
        position: 'sticky',
        left: pinned ? pinnedLeft : undefined,
        top: 0,
        zIndex: pinned ? 12 : 10,
        borderRight: isLastPinned ? '1px solid var(--c-border)' : undefined,
        boxShadow: isLastPinned
          ? '2px 0 4px -2px rgba(16,24,40,0.06)'
          : undefined,
      }}
      onClick={() => column.sortable && onSort(column.key)}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        {column.label}
        {column.sortable && (
          <span className="sort-icon">
            {isSorted ? (
              sortOrder === 'asc' ? (
                <ArrowUp size={12} />
              ) : (
                <ArrowDown size={12} />
              )
            ) : (
              <ArrowUpDown size={12} />
            )}
          </span>
        )}
      </span>
    </th>
  );
}

// =============================================================================
// Row
// =============================================================================

interface TableRowProps {
  stock: Stock;
  columns: TableColumn[];
  pinnedOffsets: number[];
}

function TableRow({ stock, columns, pinnedOffsets }: TableRowProps) {
  return (
    <tr className="clickable">
      {columns.map((column, idx) => {
        const pinned = idx < PINNED_COLUMNS_COUNT;
        return (
          <TableCell
            key={column.key}
            stock={stock}
            column={column}
            pinned={pinned}
            pinnedLeft={pinned ? pinnedOffsets[idx] : undefined}
            isLastPinned={pinned && idx === PINNED_COLUMNS_COUNT - 1}
          />
        );
      })}
    </tr>
  );
}

// =============================================================================
// Cell
// =============================================================================

interface TableCellProps {
  stock: Stock;
  column: TableColumn;
  pinned: boolean;
  pinnedLeft?: number;
  isLastPinned: boolean;
}

function TableCell({
  stock,
  column,
  pinned,
  pinnedLeft,
  isLastPinned,
}: TableCellProps) {
  const style: React.CSSProperties = {
    width: column.width,
    minWidth: column.width,
    position: pinned ? 'sticky' : undefined,
    left: pinned ? pinnedLeft : undefined,
    background: 'var(--c-bg)',
    zIndex: pinned ? 5 : undefined,
    borderRight: isLastPinned ? '1px solid var(--c-border)' : undefined,
    boxShadow: isLastPinned
      ? '2px 0 4px -2px rgba(16,24,40,0.06)'
      : undefined,
    textAlign:
      column.align === 'right'
        ? 'right'
        : column.align === 'center'
        ? 'center'
        : 'left',
  };

  // Rating (numeric badge) — del motor ADE (precios ajustados por split).
  if (column.key === 'rating') {
    const raw = stock.rating;
    const valid = typeof raw === 'number' && isValidRating(raw);
    const config = valid ? getRatingConfig(raw) : null;
    return (
      <td style={style}>
        {valid && config ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 32,
              height: 22,
              padding: '0 6px',
              borderRadius: 11,
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              backgroundColor: config.color,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatRatingValue(raw)}
          </span>
        ) : (
          <span style={{ color: 'var(--c-text-dim)' }}>—</span>
        )}
      </td>
    );
  }

  // En adquisición (#185): badge + tooltip en vez de "Yes/No".
  if (column.key === 'pending_deal') {
    const deal = stockDeal(stock);
    return (
      <td style={style}>
        {deal ? (
          <DealBadge deal={deal} />
        ) : (
          <span style={{ color: 'var(--c-text-dim)' }}>—</span>
        )}
      </td>
    );
  }

  // Noticias (#271): badge de nivel + tooltip; la columna ordena por score.
  if (column.key === 'news_score') {
    return (
      <td style={style}>
        <NewsLevelBadge
          level={stock.news_level}
          score={stock.news_score}
          evidence={stock.news_evidence}
          nNotes30d={stock.news_n_notes_30d}
          events7d={stock.news_events_7d}
          date={stock.news_date}
        />
      </td>
    );
  }

  // New High / Low: precio extremo de la racha del rating. El lado lo da el
  // signo del rating (≥ +1 → es un high de la racha alcista; ≤ −1 → un low).
  if (column.key === 'new_high_low') {
    const price = stock.new_high_low !== null ? Number(stock.new_high_low) : null;
    const isBull = (stock.rating ?? 0) > 0;
    return (
      <td style={style}>
        {price !== null && Number.isFinite(price) ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '1px 8px',
              borderRadius: 100,
              background: `color-mix(in oklch, var(${isBull ? '--c-pos' : '--c-neg'}) 14%, transparent)`,
              color: `var(${isBull ? '--c-pos' : '--c-neg'})`,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            {isBull ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {/* #408: a level in pesos carries its code; dollars keep the bare number. */}
            {isUsd(stock.currency) ? price.toFixed(2) : formatMoney(price, stock.currency)}
          </span>
        ) : (
          <span style={{ color: 'var(--c-text-dim)' }}>—</span>
        )}
      </td>
    );
  }

  // Return / growth columns: colored by sign
  if (
    column.key.startsWith('return_') ||
    column.key.startsWith('revenue_growth') ||
    column.key.startsWith('earnings_growth')
  ) {
    const numValue = stock[column.key] as number | null;
    const colorClass =
      numValue === null || numValue === undefined
        ? 'dim'
        : numValue >= 0
        ? 'pos'
        : 'neg';
    return (
      <td className={colorClass} style={{ ...style, fontWeight: 500 }}>
        {formatCellValue(stock, column)}
      </td>
    );
  }

  // Ticker: bold
  if (column.key === 'ticker') {
    return (
      <td
        className="name-cell"
        style={{ ...style, fontWeight: 600, color: 'var(--c-text)' }}
      >
        {formatCellValue(stock, column)}
      </td>
    );
  }

  // Name: truncate (+ the M&A badge, which renders nothing without a deal —
  // relevant when the user turns the "Excluir en adquisición" toggle off).
  if (column.key === 'name') {
    const value = formatCellValue(stock, column);
    return (
      <td className="name-cell" style={style}>
        <span title={String(value)} style={{ color: 'var(--c-text-soft)' }}>
          {value}
        </span>
        <DealBadge deal={stockDeal(stock)} />
        {/* #408: non-dollar symbols are flagged with their quote currency. */}
        <CurrencyBadge currency={stock.currency} />
      </td>
    );
  }

  // Default cell
  return <td style={style}>{formatCellValue(stock, column)}</td>;
}

// =============================================================================
// Skeleton Row
// =============================================================================

interface TableRowSkeletonProps {
  columns: TableColumn[];
  pinnedOffsets: number[];
}

function TableRowSkeleton({
  columns,
  pinnedOffsets,
}: TableRowSkeletonProps) {
  return (
    <tr>
      {columns.map((column, idx) => {
        const pinned = idx < PINNED_COLUMNS_COUNT;
        const isLastPinned = pinned && idx === PINNED_COLUMNS_COUNT - 1;
        return (
          <td
            key={column.key}
            style={{
              width: column.width,
              minWidth: column.width,
              position: pinned ? 'sticky' : undefined,
              left: pinned ? pinnedOffsets[idx] : undefined,
              background: 'var(--c-bg)',
              zIndex: pinned ? 5 : undefined,
              borderRight: isLastPinned
                ? '1px solid var(--c-border)'
                : undefined,
            }}
          >
            <div
              style={{
                height: 16,
                width:
                  column.key === 'ticker'
                    ? 56
                    : column.key === 'name'
                    ? 128
                    : column.key === 'rating'
                    ? 24
                    : 64,
                background: 'var(--c-bg-softer)',
                borderRadius: 4,
                animation: 'pulse 1.6s ease-in-out infinite',
                marginLeft:
                  column.align === 'right'
                    ? 'auto'
                    : column.align === 'center'
                    ? 'auto'
                    : undefined,
                marginRight: column.align === 'center' ? 'auto' : undefined,
              }}
            />
          </td>
        );
      })}
    </tr>
  );
}

/** Rebuild the shared `DealInfo` shape from a row's flat deal columns (the
 *  screener returns them flat; the positions endpoint nests them). Returns null
 *  when the row carries no deal, so the badge renders nothing. Spread and close
 *  dates are not part of the screener response. */
function stockDeal(stock: Stock): DealInfo | null {
  if (!stock.pending_deal && !stock.deal_status) return null;
  return {
    status: stock.deal_status ?? 'pending',
    acquirer: stock.deal_acquirer,
    payment_type: stock.deal_payment_type,
    deal_price: stock.deal_price,
    exchange_ratio: stock.deal_exchange_ratio,
    announced_date: stock.deal_announced_date,
    expected_close_date: null,
    closed_date: null,
    spread_pct: null,
  };
}
