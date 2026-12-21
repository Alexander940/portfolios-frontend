import { apiClient } from '@/lib/axios';

export interface SymbolSearchResult {
  symbol_id: string;
  ticker: string;
  name: string;
  exchange: string | null;
  sector: string | null;
}

export interface PricePoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface PriceHistoryResponse {
  symbol_id: string;
  ticker: string;
  name: string;
  exchange: string | null;
  sector: string | null;
  period: string;
  prices: PricePoint[];
}

/**
 * Un `Decimal` del backend: Pydantic lo serializa como string ("143.9000").
 * Nunca se opera sobre él directamente; la coacción vive en
 * `components/symbol/symbolFormat.ts`.
 */
export type DecimalValue = string | number;

/**
 * Respuesta de `GET /symbols/{symbol_id}/snapshot` (portfolios-backend#368):
 * la fila del screener de ese símbolo (`ScreenerResultItem`) más los extras
 * del modal de ticker. Espejo de `SymbolSnapshotResponse`
 * (`app/schemas/symbol_snapshot.py`); `tests/e2e/fixtures/
 * symbol-snapshot.schema.json` es la copia del JSON Schema contra la que se
 * valida el fixture del spec.
 *
 * - `rating` ∈ {-3,-2,-1,1,2,3}; `news_level` ∈ alcista | neutral | bajista |
 *   sin_cobertura.
 * - `prev_close` está en la misma escala que `close`.
 * - Un símbolo sin filas abre igual: todo lo que no sea identidad llega `null`.
 */
export interface SymbolSnapshot {
  symbol_id: string;
  ticker: string;
  name: string;
  country: string | null;
  exchange: string | null;
  sector: string | null;
  /**
   * Moneda de cotización (#405/#408): `close`, `prev_close` y los precios del
   * gráfico están en ella; `market_cap` y `liquidity_usd_m`, siempre en
   * dólares. Ausente en un backend anterior → dólar.
   */
  currency?: string | null;
  rating: number | null;
  smart_momentum: DecimalValue | null;
  trend_strength: DecimalValue | null;
  retracement: DecimalValue | null;
  new_high_low: DecimalValue | null;
  days_since_rating: number | null;
  sm_long_points: DecimalValue | null;
  sm_short_points: DecimalValue | null;
  sm_long_pct: DecimalValue | null;
  sm_short_pct: DecimalValue | null;
  sm_long_ratio: DecimalValue | null;
  sm_short_ratio: DecimalValue | null;
  sm_long_peak_ratio: DecimalValue | null;
  sm_short_peak_ratio: DecimalValue | null;
  sm_ratio: DecimalValue | null;
  sm_pct: DecimalValue | null;
  sm_points: DecimalValue | null;
  sm_peak_ratio: DecimalValue | null;
  slope_clenow_90d: DecimalValue | null;
  slope_r2_90d: DecimalValue | null;
  slope_logreg_90d: DecimalValue | null;
  slope_tema_90d: DecimalValue | null;
  in_bull_cycle: boolean | null;
  bull_cycle_origin_price: DecimalValue | null;
  bull_cycle_origin_date: string | null;
  tracking_low: DecimalValue | null;
  bull_cycle_started: boolean | null;
  days_in_cycle: number | null;
  cycle_retracement_pct: DecimalValue | null;
  off_high_52w_pct: DecimalValue | null;
  trend_high: DecimalValue | null;
  trend_low: DecimalValue | null;
  fss: DecimalValue | null;
  price_runway: DecimalValue | null;
  time_runway: DecimalValue | null;
  trend_runway: DecimalValue | null;
  bull_origin_active: boolean | null;
  bear_origin_active: boolean | null;
  atr_spike: boolean | null;
  in_trade: boolean | null;
  trade_dir: number | null;
  trade: number | null;
  entry_price: DecimalValue | null;
  entry_date: string | null;
  entry_rating: number | null;
  best_rating_in_trade: number | null;
  trail_high: DecimalValue | null;
  trail_low: DecimalValue | null;
  sell_signal_fired: boolean | null;
  emergency_fired: boolean | null;
  n_trades: number | null;
  pf_hist: DecimalValue | null;
  pf_last_5: DecimalValue | null;
  pf_last_3: DecimalValue | null;
  pf_weighted: DecimalValue | null;
  pf_verdict: string | null;
  pf_low_confidence: boolean | null;
  pf_has_open_trade: boolean | null;
  pct_short_hist: DecimalValue | null;
  pct_short_last_5: DecimalValue | null;
  pct_short_last_3: DecimalValue | null;
  cycle_class_score: DecimalValue | null;
  cycle_class: string | null;
  effective_cycle_class: string | null;
  market_cap: DecimalValue | null;
  market_cap_category: string | null;
  pe_ratio: DecimalValue | null;
  peg_ratio_trailing: DecimalValue | null;
  peg_ratio_forward: DecimalValue | null;
  peg_ratio_forward_cagr: DecimalValue | null;
  ps_ratio: DecimalValue | null;
  pb_ratio: DecimalValue | null;
  pcf_ratio: DecimalValue | null;
  pd_ratio: DecimalValue | null;
  dividend_yield: DecimalValue | null;
  revenue_growth_3m: DecimalValue | null;
  revenue_growth_12m: DecimalValue | null;
  earnings_growth_3m: DecimalValue | null;
  earnings_growth_12m: DecimalValue | null;
  gross_margin: DecimalValue | null;
  operating_margin: DecimalValue | null;
  roe: DecimalValue | null;
  eps_trailing: DecimalValue | null;
  free_cash_flow_per_share: DecimalValue | null;
  free_cash_flow_ttm: DecimalValue | null;
  free_cash_flow_yield_ttm: DecimalValue | null;
  return_1w: DecimalValue | null;
  return_1m: DecimalValue | null;
  return_3m: DecimalValue | null;
  return_6m: DecimalValue | null;
  return_12m: DecimalValue | null;
  return_ytd: DecimalValue | null;
  sharpe_6m: DecimalValue | null;
  sharpe_12m: DecimalValue | null;
  liquidity_usd_m: DecimalValue | null;
  open: DecimalValue | null;
  high: DecimalValue | null;
  low: DecimalValue | null;
  close: DecimalValue | null;
  volume: number | null;
  pending_deal: boolean | null;
  deal_status: string | null;
  deal_acquirer: string | null;
  deal_payment_type: string | null;
  deal_price: DecimalValue | null;
  deal_exchange_ratio: DecimalValue | null;
  deal_announced_date: string | null;
  news_score: DecimalValue | null;
  news_level: string | null;
  news_evidence: DecimalValue | null;
  news_n_notes_30d: number | null;
  news_events_7d: string[];
  news_top_news_id: string | null;
  news_date: string | null;
  adx: DecimalValue | null;
  adxr: DecimalValue | null;
  mfi_14: DecimalValue | null;
  rvi: DecimalValue | null;
  aroon_oscillator: DecimalValue | null;
  atr: DecimalValue | null;
  atr_calm: DecimalValue | null;
  vmc_z_score: DecimalValue | null;
  tema_30: DecimalValue | null;
  maa: DecimalValue | null;
  kama_er: DecimalValue | null;
  volatility_252d: DecimalValue | null;
  implied_vol: DecimalValue | null;
  price_date: string | null;
  prev_close: DecimalValue | null;
  last_earnings_date: string | null;
  last_eps_surprise_pct: DecimalValue | null;
  news_top_title: string | null;
  news_top_url: string | null;
}

export async function searchSymbols(
  query: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<SymbolSearchResult[]> {
  const { data } = await apiClient.get<SymbolSearchResult[]>(
    '/symbols/search',
    { params: { q: query, limit }, signal },
  );
  return data;
}

export async function getPriceHistory(
  symbolId: string,
  period = '1y',
  signal?: AbortSignal,
): Promise<PriceHistoryResponse> {
  const { data } = await apiClient.get<PriceHistoryResponse>(
    `/symbols/${symbolId}/prices`,
    { params: { period }, signal },
  );
  return data;
}

export async function getSymbolSnapshot(
  symbolId: string,
  signal?: AbortSignal,
): Promise<SymbolSnapshot> {
  const { data } = await apiClient.get<SymbolSnapshot>(
    `/symbols/${symbolId}/snapshot`,
    { signal },
  );
  return data;
}
