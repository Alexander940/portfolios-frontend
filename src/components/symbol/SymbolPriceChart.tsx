import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Loader2 } from 'lucide-react';
import type { PricePoint } from '@/services/symbolService';
import {
  directionColor,
  fmtAxisDate,
  fmtAxisPrice,
  fmtChange,
  fmtPrice,
  fmtVolume,
  priceChange,
} from './symbolFormat';
import { PERIODS, PERIOD_LABELS, type Period } from './symbolPeriods';

interface SymbolPriceChartProps {
  period: Period;
  onPeriodChange: (period: Period) => void;
  /** Barras del periodo; vacío mientras no hay respuesta. */
  prices: PricePoint[];
  isLoading: boolean;
  hasError: boolean;
  /** Moneda de las barras (#408); ausente → dólar. */
  currency?: string | null;
}

/**
 * Tarjeta del gráfico de precios: botones de periodo, variación del periodo,
 * área compacta (216 px) y la fila Apertura / Máximo / Mínimo / Volumen de la
 * última barra. Extraída de `SymbolModal` (portfolios-backend#369): los seis
 * periodos, el spinner, los estados de error / sin datos y el tooltip OHLCV
 * son los que ya tenía el modal.
 */
export function SymbolPriceChart({
  period,
  onPeriodChange,
  prices,
  isLoading,
  hasError,
  currency,
}: SymbolPriceChartProps) {
  const first = prices.length > 0 ? prices[0] : null;
  const last = prices.length > 0 ? prices[prices.length - 1] : null;
  const change = first && last ? priceChange(last.close, first.close) : null;
  const chartColor = directionColor(change?.direction === 'down' ? 'down' : 'up');

  return (
    <section
      data-testid="symbol-price-chart"
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-white p-4"
      style={{ borderColor: 'var(--c-border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => onPeriodChange(p)}
              className={`
                px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors
                ${
                  p === period
                    ? 'bg-[#1e3a5f] text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }
              `}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
        {change && (
          <span
            data-testid="symbol-period-change"
            data-direction={change.direction}
            className="text-sm font-semibold"
            style={{
              color: directionColor(change.direction),
              fontFamily: 'var(--font-mono)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {fmtChange(change)}
          </span>
        )}
      </div>

      <div className="h-[216px] w-full">
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
          </div>
        ) : hasError ? (
          <div className="h-full flex items-center justify-center text-sm text-gray-500">
            No se pudieron cargar los precios
          </div>
        ) : prices.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-gray-400">
            Sin datos de precios para este periodo
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={prices} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="symbolCloseGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" style={{ stopColor: chartColor, stopOpacity: 0.15 }} />
                  <stop offset="95%" style={{ stopColor: chartColor, stopOpacity: 0 }} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickFormatter={fmtAxisDate}
                minTickGap={40}
              />
              <YAxis
                domain={['auto', 'auto']}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickFormatter={(v: number) => fmtAxisPrice(v, currency)}
                width={52}
              />
              <Tooltip content={<ChartTooltip currency={currency} />} />
              <Area
                type="monotone"
                dataKey="close"
                stroke={chartColor}
                strokeWidth={2}
                fill="url(#symbolCloseGradient)"
                dot={false}
                animationDuration={500}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {last && (
        <div
          data-testid="symbol-chart-stats"
          className="flex flex-wrap gap-x-6 gap-y-1 border-t pt-3 text-xs"
          style={{ borderColor: 'var(--c-border)' }}
        >
          <Stat label="Apertura" value={fmtPrice(last.open, 2, currency)} />
          <Stat label="Máximo" value={fmtPrice(last.high, 2, currency)} />
          <Stat label="Mínimo" value={fmtPrice(last.low, 2, currency)} />
          <Stat label="Volumen" value={fmtVolume(last.volume)} />
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span style={{ color: 'var(--c-text-dim)' }}>{label}</span>
      <span
        className="font-semibold"
        style={{
          color: 'var(--c-text)',
          fontFamily: 'var(--font-mono)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
    </span>
  );
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: { payload: PricePoint }[];
  label?: string | number;
  currency?: string | null;
}

function ChartTooltip({ active, payload, label, currency }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="bg-white rounded-lg shadow-lg border border-gray-200 p-3 text-xs">
      <div className="font-semibold text-gray-900 mb-1">{label}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-gray-600">
        <span>Apertura</span><span className="text-right font-medium">{fmtPrice(p.open, 2, currency)}</span>
        <span>Máximo</span><span className="text-right font-medium">{fmtPrice(p.high, 2, currency)}</span>
        <span>Mínimo</span><span className="text-right font-medium">{fmtPrice(p.low, 2, currency)}</span>
        <span>Cierre</span><span className="text-right font-semibold text-gray-900">{fmtPrice(p.close, 2, currency)}</span>
        <span>Volumen</span><span className="text-right font-medium">{fmtVolume(p.volume)}</span>
      </div>
    </div>
  );
}
