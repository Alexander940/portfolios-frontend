import { fmtMoney, formatFxRate, formatMoney, showsLocalPrice } from '@/lib/format';

type Num = number | string | null | undefined;

export interface LocalPriceProps {
  /** Quote currency of the symbol (`symbols.currency`); absent → dollars. */
  currency?: string | null;
  /** Price in `currency`; `null` for dollar rows (or an older backend). */
  priceLocal?: Num;
  /** Applied rate, local units per dollar (`price = price_local / fx_rate`). */
  fxRate?: Num;
  /** The dollar price, shown in the tooltip next to the rate. */
  priceUsd?: Num;
}

/**
 * Price of a holding / order in its local currency (portfolios-backend#408):
 * "COP 2.650", with the applied rate on hover ("TRM 3.445,69 · $0.77").
 *
 * Renders `null` for dollar rows and when the backend sent no local price, so
 * the caller falls back to its historical dollar text (see `showsLocalPrice`).
 */
export function LocalPrice({ currency, priceLocal, fxRate, priceUsd }: LocalPriceProps) {
  if (!showsLocalPrice(currency, priceLocal)) return null;
  const text = formatMoney(priceLocal, currency);
  const rate = formatFxRate(fxRate, currency);
  const usd = priceUsd === null || priceUsd === undefined ? null : fmtMoney(priceUsd);
  const title = [rate, usd && usd !== '—' ? usd : null].filter(Boolean).join(' · ');
  return (
    <span
      data-testid="position-price-local"
      title={title || undefined}
      style={{ cursor: title ? 'help' : undefined, whiteSpace: 'nowrap' }}
    >
      {text}
    </span>
  );
}
