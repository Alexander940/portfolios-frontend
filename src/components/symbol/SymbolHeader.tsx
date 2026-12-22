import type { DecimalValue } from '@/services/symbolService';
import { directionColor, fmtChange, fmtPrice, priceChange } from './symbolFormat';

interface SymbolHeaderProps {
  ticker: string;
  /** Nombre de la compañía; se omite si falta o repite el ticker. */
  name?: string | null;
  exchange?: string | null;
  sector?: string | null;
  /** Cierre de la última barra. */
  close: DecimalValue | null | undefined;
  /** Cierre de la barra anterior, en la misma escala que `close`. */
  prevClose: DecimalValue | null | undefined;
  /** El snapshot aún no respondió: precio y cambio del día en esqueleto. */
  isLoading: boolean;
  /** Moneda del precio (#408); ausente → dólar. */
  currency?: string | null;
}

const MONO = { fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' } as const;

/**
 * Cabecera del modal de ticker (portfolios-backend#369): ticker grande, nombre,
 * chips de exchange y sector, precio de la última barra y cambio del día
 * (`close` vs `prev_close`) en verde / rojo. Sin `prev_close` el cambio es «—».
 */
export function SymbolHeader({
  ticker,
  name,
  exchange,
  sector,
  close,
  prevClose,
  isLoading,
  currency,
}: SymbolHeaderProps) {
  const change = priceChange(close, prevClose);
  const direction = change?.direction ?? 'none';
  const showName = !!name && name.trim() !== '' && name.trim() !== ticker;

  return (
    <div
      data-testid="symbol-header"
      className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2
            data-testid="symbol-ticker"
            className="text-[28px] font-bold leading-none tracking-tight"
            style={{ color: 'var(--c-text)' }}
          >
            {ticker}
          </h2>
          {showName && (
            <span
              data-testid="symbol-name"
              className="truncate text-sm"
              style={{ color: 'var(--c-text-soft)' }}
            >
              {name}
            </span>
          )}
        </div>
        {(exchange || sector) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {exchange && <Chip testId="symbol-exchange" strong>{exchange}</Chip>}
            {sector && <Chip testId="symbol-sector">{sector}</Chip>}
          </div>
        )}
      </div>

      <div className="flex flex-col items-end gap-1">
        {isLoading ? (
          <>
            <span
              data-testid="symbol-price-skeleton"
              className="h-7 w-28 animate-pulse rounded"
              style={{ background: 'var(--c-bg-softer)' }}
            />
            <span
              className="h-4 w-36 animate-pulse rounded"
              style={{ background: 'var(--c-bg-softer)' }}
            />
          </>
        ) : (
          <>
            <span
              data-testid="symbol-price"
              className="text-[28px] font-semibold leading-none"
              style={{ ...MONO, color: 'var(--c-text)' }}
            >
              {fmtPrice(close, 2, currency)}
            </span>
            <span
              data-testid="symbol-day-change"
              data-direction={direction}
              className="text-sm font-semibold"
              style={{ ...MONO, color: directionColor(direction) }}
            >
              {change ? `${fmtChange(change)} hoy` : fmtChange(null)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

function Chip({
  children,
  testId,
  strong = false,
}: {
  children: string;
  testId: string;
  strong?: boolean;
}) {
  return (
    <span
      data-testid={testId}
      className={`rounded-md px-2 py-0.5 text-xs ${strong ? 'font-semibold' : 'font-medium'}`}
      style={{ background: 'var(--c-bg-softer)', color: 'var(--c-text-soft)' }}
    >
      {children}
    </span>
  );
}
