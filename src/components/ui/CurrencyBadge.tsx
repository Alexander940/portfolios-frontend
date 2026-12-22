import { isUsd, normalizeCurrency } from '@/lib/format';

/**
 * Small chip with the quote currency of a non-dollar symbol ("COP"), so a
 * price in pesos is never read as dollars (portfolios-backend#408). Renders
 * nothing for dollars or when the backend sent no currency.
 */
export function CurrencyBadge({
  currency,
  title,
}: {
  currency: string | null | undefined;
  /** Tooltip; defaults to "Prices in <code>; market cap in USD". */
  title?: string;
}) {
  if (isUsd(currency)) return null;
  const code = normalizeCurrency(currency);
  const tip = title ?? `Prices in ${code}; market cap and liquidity in USD`;
  return (
    <span
      data-testid="currency-badge"
      title={tip}
      aria-label={tip}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        marginLeft: 4,
        padding: '1px 6px',
        borderRadius: 999,
        border: '1px solid var(--c-border)',
        background: 'var(--c-bg-softer)',
        color: 'var(--c-text-soft)',
        fontSize: 10,
        fontWeight: 600,
        lineHeight: '14px',
        whiteSpace: 'nowrap',
        verticalAlign: 'middle',
        cursor: 'help',
      }}
    >
      {code}
    </span>
  );
}
