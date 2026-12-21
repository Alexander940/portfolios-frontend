/**
 * Human-readable text for the reasons the backend gives when a target name is
 * left out of a rebalance plan (`skipped[].reason`) or of a portfolio created
 * from the screener (`excluded[].reason`) — both surfaces share one vocabulary
 * (`PortfolioExcludedItem` / `RebalanceSkippedItem` in the backend).
 *
 * The backend may add reasons; an unknown one is shown as its own code rather
 * than as an empty string (portfolios-backend#408).
 */
const SKIP_REASON_LABELS: Record<string, string> = {
  no_price: 'no current price data',
  too_small: 'allocation too small to buy one share',
  // épica #175 — the name is the target of a pending acquisition.
  pending_deal: 'pending acquisition (M&A)',
  // #132 — layered weighting.
  sector_not_in_base: 'sector not in the reference base',
  below_floor: 'below the minimum position weight',
  zero_weight: 'weighting assigned it zero weight',
  // #404 / #408 — trades in a currency not enabled for portfolios.
  unsupported_currency: 'currency not enabled for portfolios',
};

export function skipReasonLabel(reason: string): string {
  return SKIP_REASON_LABELS[reason] ?? reason;
}
