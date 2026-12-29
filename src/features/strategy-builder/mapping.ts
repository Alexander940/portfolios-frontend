// Constants + mapping between the UI form config and the backend StrategySpec,
// and adaptation of the backend backtest result into the results-view shape.
import { NEWS_LEVELS, NEWS_TAGS } from '@/lib/newsTaxonomy';
import {
  isCatalogFilter,
  isComparisonRule,
  isFilterGroup,
  isOpaqueEntry,
  type BacktestResultOut,
  type BuilderConfig,
  type Cadence,
  type ComparisonFieldsCatalog,
  type ComparisonOp,
  type ComparisonRule,
  type ComparisonSpec,
  type DateRange,
  type FilterGroup,
  type FilterOption,
  type FilterValueType,
  type FundamentalFilter,
  type Layer1Method,
  type Layer1Spec,
  type Layer3Method,
  type LayeredWeightingSpec,
  type Benchmark,
  type Currency,
  type Market,
  type MarketCapBucket,
  type OrGroupSpec,
  type PerformanceMetric,
  type RangeFilter,
  type RebalanceOn,
  type RebalanceSpec,
  type RuleEntry,
  type RuleSectionKey,
  type ScreenerFieldKey,
  type StrategySpec,
  type ThenByKey,
  type UniverseSpec,
  type WeightMethod,
} from './types';

// Company-size buckets (mirror the backend MarketCapCategory enum + thresholds).
export const MARKET_CAP_BUCKETS: { k: MarketCapBucket; label: string; hint: string }[] = [
  { k: 'mega', label: 'Mega', hint: '> $200B' },
  { k: 'large', label: 'Large', hint: '$10B–$200B' },
  { k: 'mid', label: 'Mid', hint: '$2B–$10B' },
  { k: 'small', label: 'Small', hint: '$300M–$2B' },
  { k: 'micro', label: 'Micro', hint: '$50M–$300M' },
  { k: 'nano', label: 'Nano', hint: '< $50M' },
];

// Catalog of screener fields the user can add as Selection-rules filters,
// grouped by category. `kind: 'pct'` is entered as a percentage and stored as a
// fraction (÷100); `ratio` is stored as-entered; `usd` is an absolute USD amount
// (entered raw, stored as-entered, shown abbreviated like $1.2B). Mirrors the
// backend's PIT_SAFE_QUARTERLY_FIELDS (Fundamentals) + PIT_SAFE_PERF_FIELDS.
export type FilterCategory =
  | 'Fundamentals'
  | 'Performance'
  | 'Trend'
  | 'Smart Momentum'
  | 'Trend Slopes'
  | 'Cycle & Trade'
  | 'Technical Indicators'
  | 'Price & Volume'
  | 'Classification'
  | 'Corporate Actions'
  | 'News';

/** Which builder section a filter may be added in. 'universe' = Additional rules
 *  (constrain the universe); 'selection' = Selection rules (post-universe phase);
 *  'hold' = Hold conditions (#310, `spec.hold_filters` — the full universe
 *  vocabulary, incl. the base fields the universe edits with its own controls). */
export type FilterSection = 'universe' | 'selection' | 'hold';

export interface ScreenerFilterDef {
  key: ScreenerFieldKey;
  label: string;
  /** Input/serialization type. Absent → 'range' (the 61 numeric filters). */
  type?: FilterValueType;
  /** Range unit transform: 'pct' enters % and stores ÷100; 'ratio'/'usd' as-entered.
   *  Only meaningful for type 'range'. */
  kind?: 'ratio' | 'pct' | 'usd';
  hint: string;
  category: FilterCategory;
  unit?: string; // shown in the chip/modal (e.g. '%'); margins are also ÷100 (kind 'pct')
  /** For type 'multiselect': which option list (from GET /screener/options) feeds it. */
  optionsKey?: 'sectors' | 'exchanges' | 'countries';
  /** For type 'multiselect' with a closed, known value set (not from
   *  /screener/options): the values offered verbatim. */
  staticOptions?: readonly string[];
  /** Sections this filter may be added in (default: all three). `country` and
   *  `market_cap_category` are hold-only rows: the universe edits them with
   *  dedicated controls (the market picker, the company-size picker). */
  sections?: FilterSection[];
  /** For type 'boolean': only a True value is meaningful (the backend gates on
   *  truthiness, so =False is a no-op). The modal renders an on/off, not Yes/No. */
  boolTrueOnly?: boolean;
}

/** Whether a filter is offered in a given section (default: all three). */
export function sectionAllows(def: ScreenerFilterDef, section: FilterSection): boolean {
  return (def.sections ?? ['universe', 'selection', 'hold']).includes(section);
}

export const SCREENER_FILTERS: ScreenerFilterDef[] = [
  // Fundamentals — PIT via fundamentals_quarterly.
  { key: 'pe_ratio', label: 'P/E ratio', kind: 'ratio', hint: 'Price / trailing earnings (TTM, at quarter-end price).', category: 'Fundamentals' },
  { key: 'ps_ratio', label: 'P/S ratio', kind: 'ratio', hint: 'Price / sales.', category: 'Fundamentals' },
  { key: 'pb_ratio', label: 'P/B ratio', kind: 'ratio', hint: 'Price / book value.', category: 'Fundamentals' },
  { key: 'pcf_ratio', label: 'P/CF ratio', kind: 'ratio', hint: 'Price / operating cash flow.', category: 'Fundamentals' },
  { key: 'gross_margin', label: 'Gross margin', kind: 'pct', hint: 'Gross profit / revenue.', category: 'Fundamentals', unit: '%' },
  { key: 'operating_margin', label: 'Operating margin', kind: 'pct', hint: 'Operating income / revenue.', category: 'Fundamentals', unit: '%' },
  // Growth + the remaining ratios — PIT via fundamentals_quarterly. Growth values
  // are fractions (entered as %). pd_ratio / free_cash_flow are per-quarter.
  { key: 'revenue_growth_3m', label: 'Revenue growth 3M', kind: 'pct', hint: 'Sequential QoQ revenue growth (this fiscal quarter vs the prior).', category: 'Fundamentals', unit: '%' },
  { key: 'revenue_growth_12m', label: 'Revenue growth 12M', kind: 'pct', hint: 'Annual revenue growth (fiscal year vs prior fiscal year — not TTM).', category: 'Fundamentals', unit: '%' },
  { key: 'earnings_growth_3m', label: 'Earnings growth 3M', kind: 'pct', hint: 'Sequential QoQ net-income growth.', category: 'Fundamentals', unit: '%' },
  { key: 'earnings_growth_12m', label: 'Earnings growth 12M', kind: 'pct', hint: 'Annual net-income growth (FY vs prior FY).', category: 'Fundamentals', unit: '%' },
  { key: 'eps_minus_rev_growth_3m', label: 'EPS − Rev growth 3M', kind: 'pct', hint: 'Earnings-growth minus revenue-growth gap (3M).', category: 'Fundamentals', unit: '%' },
  { key: 'eps_minus_rev_growth_12m', label: 'EPS − Rev growth 12M', kind: 'pct', hint: 'Earnings-growth minus revenue-growth gap (12M, FY).', category: 'Fundamentals', unit: '%' },
  { key: 'peg_ratio_trailing', label: 'PEG (trailing)', kind: 'ratio', hint: 'Period-end P/E ÷ annual earnings growth. NULL when P/E ≤ 0 or growth ≤ 0.', category: 'Fundamentals' },
  { key: 'pd_ratio', label: 'P/D ratio', kind: 'ratio', hint: 'Price / dividend (= 1 / dividend yield). Caveat: per-quarter, not annualized.', category: 'Fundamentals' },
  { key: 'free_cash_flow', label: 'Free cash flow', kind: 'usd', hint: 'Absolute free cash flow for the fiscal quarter (USD; e.g. 1e9 = $1B). Caveat: per-quarter, not TTM.', category: 'Fundamentals', unit: '$' },
  // Performance — PIT via the backfilled symbol_performance history. Returns are
  // percent (entered as-is, windows in trading days); sharpe is unitless.
  { key: 'return_1w', label: 'Return 1W', kind: 'ratio', hint: '1-week price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'return_1m', label: 'Return 1M', kind: 'ratio', hint: '1-month price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'return_3m', label: 'Return 3M', kind: 'ratio', hint: '3-month price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'return_6m', label: 'Return 6M', kind: 'ratio', hint: '6-month price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'return_12m', label: 'Return 12M', kind: 'ratio', hint: '12-month price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'return_ytd', label: 'Return YTD', kind: 'ratio', hint: 'Year-to-date price return, point-in-time.', category: 'Performance', unit: '%' },
  { key: 'sharpe_6m', label: 'Sharpe 6M', kind: 'ratio', hint: '6-month annualized Sharpe ratio.', category: 'Performance' },
  { key: 'sharpe_12m', label: 'Sharpe 12M', kind: 'ratio', hint: '12-month annualized Sharpe ratio.', category: 'Performance' },
  // ---- PIT-safe ade / ti / tr / price filters. Values are raw (kind 'ratio', no
  // ÷100) to match the screener + backend exactly; `unit` is display-only. ----
  // Trend / TrendRating (alias tr/ade). rating / smart_momentum / trend_strength
  // joined the catalog in issue #98 (their old dedicated universe knobs are gone —
  // strategies carry no default filters).
  { key: 'rating', label: 'Rating', kind: 'ratio', hint: 'TrendRating score, integers −3…+3 (e.g. min +1 = bullish only).', category: 'Trend' },
  { key: 'smart_momentum', label: 'Smart Momentum', kind: 'ratio', hint: 'Composite Smart-Momentum score of the current rating run.', category: 'Trend' },
  { key: 'trend_strength', label: 'Trend Strength', kind: 'ratio', hint: 'Strength score of the current rating run.', category: 'Trend' },
  { key: 'retracement', label: 'Retracement', kind: 'ratio', hint: 'Pullback within the current rating run.', category: 'Trend', unit: '%' },
  { key: 'days_since_rating', label: 'Days since rating', kind: 'ratio', hint: 'Trading days since the current rating started. Filter-only — not available as a ranking sort key.', category: 'Trend', unit: 'days' },
  // Smart Momentum (ADE variant, alias ade). Long side ≥ 0, short side ≤ 0.
  { key: 'sm_long_points', label: 'SM Long Points', kind: 'ratio', hint: 'Smart-Momentum long-side points (≥ 0 once the bull origin activates).', category: 'Smart Momentum' },
  { key: 'sm_short_points', label: 'SM Short Points', kind: 'ratio', hint: 'Smart-Momentum short-side points (≤ 0 once the bear origin activates).', category: 'Smart Momentum' },
  { key: 'sm_long_pct', label: 'SM Long %', kind: 'ratio', hint: 'Smart-Momentum long-side percent.', category: 'Smart Momentum', unit: '%' },
  { key: 'sm_short_pct', label: 'SM Short %', kind: 'ratio', hint: 'Smart-Momentum short-side percent.', category: 'Smart Momentum', unit: '%' },
  { key: 'sm_long_ratio', label: 'SM Long Ratio', kind: 'ratio', hint: 'Volatility-normalized long-side SM (points / ATR_Calm).', category: 'Smart Momentum' },
  { key: 'sm_short_ratio', label: 'SM Short Ratio', kind: 'ratio', hint: 'Volatility-normalized short-side SM.', category: 'Smart Momentum' },
  { key: 'sm_long_peak_ratio', label: 'SM Long Peak', kind: 'ratio', hint: 'Monotonic peak of the long-side SM ratio within the cycle.', category: 'Smart Momentum' },
  { key: 'sm_short_peak_ratio', label: 'SM Short Peak', kind: 'ratio', hint: 'Monotonic trough of the short-side SM ratio within the cycle.', category: 'Smart Momentum' },
  // 90d trend slopes (alias ade). The screener exposes Clenow + TEMA as filters.
  { key: 'slope_clenow_90d', label: 'Slope Clenow (90d)', kind: 'ratio', hint: 'Annualized exp-regression slope × R² over 90 sessions (Clenow momentum).', category: 'Trend Slopes' },
  { key: 'slope_tema_90d', label: 'Slope TEMA (90d)', kind: 'ratio', hint: '% velocity of the 90-session TEMA(20).', category: 'Trend Slopes' },
  // Bull cycle / retracement / trend extremes / FSS / trade machine (alias ade).
  { key: 'bull_cycle_origin_price', label: 'Bull Cycle Origin Price', kind: 'ratio', hint: 'Price where the current bull cycle started.', category: 'Cycle & Trade' },
  { key: 'tracking_low', label: 'Tracking Low', kind: 'ratio', hint: 'Lowest tracked price of the current cycle.', category: 'Cycle & Trade' },
  { key: 'days_in_cycle', label: 'Days in Cycle', kind: 'ratio', hint: 'Bars elapsed since the current cycle started.', category: 'Cycle & Trade', unit: 'bars' },
  { key: 'cycle_retracement_pct', label: 'Cycle Retracement %', kind: 'ratio', hint: 'Retracement from the bull-cycle high (≤ 0).', category: 'Cycle & Trade', unit: '%' },
  { key: 'off_high_52w_pct', label: 'Off 52w High %', kind: 'ratio', hint: 'Distance below the trailing 52-week high (≤ 0).', category: 'Cycle & Trade', unit: '%' },
  { key: 'trend_high', label: 'Trend High', kind: 'ratio', hint: 'Running max close since the cycle started (NULL out of cycle).', category: 'Cycle & Trade' },
  { key: 'trend_low', label: 'Trend Low', kind: 'ratio', hint: 'Running min close since the cycle started (NULL out of cycle).', category: 'Cycle & Trade' },
  { key: 'fss', label: 'FSS', kind: 'ratio', hint: 'Fortaleza Sub-Score ∈ [0,100] — structural Smart-Money memory + current momentum.', category: 'Cycle & Trade' },
  { key: 'price_runway', label: 'Price Runway', kind: 'ratio', hint: 'Price Runway ∈ [0.05, 0.95]: share of historical bull trends that rose further. 0.95 = just started; ≤ 0.14 = very mature; 0.05 = exhausted (NULL out of a bull run).', category: 'Cycle & Trade' },
  { key: 'time_runway', label: 'Time Runway', kind: 'ratio', hint: 'Time Runway ∈ [0.05, 0.95]: share of historical bull trends that lasted longer. 0.95 = just started; ≤ 0.30 = mature (NULL out of a bull run).', category: 'Cycle & Trade' },
  { key: 'trend_runway', label: 'Trend Runway', kind: 'ratio', hint: 'Trend Runway = (Time + Price Runway) / 2. High = room to continue, not strength; ≤ 0.12 = statistically exhausted (NULL out of a bull run).', category: 'Cycle & Trade' },
  { key: 'trade', label: 'Trade (+2 Long / -2 Short)', kind: 'ratio', hint: 'EL Plot7 trade state: +2 Long, -2 Short, 0 flat.', category: 'Cycle & Trade' },
  { key: 'trade_dir', label: 'Trade Direction', kind: 'ratio', hint: 'Open trade direction (+1 Long, -1 Short, 0 none).', category: 'Cycle & Trade' },
  // Technical indicators (alias ti).
  { key: 'adx', label: 'ADX', kind: 'ratio', hint: 'Average Directional Index (trend strength).', category: 'Technical Indicators' },
  { key: 'adxr', label: 'ADXR', kind: 'ratio', hint: 'ADX Rating (smoothed ADX).', category: 'Technical Indicators' },
  { key: 'mfi_14', label: 'MFI (14)', kind: 'ratio', hint: 'Money Flow Index, 14-period.', category: 'Technical Indicators' },
  { key: 'rvi', label: 'RVI', kind: 'ratio', hint: 'Relative Vigor Index.', category: 'Technical Indicators' },
  { key: 'aroon_oscillator', label: 'Aroon Oscillator', kind: 'ratio', hint: 'Aroon up - Aroon down.', category: 'Technical Indicators' },
  { key: 'atr', label: 'ATR', kind: 'ratio', hint: 'Average True Range (absolute volatility).', category: 'Technical Indicators' },
  { key: 'atr_calm', label: 'ATR Calm', kind: 'ratio', hint: 'Smoothed / normalized ATR (calmness).', category: 'Technical Indicators' },
  { key: 'vmc_z_score', label: 'VMC Z-Score', kind: 'ratio', hint: 'Volume-momentum composite z-score.', category: 'Technical Indicators' },
  { key: 'tema_30', label: 'TEMA (30)', kind: 'ratio', hint: 'Triple EMA, 30-period.', category: 'Technical Indicators' },
  { key: 'maa', label: 'MAA', kind: 'ratio', hint: 'Moving-average adaptive value.', category: 'Technical Indicators' },
  { key: 'kama_er', label: 'KAMA ER', kind: 'ratio', hint: 'Kaufman efficiency ratio.', category: 'Technical Indicators' },
  // Latest market bar (alias price; resolved as-of in a backtest).
  { key: 'open', label: 'Open', kind: 'ratio', hint: 'Latest bar open price.', category: 'Price & Volume', unit: 'USD' },
  { key: 'high', label: 'High', kind: 'ratio', hint: 'Latest bar high price.', category: 'Price & Volume', unit: 'USD' },
  { key: 'low', label: 'Low', kind: 'ratio', hint: 'Latest bar low price.', category: 'Price & Volume', unit: 'USD' },
  { key: 'close', label: 'Close', kind: 'ratio', hint: 'Latest bar close price (useful as a min-price / penny-stock filter).', category: 'Price & Volume', unit: 'USD' },
  { key: 'volume', label: 'Volume', kind: 'ratio', hint: 'Latest bar share volume.', category: 'Price & Volume' },
  // ---- batch 2: boolean / multiselect / daterange (PIT-safe ade & sym aliases) ----
  // Booleans (alias ade). new_high/new_low are TRUE-only toggles (backend gates on
  // truthiness; =False is a no-op). in_trade is excluded — the backtester force-gates
  // the universe to in_trade=True, so a user value would be silently overwritten.
  { key: 'new_high', label: 'At new high', type: 'boolean', boolTrueOnly: true, hint: 'Currently at a new high of the rating run (bullish streak). On/off — leaving it off does not add a filter.', category: 'Trend' },
  { key: 'new_low', label: 'At new low', type: 'boolean', boolTrueOnly: true, hint: 'Currently at a new low of the rating run (bearish streak). On/off. Note: usually empty in a long-only backtest.', category: 'Trend' },
  { key: 'in_bull_cycle', label: 'In bull cycle', type: 'boolean', hint: 'Currently inside an active bull cycle.', category: 'Cycle & Trade' },
  { key: 'bull_cycle_started', label: 'Bull cycle started', type: 'boolean', hint: 'The current bull cycle has started.', category: 'Cycle & Trade' },
  { key: 'bull_origin_active', label: 'Bull origin active', type: 'boolean', hint: 'Bull-origin latch is active.', category: 'Cycle & Trade' },
  { key: 'bear_origin_active', label: 'Bear origin active', type: 'boolean', hint: 'Bear-origin latch is active (can be true during a long).', category: 'Cycle & Trade' },
  { key: 'atr_spike', label: 'ATR spike', type: 'boolean', hint: 'Volatility-expansion (ATR spike) flagged.', category: 'Cycle & Trade' },
  // M&A (épica #175). LIVE-ONLY for now: the PIT linter rejects it in a backtest
  // until the backend has the deals history configured (MA_DEALS_HISTORY_FROM);
  // its rejection message is shown to the user verbatim.
  { key: 'exclude_pending_deals', label: 'Exclude pending acquisitions', type: 'boolean', boolTrueOnly: true, hint: 'Drop symbols with an announced/pending acquisition (M&A). Applies to LIVE tracking only for now — a backtest with this filter is rejected until the deals history is backfilled.', category: 'Corporate Actions' },
  // Date-range (alias ade). NULL out of cycle → implicitly excludes out-of-cycle names.
  { key: 'bull_cycle_origin_date', label: 'Bull cycle origin date', type: 'daterange', hint: 'Date the current bull cycle started (NULL out of cycle, so this excludes out-of-cycle names).', category: 'Cycle & Trade' },
  // Multiselect (alias sym; current-only classification — a documented PIT caveat).
  // `exchange` and `sector` are offered in all three sections (#375: the
  // universe sector is an ordinary Additional-rules row, multi-value and usable
  // inside an OR group). `country` is omitted (the market picker sets it, #428).
  { key: 'exchange', label: 'Exchange', type: 'multiselect', optionsKey: 'exchanges', hint: 'Listing exchange (e.g. NASDAQ, NYSE). Classification is current-only (not point-in-time).', category: 'Classification' },
  { key: 'sector', label: 'Sector', type: 'multiselect', optionsKey: 'sectors', hint: 'GICS / FMP sector. As an Additional rule it narrows the universe and therefore the Layer-1 sector weighting base. Classification is current-only (not point-in-time).', category: 'Classification' },
  // Hold-conditions-only rows (#310): the universe edits these with dedicated
  // controls (the market picker, the company-size picker), so they are not
  // offered as universe/selection rows — but `hold_filters` is its own screen
  // and «Copy from universe» brings them across.
  { key: 'country', label: 'Country', type: 'multiselect', optionsKey: 'countries', sections: ['hold'], hint: 'Listing country. Hold conditions only — the universe takes it from the market.', category: 'Classification' },
  { key: 'market_cap_category', label: 'Company size', type: 'multiselect', staticOptions: ['mega', 'large', 'mid', 'small', 'micro', 'nano'], sections: ['hold'], hint: 'Market-cap bucket (mega > $200B … nano < $50M). Hold conditions only — the universe uses its own company-size picker.', category: 'Classification' },
  // Indicador de noticias (épica #262, alias `news`, lag 1 día). Ambas secciones.
  // En un backtest el linter PIT lo rechaza hasta que el backend tenga
  // NEWS_INDICATOR_HISTORY_FROM; su mensaje se muestra tal cual (como M&A).
  // Opciones = copia local de la taxonomía del backend (src/lib/newsTaxonomy.ts).
  { key: 'news_level', label: 'News level', type: 'multiselect', staticOptions: NEWS_LEVELS, hint: '30-day news-flow level: alcista / neutral / bajista / sin_cobertura (a symbol without news is sin_cobertura). A backtest needs the news history (NEWS_INDICATOR_HISTORY_FROM) — otherwise it is rejected.', category: 'News' },
  { key: 'news_score', label: 'News score', kind: 'ratio', hint: '30-day news-flow score, −100…+100 (no news = 0). A backtest needs the news history (NEWS_INDICATOR_HISTORY_FROM).', category: 'News' },
  { key: 'news_evidence', label: 'News evidence', kind: 'ratio', hint: 'Sum of note weights behind the score (≥ 0; 0 = no coverage). A backtest needs the news history (NEWS_INDICATOR_HISTORY_FROM).', category: 'News' },
  { key: 'news_events_any', label: 'News events (any of)', type: 'multiselect', staticOptions: NEWS_TAGS, hint: 'Some note in the last 7 days carries at least one of these tags. A backtest needs the news history (NEWS_INDICATOR_HISTORY_FROM).', category: 'News' },
  { key: 'news_events_none', label: 'News events (none of)', type: 'multiselect', staticOptions: NEWS_TAGS, hint: 'No note in the last 7 days carries any of these tags (no news passes). A backtest needs the news history (NEWS_INDICATOR_HISTORY_FROM).', category: 'News' },
];

// Ordered category list for the add-selector's <optgroup>s.
export const FILTER_CATEGORIES: FilterCategory[] = [
  'Fundamentals',
  'Performance',
  'Trend',
  'Smart Momentum',
  'Trend Slopes',
  'Cycle & Trade',
  'Technical Indicators',
  'Price & Volume',
  'Classification',
  'Corporate Actions',
  'News',
];

/** Human-readable bounds for a Selection-rules chip: "5 – 20 %", "≥ 5", "≤ 20",
 *  or "any" when both bounds are blank. */
export function formatRange(min: number | '', max: number | '', unit?: string): string {
  const u = unit ? ` ${unit}` : '';
  if (min !== '' && max !== '') return `${min}${u} – ${max}${u}`;
  if (min !== '') return `≥ ${min}${u}`;
  if (max !== '') return `≤ ${max}${u}`;
  return 'any';
}

/** Abbreviate an absolute USD amount for a chip: $1.2B, $340.0M, $5.0K, $250. */
export function formatUsd(n: number): string {
  const a = Math.abs(n);
  const s = n < 0 ? '-' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  return `${s}$${a}`;
}

/** Chip display for an active filter's bounds: USD-abbreviated for `kind: 'usd'`,
 *  else the plain numeric range with the field's unit. */
export function formatFilterRange(
  min: number | '',
  max: number | '',
  def: ScreenerFilterDef,
): string {
  if (def.kind !== 'usd') return formatRange(min, max, def.unit);
  const f = (v: number | '') => (v === '' ? '' : formatUsd(Number(v)));
  const lo = f(min);
  const hi = f(max);
  if (lo && hi) return `${lo} – ${hi}`;
  if (lo) return `≥ ${lo}`;
  if (hi) return `≤ ${hi}`;
  return 'any';
}

/** Chip display for any active filter, dispatched on the catalog `type`. */
export function formatFilterValue(f: FundamentalFilter, def: ScreenerFilterDef): string {
  const type: FilterValueType = def.type ?? 'range';
  if (type === 'boolean') return f.value ? 'Yes' : 'No';
  if (type === 'multiselect') return f.values && f.values.length ? f.values.join(', ') : 'any';
  if (type === 'daterange') {
    const lo = f.dateMin || '';
    const hi = f.dateMax || '';
    if (lo && hi) return `${lo} – ${hi}`;
    if (lo) return `≥ ${lo}`;
    if (hi) return `≤ ${hi}`;
    return 'any';
  }
  return formatFilterRange(f.min ?? '', f.max ?? '', def);
}

/** Whether an active filter has no effective constraint (→ should be dropped). */
export function isEmptyFilter(f: FundamentalFilter, def: ScreenerFilterDef): boolean {
  const type: FilterValueType = def.type ?? 'range';
  if (type === 'boolean') return typeof f.value !== 'boolean';
  if (type === 'multiselect') return !(f.values && f.values.length);
  if (type === 'daterange') return !f.dateMin && !f.dateMax;
  return (f.min === '' || f.min == null) && (f.max === '' || f.max == null);
}

// Catalog lookup by key — cfgToSpec needs each active filter's `kind`/`type`.
const FIELD_BY_KEY = new Map(SCREENER_FILTERS.map((f) => [f.key, f]));

// UI-only id generator for a new OR group (issue #173). Never serialized —
// cfgToSpec builds the wire `{options: [...]}` shape straight from
// `group.options`, dropping `id` entirely. Not a crypto id: it only has to be
// unique within one form session (React key + edit-target lookup).
let groupIdSeq = 0;
export function newGroupId(): string {
  groupIdSeq += 1;
  return `grp_${Date.now().toString(36)}_${groupIdSeq}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---- comparisons (#384/#387): `left <op> right_field | right_value` ----

/** Backend cap on comparisons per screen (`MAX_COMPARISONS` in
 *  app/schemas/strategy.py). */
export const MAX_COMPARISONS = 20;

/** The four operators, in display order, with their symbol. The backend
 *  catalog (`GET /strategies/comparison-fields`) carries the same list; this
 *  copy lets a chip render while it loads or when it is unavailable. */
export const COMPARISON_OPERATORS: readonly { key: ComparisonOp; symbol: string }[] = [
  { key: 'gt', symbol: '>' },
  { key: 'gte', symbol: '≥' },
  { key: 'lt', symbol: '<' },
  { key: 'lte', symbol: '≤' },
];
const COMPARISON_OP_SYMBOL = new Map(COMPARISON_OPERATORS.map((o) => [o.key, o.symbol]));
const isComparisonOp = (v: unknown): v is ComparisonOp =>
  typeof v === 'string' && COMPARISON_OP_SYMBOL.has(v as ComparisonOp);
const COMPARISON_WIRE_KEYS: ReadonlySet<string> = new Set(['left', 'op', 'right_field', 'right_value']);

/** The local catalog entry of a field the form can put in a comparison (a
 *  numeric range filter), or `undefined`. Its `kind` decides the scale of the
 *  number: `pct` is entered in percent and stored as a fraction. */
export function comparisonFieldDef(key: string): ScreenerFilterDef | undefined {
  const def = FIELD_BY_KEY.get(key as ScreenerFieldKey);
  return def && (def.type ?? 'range') === 'range' ? def : undefined;
}

let comparisonIdSeq = 0;
/** UI-only id of a comparison (React key / edit target); never serialized. */
export function newComparisonId(): string {
  comparisonIdSeq += 1;
  return `cmp_${Date.now().toString(36)}_${comparisonIdSeq}_${Math.random().toString(36).slice(2, 7)}`;
}

/** One form comparison → its wire shape, or `null` when it is incomplete or
 *  invalid (no left field, a left field the local catalog doesn't know, no
 *  right side, a field against itself, a non-finite number) — the same «just
 *  don't emit it» posture as an empty filter; `ruleListError` flags it. A
 *  read-only comparison is written back verbatim (`raw`). The number goes from
 *  FORM units to STORED units: `pct` ÷100, rounded to 15 significant digits so
 *  1.1 % is 0.011, not 0.011000000000000001; every other kind as entered. */
export function comparisonToSpec(rule: ComparisonRule): ComparisonSpec | null {
  if (rule.readOnly && rule.raw) return rule.raw;
  const def = comparisonFieldDef(rule.left);
  if (!def || !isComparisonOp(rule.op)) return null;
  if ('field' in rule.right) {
    const right = rule.right.field;
    if (!right || right === rule.left || !comparisonFieldDef(right)) return null;
    return { left: rule.left, op: rule.op, right_field: right };
  }
  const v = rule.right.value;
  if (v === '' || v == null || !Number.isFinite(Number(v))) return null;
  const stored = def.kind === 'pct' ? Number((Number(v) / 100).toPrecision(15)) : Number(v);
  return { left: rule.left, op: rule.op, right_value: stored };
}

/** Exact-duplicate key of a wire comparison, as the backend's
 *  `Comparison.identity()`: "0.15" and 0.15 are the same number. */
function comparisonIdentity(c: ComparisonSpec): string {
  const v = c.right_value != null && c.right_value !== '' ? Number(c.right_value) : null;
  return JSON.stringify([c.left, c.op, c.right_field ?? null, v]);
}

/** A screen's (or an alternative's) comparison list in wire shape, in order,
 *  without the incomplete ones and without exact duplicates (first wins —
 *  the backend would 422 on a duplicate). */
function comparisonsToSpec(rules: ComparisonRule[]): ComparisonSpec[] {
  const seen = new Set<string>();
  const out: ComparisonSpec[] = [];
  for (const r of rules) {
    const wire = comparisonToSpec(r);
    if (!wire) continue;
    const id = comparisonIdentity(wire);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(wire);
  }
  return out;
}

/** One wire comparison (from a spec) → a form comparison. Editable when it is
 *  well formed and both fields are in the local catalog — the number then goes
 *  from STORED units to FORM units (`pct` ×100, 15 significant digits, so
 *  "0.07" loads as 7). Otherwise read-only, carrying `raw` so `cfgToSpec`
 *  writes it back untouched. */
export function specToComparison(raw: unknown): ComparisonRule {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const left = typeof c.left === 'string' ? c.left : '';
  const op: ComparisonOp = isComparisonOp(c.op) ? c.op : 'gt';
  const hasField = typeof c.right_field === 'string' && c.right_field !== '';
  const hasValue = c.right_value != null && c.right_value !== '';
  const num = hasValue && typeof c.right_value !== 'boolean' ? Number(c.right_value) : Number.NaN;
  const def = comparisonFieldDef(left);
  const editable =
    !!def &&
    isComparisonOp(c.op) &&
    hasField !== hasValue &&
    (hasField ? !!comparisonFieldDef(c.right_field as string) && c.right_field !== left : Number.isFinite(num)) &&
    Object.entries(c).every(([k, v]) => COMPARISON_WIRE_KEYS.has(k) || v == null);
  const id = newComparisonId();
  if (editable && def) {
    const right = hasField
      ? { field: c.right_field as string }
      : { value: def.kind === 'pct' ? Number((num * 100).toPrecision(15)) : num };
    return { kind: 'comparison', id, left, op, right };
  }
  return {
    kind: 'comparison',
    id,
    left,
    op,
    right: hasField ? { field: c.right_field as string } : { value: Number.isFinite(num) ? num : '' },
    readOnly: true,
    raw: raw as ComparisonSpec,
  };
}

/** Group key of `field` in the backend catalog: a `groups[].key`,
 *  `'number_only'`, or `undefined` when the catalog doesn't list it. */
export function comparisonGroupOf(catalog: ComparisonFieldsCatalog, field: string): string | undefined {
  if (catalog.number_only.includes(field)) return 'number_only';
  return catalog.groups.find((g) => g.fields.includes(field))?.key;
}

/** Fields `left` can be compared WITH (its unit group, minus itself), limited
 *  to the ones the form can edit (the local catalog). `[]` for a
 *  `number_only` or unlisted field: it only goes against a number. */
export function comparableFields(catalog: ComparisonFieldsCatalog, left: string): string[] {
  const group = catalog.groups.find((g) => g.fields.includes(left));
  if (!group || catalog.number_only.includes(left)) return [];
  return group.fields.filter((f) => f !== left && !!comparisonFieldDef(f));
}

/** Local catalog fields the backend accepts as a comparison's left side, in
 *  `SCREENER_FILTERS` order (the add-picker of #388). */
export function comparisonLeftFields(catalog: ComparisonFieldsCatalog): ScreenerFilterDef[] {
  const listed = new Set([...catalog.number_only, ...catalog.groups.flatMap((g) => g.fields)]);
  return SCREENER_FILTERS.filter((d) => listed.has(d.key) && !!comparisonFieldDef(d.key));
}

/** Why a comparison can't be saved, or `undefined`. Without `catalog` only the
 *  shape is checked; with it, also the units (same group, `number_only`
 *  against a number only). */
function comparisonProblem(c: ComparisonRule, catalog?: ComparisonFieldsCatalog | null): string | undefined {
  if (!c.left) return 'A comparison needs a field.';
  if (!comparisonFieldDef(c.left)) return `Unknown comparison field: ${c.left}.`;
  if ('field' in c.right) {
    if (!c.right.field) return `Comparison on ${fieldLabel(c.left)} needs a field to compare with.`;
    if (c.right.field === c.left) return `${fieldLabel(c.left)} can't be compared with itself.`;
    if (!comparisonFieldDef(c.right.field)) return `Unknown comparison field: ${c.right.field}.`;
    if (catalog) {
      const gl = comparisonGroupOf(catalog, c.left);
      const gr = comparisonGroupOf(catalog, c.right.field);
      if (gl === 'number_only' || gl === undefined) {
        return `${fieldLabel(c.left)} can only be compared with a number.`;
      }
      if (gr !== gl) {
        return `${fieldLabel(c.left)} and ${fieldLabel(c.right.field)} are in different units.`;
      }
    }
    return undefined;
  }
  const v = c.right.value;
  if (v === '' || v == null || !Number.isFinite(Number(v))) {
    return `Comparison on ${fieldLabel(c.left)} needs a number.`;
  }
  return undefined;
}

const fieldLabel = (key: string): string => FIELD_BY_KEY.get(key as ScreenerFieldKey)?.label ?? key;

/** Chip text of a comparison: "Gross margin ≥ 15 %", "Return 3M > Return 6M".
 *  A read-only one shows its fields' labels when known (else the raw key) and
 *  its stored number as it came. */
export function formatComparison(c: ComparisonRule): string {
  const sym = COMPARISON_OP_SYMBOL.get(c.op) ?? c.op;
  const left = fieldLabel(c.left);
  if ('field' in c.right) return `${left} ${sym} ${fieldLabel(c.right.field)}`;
  if (c.readOnly) {
    const raw = c.raw?.right_value;
    return `${left} ${sym} ${raw != null ? String(raw) : String(c.right.value)}`;
  }
  const def = comparisonFieldDef(c.left);
  const v = c.right.value;
  if (v === '') return `${left} ${sym} …`;
  if (def?.kind === 'usd') return `${left} ${sym} ${formatUsd(Number(v))}`;
  return `${left} ${sym} ${v}${def?.unit ? ` ${def.unit}` : ''}`;
}

// Options for the General-parameters "Performance" select (the metric the
// strategy is compared to the benchmark on).
export const PERFORMANCE_METRICS: { k: PerformanceMetric; label: string }[] = [
  { k: 'total_return', label: 'Total return' },
  { k: 'cagr', label: 'CAGR' },
  { k: 'sharpe', label: 'Sharpe' },
  { k: 'sortino', label: 'Sortino' },
  { k: 'calmar', label: 'Calmar' },
  { k: 'alpha', label: 'Alpha' },
  { k: 'max_drawdown', label: 'Max drawdown' },
];

// PIT-safe sortable fields (FIELD_MAPPING keys the backtester accepts as a
// selection.sort_by). The technical fields are point-in-time from ~1990; market_cap
// (symbol_valuation) and alpha (12m CAPM vs SPY, symbol_performance) from 2015.
export const SORT_FIELDS: { k: string; label: string }[] = [
  { k: 'rating', label: 'Rating' },
  { k: 'smart_momentum', label: 'Smart Momentum' },
  { k: 'trend_strength', label: 'Trend Strength' },
  { k: 'retracement', label: 'Retracement' },
  { k: 'sm_long_points', label: 'SM Long Points' },
  { k: 'slope_clenow_90d', label: '90d Momentum (Clenow)' },
  { k: 'fss', label: 'Fortaleza (FSS)' },
  { k: 'price_runway', label: 'Price Runway (remaining run-up)' },
  { k: 'time_runway', label: 'Time Runway (remaining time)' },
  { k: 'trend_runway', label: 'Trend Runway (upside potential)' },
  { k: 'adx', label: 'ADX' },
  { k: 'market_cap', label: 'Market Cap' },
  { k: 'alpha', label: 'Alpha (12M vs S&P)' },
  // Ranking key since the tiebreak cascade (#444): `sort_by` and `then_by`.
  { k: 'sharpe_6m', label: 'Sharpe 6M' },
  // Indicador de noticias (#268): en un backtest exige NEWS_INDICATOR_HISTORY_FROM.
  { k: 'news_score', label: 'News score' },
];

// Layer-3 intra-sector methods. `market_cap` is point-in-time via symbol_valuation
// (wired in the backtester); locked layers 1 & 2 are rendered separately.
/** Default reference-population size for the `top_marketcap` Layer-1 base — the
 *  top 700 by market cap, the population the TrendRating/MONICA "Market Neutral"
 *  step uses. */
export const DEFAULT_LAYER1_TOP_N = 700;

export const LAYER1_OPTIONS: { k: Layer1Method; n: string; d: string }[] = [
  {
    k: 'universe_marketcap',
    n: 'Share of the universe',
    d: "Each sector starts at its share of the filtered universe's total market cap.",
  },
  {
    k: 'top_marketcap',
    n: 'Share of the top N largest',
    d: 'Each sector starts at its share of the N biggest US stocks, ignoring your filters — the sector mix tracks the broad market.',
  },
];

export const LAYER3_OPTIONS: { k: Layer3Method; n: string; d: string }[] = [
  { k: 'equal', n: 'Equal weight', d: 'Each stock in a sector gets the same slice of that sector.' },
  { k: 'rating_weighted', n: 'Rating-weighted', d: 'Higher-rated names get more of their sector (γ sharpens the tilt).' },
  { k: 'inverse_atr_calm', n: 'Inverse volatility', d: 'Calmer (lower-ATR) names get more weight inside the sector.' },
  { k: 'market_cap', n: 'Market-cap weighted', d: 'Bigger names get more of their sector (point-in-time market cap).' },
];

// Fallback for the sector multiselect when GET /screener/options fails — the 11
// FMP sector names the backend and the DB use (`FMP_SECTORS` in the backend's
// app/services/sector_taxonomy.py), NOT GICS names (#376).
export const SECTORS_LIST = [
  'Basic Materials',
  'Communication Services',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Energy',
  'Financial Services',
  'Healthcare',
  'Industrials',
  'Real Estate',
  'Technology',
  'Utilities',
];

// Rating is numeric −3..+3 in this product (not letter grades).
export const RATING_OPTIONS = [3, 2, 1, 0, -1, -2, -3];

// Rebalance cadence + day-of-period options (Section 8, issue #158). `period_start`
// is the backend default (first trading day of the period — pre-#157 behavior).
export const CADENCE_OPTIONS: { k: Cadence; label: string }[] = [
  { k: 'weekly', label: 'Weekly' },
  { k: 'monthly', label: 'Monthly' },
  { k: 'quarterly', label: 'Quarterly' },
  { k: 'semiannual', label: 'Semiannual' },
  { k: 'annual', label: 'Annual' },
];
export const DEFAULT_REBALANCE_ON: RebalanceOn = 'period_start';
export const REBALANCE_ON_OPTIONS: { k: RebalanceOn; label: string }[] = [
  { k: 'period_start', label: 'Start of period' },
  { k: 'period_end', label: 'End of period' },
];

export const DEFAULT_CONFIG: BuilderConfig = {
  name: 'Untitled strategy',
  performanceMetric: 'total_return',
  market: 'US',
  universeSource: 'filters',
  basketId: null,
  companySizes: [],
  excluded: [],
  additionalRules: [],
  selectionFilters: [],
  holdFilters: [],
  minEr: 0.3,
  useTrailStop: true,
  trailAtrMult: 3,
  exitRatingLong: -1,
  sortBy: 'rating',
  sortOrder: 'desc',
  thenBy: [],
  topN: 25,
  perSector: false,
  maxPerSector: 5,
  weight: 'equal',
  layer1Method: 'universe_marketcap',
  layer1TopN: DEFAULT_LAYER1_TOP_N,
  layer3Method: 'equal',
  layer3Gamma: '',
  sectorDeltas: {},
  sectorCaps: {},
  maxPositionWeight: '',
  minPositionWeight: '',
  rebalance: 'monthly',
  rebalanceOn: DEFAULT_REBALANCE_ON,
  // Reglas de rebalanceo: TODAS apagadas por defecto — una estrategia que no las
  // toca produce el mismo spec (y el mismo content_hash) que antes de la épica.
  holdRankBuffer: '',
  prioritizeHeld: false,
  minHoldingDays: '',
  maxEntriesPerRebalance: '',
  maxTurnoverPct: '',
  cashBufferPct: '',
  // #282 (A-282-1, aprobada por el dueño): 0,5 % sugerido SÓLO en estrategias
  // nuevas — evita re-operar cada posición a su peso exacto en cada rebalanceo.
  // Es una sugerencia de ejecución, no un filtro. Las guardadas sin la cláusula
  // NO la heredan: specToConfig carga `pctFromFraction(undefined) → ''` y
  // normalizeCfg no la rellena en configs viejos (ver abajo).
  minTradePct: 0.5,
  driftBandPct: '',
  stopLossPct: '',
  trailingStopAtr: '',
  exitOnStalePriceDays: '',
  commission: 5,
  slippage: 8,
  startDate: '2019-01-01',
  endDate: '2024-01-01',
  oosSplit: 20,
  minTrades: 30,
};

/** Merge a (possibly older) saved config onto the current DEFAULT_CONFIG so
 *  fields added after it was saved — e.g. `additionalRules` — are always present.
 *  Strategies persisted before a field existed would otherwise crash the form
 *  or cfgToSpec. Idempotent on fresh configs. */
export function normalizeCfg(cfg: BuilderConfig): BuilderConfig {
  const saved = cfg as Partial<BuilderConfig> & {
    fundamentals?: FundamentalFilter[];
    minRating?: number;
    minTrendStrength?: number | '';
    minMomentum?: number | '';
    sector?: unknown;
  };
  // Legacy migration: the old single `fundamentals` array (which mapped into the
  // universe) becomes `additionalRules` — the same universe-constraining semantics.
  let additionalRules = Array.isArray(saved.additionalRules)
    ? saved.additionalRules
    : Array.isArray(saved.fundamentals)
      ? saved.fundamentals
      : [];
  // Legacy knob migration (issue #98): pre-catalog configs carried dedicated
  // universe knobs for these three; each becomes the equivalent Additional-rules
  // row (min-only, exactly what the knob serialized).
  const legacyKnobs: [ScreenerFieldKey, number | '' | undefined][] = [
    ['rating', saved.minRating],
    ['trend_strength', saved.minTrendStrength],
    ['smart_momentum', saved.minMomentum],
  ];
  for (const [key, v] of legacyKnobs) {
    if (
      typeof v === 'number' &&
      !additionalRules.some((f) => isCatalogFilter(f) && f.key === key)
    ) {
      additionalRules = [...additionalRules, { key, type: 'range', min: v, max: '' }];
    }
  }
  // Legacy single-sector control (#375): a draft saved before the sector became
  // a universe catalog row carries `sector: 'Technology'` → the equivalent
  // multiselect row (unless one is already there). The prop is stripped below.
  if (
    typeof saved.sector === 'string' &&
    saved.sector !== '' &&
    !additionalRules.some((f) => isCatalogFilter(f) && f.key === 'sector')
  ) {
    additionalRules = [
      ...additionalRules,
      { key: 'sector', type: 'multiselect', values: [saved.sector] },
    ];
  }
  const selectionFilters = Array.isArray(saved.selectionFilters) ? saved.selectionFilters : [];
  // #310: configs saved before the hold conditions have no key → none.
  const holdFilters = Array.isArray(saved.holdFilters) ? saved.holdFilters : [];
  // `sectorDeltas` was added with layered weighting; an older config lacks it.
  const sectorDeltas =
    saved.sectorDeltas && typeof saved.sectorDeltas === 'object' ? saved.sectorDeltas : {};
  // `sectorCaps` was added after per-sector tilts; an older config lacks it.
  const sectorCaps =
    saved.sectorCaps && typeof saved.sectorCaps === 'object' ? saved.sectorCaps : {};
  // `rebalanceOn` was added with Section 8 (#158); every one of the 21 previously
  // saved strategies lacks it. Validate rather than trust `...cfg` below — a
  // stray/garbage value must still fall back to the backend default instead of
  // reaching cfgToSpec and serializing something the backend rejects.
  const rebalanceOn: RebalanceOn =
    saved.rebalanceOn === 'period_start' || saved.rebalanceOn === 'period_end'
      ? saved.rebalanceOn
      : DEFAULT_REBALANCE_ON;
  // #282: the 0.5 % `minTradePct` default is for NEW strategies only. A config
  // saved before the field existed has no key at all — it ran without the rule,
  // so it must stay off ('') instead of inheriting DEFAULT_CONFIG's suggestion
  // (that would silently change its spec and content_hash on the next run).
  const minTradePct: number | '' = 'minTradePct' in saved ? (saved.minTradePct ?? '') : '';
  // #296: configs saved before the basket universe (local `sb-strategies`
  // drafts too) have neither field → the pre-#296 'filters' universe. Validate
  // rather than trust `...cfg`: a garbage value must not reach cfgToSpec.
  const universeSource: BuilderConfig['universeSource'] =
    saved.universeSource === 'basket' ? 'basket' : 'filters';
  const basketId =
    typeof saved.basketId === 'string' && saved.basketId !== '' ? saved.basketId : null;
  // «Index weight» needs a basket universe (backend 422 otherwise).
  const weight: WeightMethod =
    saved.weight === 'basket_weight' && universeSource !== 'basket'
      ? 'equal'
      : (saved.weight ?? DEFAULT_CONFIG.weight);
  // #428: configs saved before the market picker have no key → the US (the
  // only market until then). Validated, like `universeSource`.
  const market: Market = saved.market === 'CO' ? 'CO' : 'US';
  // #447: configs saved before the «Then by» rows have no key → no rows.
  const thenBy = readThenBy(saved.thenBy);
  const out = {
    ...DEFAULT_CONFIG,
    ...cfg,
    thenBy,
    additionalRules,
    selectionFilters,
    holdFilters,
    sectorDeltas,
    sectorCaps,
    rebalanceOn,
    minTradePct,
    universeSource,
    basketId,
    weight,
    market,
  };
  // Strip the migrated knob props so the knob→row migration above runs at most
  // once per stored config (a re-normalize must not resurrect a deleted row).
  const rec = out as Record<string, unknown>;
  delete rec.minRating;
  delete rec.minTrendStrength;
  delete rec.minMomentum;
  delete rec.sector;
  return out;
}

/** Convert one filter's value into a `[key, value]` screen entry, dispatched on
 *  the catalog `type` (range % margins stored ÷100, boolean, multiselect
 *  (string[]), daterange) — or `null` when the filter is out-of-section
 *  (a safety net for the section-restricted rows, e.g. the hold-only
 *  `country` / `market_cap_category`) or carries no effective
 *  constraint. The single conversion both `addFilters` (a flat screen) and an
 *  OR group's per-option mini-screen build from. */
function filterToEntry(
  f: FundamentalFilter,
  section: FilterSection,
): [ScreenerFieldKey, unknown] | null {
  const meta = FIELD_BY_KEY.get(f.key);
  if (!meta || !sectionAllows(meta, section)) return null;
  const type: FilterValueType = meta.type ?? 'range';
  if (type === 'boolean') {
    return typeof f.value === 'boolean' ? [f.key, f.value] : null;
  }
  if (type === 'multiselect') {
    return f.values && f.values.length ? [f.key, [...f.values]] : null;
  }
  if (type === 'daterange') {
    const dr: DateRange = {};
    if (f.dateMin) dr.min = f.dateMin;
    if (f.dateMax) dr.max = f.dateMax;
    return dr.min !== undefined || dr.max !== undefined ? [f.key, dr] : null;
  }
  const div = meta.kind === 'pct' ? 100 : 1;
  const range: RangeFilter = {};
  if (f.min !== '' && f.min != null) range.min = Number(f.min) / div;
  if (f.max !== '' && f.max != null) range.max = Number(f.max) / div;
  return range.min !== undefined || range.max !== undefined ? [f.key, range] : null;
}

/** Write each active LOOSE filter onto a screen object (universe, the
 *  selection-phase screen, or one OR-group option), dispatched via
 *  `filterToEntry`. Two rules for the SAME field would otherwise collapse
 *  into one screen key — issue #173's dup-key fix: the FIRST rule for a field
 *  wins and later ones for that key are silently ignored here (deterministic,
 *  same as before this fix was in place — the difference is `addRuleEntries`
 *  now makes that state impossible to save at the top level: see
 *  `findDuplicateRuleKeys`, wired into the form's validation). Shared by
 *  `addRuleEntries` (top-level rules) and `buildOrGroup` (one option's own
 *  small AND'd field set) so every screen in the spec encodes identically. */
function addFilters(
  target: UniverseSpec,
  filters: FundamentalFilter[],
  section: FilterSection,
): void {
  const t = target as Record<string, unknown>;
  for (const f of filters) {
    const entry = filterToEntry(f, section);
    if (!entry) continue;
    const [key, value] = entry;
    if (!(key in t)) t[key] = value;
  }
}

/** Write one OR alternative onto its mini-screen (#386): catalog filters go
 *  through `filterToEntry` exactly like `addFilters` (same first-wins rule for
 *  a repeated key), and an opaque entry is written back verbatim — it is a
 *  condition the form cannot edit here, so its value must survive a save
 *  untouched. Entries are written in the alternative's own order, which
 *  `screenToOption` takes from the original spec. */
//  Comparisons (#387) go into the option's own `comparisons` list, created at
//  the position of the first one — so an alternative read from a spec keeps
//  its key order — de-duplicated and without the incomplete ones
//  (`comparisonToSpec`).
function addOptionEntries(target: UniverseSpec, option: FilterOption, section: FilterSection): void {
  const t = target as Record<string, unknown>;
  const comparisons = option.filter(isComparisonRule);
  for (const e of option) {
    if (isComparisonRule(e)) {
      if (!('comparisons' in t)) {
        const list = comparisonsToSpec(comparisons);
        if (list.length) t.comparisons = list;
      }
      continue;
    }
    if (isOpaqueEntry(e)) {
      if (!(e.key in t)) t[e.key] = e.raw;
      continue;
    }
    const entry = filterToEntry(e, section);
    if (!entry) continue;
    const [key, value] = entry;
    if (!(key in t)) t[key] = value;
  }
}

/** Top-level (ungrouped) rule keys that appear more than once in `rules` —
 *  each duplicate would silently overwrite the first inside the screen object
 *  `addFilters` builds (they all write into the SAME field of the SAME
 *  UniverseSpec). Keys reused across an OR group's own alternatives, or
 *  between a loose rule and a group's option, are NOT flagged: those live in
 *  separate mini-screen objects and never collide (e.g. "PE < 10" at the top
 *  level AND a group with "PE < 5 OR sector = Tech" is a perfectly valid,
 *  if slightly redundant, combination). Feeds the form's validation (issue
 *  #173 item 4) so the error shows on the field instead of silently picking
 *  a winner. */
export function findDuplicateRuleKeys(rules: RuleEntry[]): ScreenerFieldKey[] {
  const seen = new Set<ScreenerFieldKey>();
  const dupes = new Set<ScreenerFieldKey>();
  for (const r of rules) {
    if (!isCatalogFilter(r)) continue;
    if (seen.has(r.key)) dupes.add(r.key);
    seen.add(r.key);
  }
  return [...dupes];
}

/** Validate one rule list (`additionalRules` or `selectionFilters`) against
 *  the backend's own `any_of` restrictions PLUS the pre-existing dup-key
 *  defect, so the builder form can show the error inline instead of a 422 at
 *  save time (issue #173 item 5) — or, for a group with < 2 options, so the
 *  round-trip check can assert the bad group is rejected here even though
 *  `cfgToSpec` already drops it silently (see `buildOrGroup`). Returns
 *  `undefined` when the list is valid.
 *
 *  Only 2 of the backend's 6 `any_of` decisions need a RUNTIME check here:
 *  nesting, `exclude`, and limit/offset/sort_by/sort_order inside an option
 *  are unrepresentable in form state by construction (`FilterOption` is a
 *  `FundamentalFilter[]`, and `FundamentalFilter.key` is a `ScreenerFieldKey`
 *  — none of those fields exist in that union); every option field also comes
 *  from the same PIT-safe `SCREENER_FILTERS` catalog the loose rules already
 *  use, so PIT-safety is structural too. That leaves the minimum-2-options
 *  rule (normally unreachable anyway — see `FundamentalFilterGroup`'s
 *  group/ungroup logic) and the dup-key fix. */
//  Comparisons (#387): incomplete ones, a field against itself, exact
//  duplicates (same left, operator and right side in STORED units — per screen
//  and per alternative), more than `MAX_COMPARISONS` per screen and — when the
//  backend `catalog` is given — two fields of different units or a
//  `number_only` field against a field. Two comparisons on the same left field
//  are legal, and so are a range filter and a comparison on the same field.
//  Read-only comparisons came from the backend as they are and are never
//  flagged (they don't count towards duplicates either, but do towards the
//  limit).
export function ruleListError(
  rules: RuleEntry[],
  catalog?: ComparisonFieldsCatalog | null,
): string | undefined {
  const dupes = findDuplicateRuleKeys(rules);
  const badGroup = rules.some((r) => isFilterGroup(r) && r.options.length < 2);
  const msgs: string[] = [];
  if (dupes.length) {
    msgs.push(`Duplicate filter${dupes.length > 1 ? 's' : ''}: ${dupes.join(', ')}.`);
  }
  if (badGroup) msgs.push('An OR group needs at least 2 alternatives.');
  const lists: ComparisonRule[][] = [
    rules.filter(isComparisonRule),
    ...rules.filter(isFilterGroup).flatMap((g) => g.options.map((o) => o.filter(isComparisonRule))),
  ];
  const problems = new Set<string>();
  for (const list of lists) {
    if (list.length > MAX_COMPARISONS) {
      problems.add(`At most ${MAX_COMPARISONS} comparisons per screen.`);
    }
    const seen = new Set<string>();
    for (const c of list) {
      if (c.readOnly) continue;
      const why = comparisonProblem(c, catalog);
      if (why) {
        problems.add(why);
        continue;
      }
      const id = comparisonIdentity(comparisonToSpec(c) as ComparisonSpec);
      if (seen.has(id)) problems.add(`Duplicate comparison: ${formatComparison(c)}.`);
      seen.add(id);
    }
  }
  msgs.push(...problems);
  return msgs.length ? msgs.join(' ') : undefined;
}

/** Build one OR group's wire shape from its form options, or `null` when it
 *  doesn't survive with >= 2 non-empty options (e.g. every filter in an
 *  option was cleared down to nothing) — the same "just don't emit it"
 *  posture as the rest of this module rather than shipping an invalid < 2
 *  option group the backend would 422 on. In practice the group/ungroup UI
 *  in `FundamentalFilterGroup` never leaves a group in this state (shrinking
 *  to 1 option auto-dissolves it), so this is defense-in-depth for a
 *  hand-edited/legacy local draft, not the common path. */
function buildOrGroup(group: FilterGroup, section: FilterSection): OrGroupSpec | null {
  const options = group.options
    .map((opt) => {
      const screen: UniverseSpec = {};
      addOptionEntries(screen, opt, section);
      return screen;
    })
    .filter((screen) => Object.keys(screen).length > 0);
  return options.length >= 2 ? { options } : null;
}

/** Write every rule entry — loose filters AND OR groups — onto a screen
 *  object. `any_of` is set ONLY when at least one group survives
 *  `buildOrGroup`, so a rule list without groups never gains the key (keeps
 *  the backend content_hash of a spec without `any_of` byte-identical — the
 *  same omit-when-empty idiom as every other optional clause in this file). */
//  The loose comparisons (#387) go last, as `comparisons` — after `any_of`, the
//  backend model's own field order — and only when at least one is complete.
function addRuleEntries(target: UniverseSpec, rules: RuleEntry[], section: FilterSection): void {
  const loose = rules.filter(isCatalogFilter);
  addFilters(target, loose, section);
  const anyOf = rules
    .filter(isFilterGroup)
    .map((g) => buildOrGroup(g, section))
    .filter((g): g is OrGroupSpec => g !== null);
  if (anyOf.length > 0) target.any_of = anyOf;
  const comparisons = comparisonsToSpec(rules.filter(isComparisonRule));
  if (comparisons.length > 0) target.comparisons = comparisons;
}

/** Build the PIT-safe UniverseSpec from the form config. Exported so the Layer-2
 *  sector table resolves the SAME universe the backtest will run on. Includes the
 *  "Additional rules" (which constrain the universe) but NOT the post-universe
 *  "Selection rules". */
export function buildUniverse(cfg: BuilderConfig): UniverseSpec {
  // #296: a basket REPLACES the base universe — it defines country and
  // instrument, so neither `country` nor `market_cap_category` is emitted;
  // exclusions / additional rules (incl. a sector row) still AND on top of it.
  if (cfg.universeSource === 'basket') {
    const universe: UniverseSpec = cfg.basketId ? { basket_id: cfg.basketId } : {};
    if (cfg.excluded.length) universe.exclude = cfg.excluded.map((e) => e.symbolId);
    addRuleEntries(universe, cfg.additionalRules, 'universe');
    return universe;
  }
  // Only `country` is fixed: the market's (#104 US-only, #428 US or CO — a US
  // strategy keeps exactly its pre-#428 `country: ['US']`). Everything else —
  // including rating / smart_momentum / trend_strength since issue #98 — is
  // opt-in via the filter rows: strategies carry no default filters.
  // Colombia has no company-size history (#424): the picker is hidden and its
  // value never emitted, even if a draft still carries one.
  const market: Market = cfg.market === 'CO' ? 'CO' : 'US';
  const universe: UniverseSpec = { country: [market] };
  // Colombia = shares of the BVC only: `country` alone would let in the New
  // York ADRs (quoted in dollars), and a book in pesos requires the exchange.
  if (market === 'CO') universe.exchange = ['BVC'];
  if (market === 'US' && cfg.companySizes.length) universe.market_cap_category = cfg.companySizes;
  if (cfg.excluded.length) universe.exclude = cfg.excluded.map((e) => e.symbolId);
  addRuleEntries(universe, cfg.additionalRules, 'universe');
  return universe;
}

/** Build the post-universe selection-phase screen from the "Selection rules", or
 *  `undefined` when there are none — omitting it keeps the backend content_hash of
 *  a spec without selection filters byte-identical (the backend pops a null
 *  `selection_filters` from canonical_json, exactly like `layered`). */
export function buildSelectionFilters(cfg: BuilderConfig): UniverseSpec | undefined {
  const screen: UniverseSpec = {};
  addRuleEntries(screen, cfg.selectionFilters, 'selection');
  return Object.keys(screen).length > 0 ? screen : undefined;
}

/** Build `spec.hold_filters` from the "Hold conditions" (#310), or `undefined`
 *  when there are none — OMITTED (never `null`) so a strategy re-saved without
 *  hold conditions keeps its content_hash and the stored JSON stays minimal. */
export function buildHoldFilters(cfg: BuilderConfig): UniverseSpec | undefined {
  const screen: UniverseSpec = {};
  addRuleEntries(screen, cfg.holdFilters, 'hold');
  return Object.keys(screen).length > 0 ? screen : undefined;
}

/** «Copy from universe» (#310): the hold-condition rules equivalent to the
 *  form's CURRENT universe — built with the same form→spec path the save uses
 *  (`buildUniverse`), then decoded back as a hold screen, so the base fields
 *  (country, company size, sector) come across with the additional rules and
 *  their OR groups. `basket_id` and `exclude` have no hold row and are dropped
 *  (the backend rejects `basket_id` inside `hold_filters`). */
export function holdRulesFromUniverse(cfg: BuilderConfig): RuleEntry[] {
  return screenToRuleEntries(buildUniverse(cfg) as Record<string, unknown>, 'hold');
}

/** Canonical JSON of one screen value, order-insensitive for lists. */
function screenValueKey(v: unknown): string {
  if (Array.isArray(v)) return JSON.stringify([...v].map(String).sort());
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  }
  return JSON.stringify(v);
}

/** Loose hold-condition keys whose bounds/values DIFFER from the value the
 *  form's current universe has for the same key (#310 highlight). Keys the
 *  universe does not constrain at all are not "differing" — there is nothing
 *  to compare against. Compared on the wire shape (both sides go through the
 *  same `filterToEntry` encoding), so 1 vs "1" or a reordered list never
 *  count as a difference. */
export function holdFilterDiffKeys(cfg: BuilderConfig): Set<ScreenerFieldKey> {
  const universe = buildUniverse(cfg) as Record<string, unknown>;
  const out = new Set<ScreenerFieldKey>();
  for (const r of cfg.holdFilters) {
    if (!isCatalogFilter(r)) continue;
    const entry = filterToEntry(r, 'hold');
    if (!entry) continue;
    const [key, value] = entry;
    const uv = universe[key];
    if (uv == null) continue;
    if (screenValueKey(uv) !== screenValueKey(value)) out.add(key);
  }
  return out;
}

/** Loose hold-condition COMPARISONS (#387) that differ from the universe, by
 *  `id` — the comparison counterpart of `holdFilterDiffKeys`. A hold
 *  comparison is "differing" when the universe compares the SAME left field
 *  but has no comparison identical to it (same operator and right side, in
 *  stored units). When the universe has no comparison on that left field
 *  there is nothing to compare against, as with the filters. */
export function holdComparisonDiffIds(cfg: BuilderConfig): Set<string> {
  const universe = (buildUniverse(cfg).comparisons ?? []) as ComparisonSpec[];
  const lefts = new Set(universe.map((c) => c.left));
  const ids = new Set(universe.map(comparisonIdentity));
  const out = new Set<string>();
  for (const r of cfg.holdFilters) {
    if (!isComparisonRule(r)) continue;
    const wire = comparisonToSpec(r);
    if (!wire || !lefts.has(wire.left)) continue;
    if (!ids.has(comparisonIdentity(wire))) out.add(r.id);
  }
  return out;
}

/** The Layer-1 clause from the form. `top_n` is emitted ONLY under
 *  `top_marketcap`: the backend requires it there and rejects it with a 422 on
 *  `universe_marketcap` — and a present `top_n: null` is still a rejection, so
 *  it has to be dropped by spread (same idiom as `sector_caps`). A blank input
 *  falls back to the default rather than sending nothing, which would also 422. */
export function buildLayer1(cfg: BuilderConfig): Layer1Spec {
  if (cfg.layer1Method !== 'top_marketcap') return { method: cfg.layer1Method };
  const n = cfg.layer1TopN === '' ? DEFAULT_LAYER1_TOP_N : cfg.layer1TopN;
  return { method: 'top_marketcap', top_n: n };
}

/** Build the layered-weighting clause from the form, or `undefined` for a plain
 *  equal strategy (layer3 == equal, no tilts, no gamma, default Layer 1).
 *  Omitting it keeps the backend content_hash of a pre-layered spec
 *  byte-identical (the backend pops a null `layered` from canonical_json). */
export function buildLayered(cfg: BuilderConfig): LayeredWeightingSpec | undefined {
  const deltas: Record<string, number> = {};
  for (const [sector, pct] of Object.entries(cfg.sectorDeltas ?? {})) {
    if (pct) deltas[sector] = pct / 100; // % (UI) → relative fraction (spec)
  }
  const caps: Record<string, number> = {};
  for (const [sector, pct] of Object.entries(cfg.sectorCaps ?? {})) {
    if (pct) caps[sector] = pct / 100; // % (UI) → fraction (spec); 30 → 0.3
  }
  const hasTilt = Object.keys(deltas).length > 0;
  const hasCap = Object.keys(caps).length > 0;
  const hasGamma = cfg.layer3Method === 'rating_weighted' && cfg.layer3Gamma !== '';
  // A non-default Layer 1 is on its own reason to emit the clause. Without this
  // term, picking `top_marketcap` while leaving everything else at its default
  // would fall through the early return, drop the WHOLE layered clause, and
  // silently demote the strategy to flat weighting.
  const hasLayer1 = cfg.layer1Method !== 'universe_marketcap';
  if (cfg.layer3Method === 'equal' && !hasTilt && !hasGamma && !hasCap && !hasLayer1) {
    return undefined;
  }
  return {
    layer1: buildLayer1(cfg),
    // `sector_caps` omitted when empty so it isn't serialized (the backend pops it
    // from canonical_json anyway; keeping them consistent avoids a spurious hash).
    layer2: { method: 'user_increment', deltas, ...(hasCap ? { sector_caps: caps } : {}) },
    layer3: {
      method: cfg.layer3Method,
      ...(hasGamma ? { gamma: Number(cfg.layer3Gamma) } : {}),
    },
  };
}

/** Las 11 reglas opcionales de rebalanceo, en unidades del BACKEND.
 *
 *  Cada una se emite SOLO cuando el usuario la puso: un campo vacío (o el
 *  toggle apagado) desaparece del spec, que es exactamente lo que hace
 *  `StrategySpec.canonical_json` del backend al popearlas. Emitirlas como
 *  `null` cambiaría el `content_hash` de las estrategias ya guardadas y
 *  rompería el dedupe de backtests.
 *
 *  Conversión de unidades: el formulario recoge porcentajes (más legibles) y
 *  aquí se dividen por 100, salvo los multiplicadores (`holdRankBuffer`,
 *  `trailingStopAtr`) y los tres campos en días, que van tal cual. */
/** Fracción del spec → porcentaje del formulario; `undefined` → '' (apagada).
 *  El redondeo a 6 decimales evita que 0.07 vuelva como 6.999999999999999. */
function pctFromFraction(v: number | undefined): number | '' {
  return v == null ? '' : Math.round(v * 100 * 1e6) / 1e6;
}

function rebalanceRules(cfg: BuilderConfig): Partial<RebalanceSpec> {
  const num = (v: number | '') => (v !== '' && Number.isFinite(v) ? (v as number) : null);
  const frac = (v: number | '') => {
    const n = num(v);
    return n !== null && n > 0 ? n / 100 : null;
  };
  const holdRankBuffer = num(cfg.holdRankBuffer);
  const minHoldingDays = num(cfg.minHoldingDays);
  const maxEntries = num(cfg.maxEntriesPerRebalance);
  const staleDays = num(cfg.exitOnStalePriceDays);
  const trailingAtr = num(cfg.trailingStopAtr);
  const maxTurnover = frac(cfg.maxTurnoverPct);
  const cashBuffer = frac(cfg.cashBufferPct);
  const minTrade = frac(cfg.minTradePct);
  const driftBand = frac(cfg.driftBandPct);
  const stopLoss = frac(cfg.stopLossPct);
  return {
    ...(holdRankBuffer !== null && holdRankBuffer > 1 ? { hold_rank_buffer: holdRankBuffer } : {}),
    ...(cfg.prioritizeHeld ? { prioritize_held: true } : {}),
    ...(minHoldingDays !== null && minHoldingDays >= 1 ? { min_holding_days: minHoldingDays } : {}),
    ...(maxEntries !== null && maxEntries >= 1 ? { max_entries_per_rebalance: maxEntries } : {}),
    ...(maxTurnover !== null ? { max_turnover_pct: maxTurnover } : {}),
    ...(cashBuffer !== null ? { cash_buffer_pct: cashBuffer } : {}),
    ...(minTrade !== null ? { min_trade_pct: minTrade } : {}),
    ...(driftBand !== null ? { drift_band_pct: driftBand } : {}),
    ...(stopLoss !== null ? { stop_loss_pct: stopLoss } : {}),
    ...(trailingAtr !== null && trailingAtr > 0 ? { trailing_stop_atr: trailingAtr } : {}),
    ...(staleDays !== null && staleDays >= 0 ? { exit_on_stale_price_days: staleDays } : {}),
  };
}

/** «Index weight» (#296): `basket_weight` is only honoured with a basket
 *  universe — the form disables it otherwise and normalizeCfg resets it, this
 *  is the last line of defence so a stray value can never 422 a save. */
export function usesIndexWeight(cfg: BuilderConfig): boolean {
  return cfg.universeSource === 'basket' && cfg.weight === 'basket_weight';
}

// ---- market (#428): US or Colombia, never mixed ----

/** The benchmark of each market (mirror of the backend `BENCHMARK_MARKET`). */
export const MARKET_OPTIONS: { k: Market; label: string; country: string; benchmark: Benchmark; benchmarkLabel: string }[] = [
  { k: 'US', label: 'United States', country: 'United States', benchmark: 'SPY', benchmarkLabel: 'S&P 500 (SPY)' },
  { k: 'CO', label: 'Colombia', country: 'Colombia', benchmark: 'ICOLCAP.CL', benchmarkLabel: 'MSCI COLCAP (ICOLCAP)' },
];

/** The currency the book of a `market` strategy is simulated in: pesos for
 *  Colombia, dollars otherwise. */
export function currencyFor(market: Market | undefined): Currency {
  return market === 'CO' ? 'COP' : 'USD';
}

/** The benchmark the spec carries for `market` (anything but 'CO' is the US). */
export function benchmarkFor(market: Market | undefined): Benchmark {
  return market === 'CO' ? 'ICOLCAP.CL' : 'SPY';
}

const CO_COUNTRIES: ReadonlySet<string> = new Set(['CO']);
const CO_EXCHANGES: ReadonlySet<string> = new Set(['BVC']);
const isCoValue = (key: 'country' | 'exchange', v: unknown) =>
  (key === 'country' ? CO_COUNTRIES : CO_EXCHANGES).has(String(v).trim().toUpperCase());

/** Market of a stored spec, as the backend reads it (`spec_market` /
 *  `backtest_market`): `universe.country` / `universe.exchange` decide — CO
 *  only when EVERYTHING they name is CO / BVC (a mix is the US); neither (a
 *  basket, or no market at all) → the benchmark, which the backend keeps in
 *  step with the universe; else the US. */
export function specMarket(spec: StrategySpec): Market {
  const u = (spec?.universe ?? {}) as Record<string, unknown>;
  const named: boolean[] = [];
  for (const key of ['country', 'exchange'] as const) {
    const vals = u[key];
    if (Array.isArray(vals)) for (const v of vals) named.push(isCoValue(key, v));
  }
  if (named.length) return named.every(Boolean) ? 'CO' : 'US';
  return spec?.general?.benchmark === 'ICOLCAP.CL' ? 'CO' : 'US';
}

/** Ranking fields with no Colombian history in any window (#424): hidden from
 *  «Rank by» in a Colombian strategy. */
const CO_HIDDEN_SORTS: ReadonlySet<string> = new Set(['news_score', 'market_cap']);

/** Whether a catalog field is hidden in `market`'s form (#428): in Colombia the
 *  news filters and the company size have no history (#424), so they are not
 *  offered in any of the three rule sections. */
export function fieldHiddenInMarket(key: string, market: Market): boolean {
  if (market !== 'CO') return false;
  if (key === 'market_cap_category') return true;
  return FIELD_BY_KEY.get(key as ScreenerFieldKey)?.category === 'News';
}

/** Whether a «Rank by» option is hidden in `market`'s form. */
export function sortHiddenInMarket(key: string, market: Market): boolean {
  return market === 'CO' && CO_HIDDEN_SORTS.has(key);
}

/** Most «Then by» rows a strategy can carry (backend: 422 above it). */
export const MAX_THEN_BY = 3;

const sortFieldLabel = (k: string): string => SORT_FIELDS.find((f) => f.k === k)?.label ?? k;

/** The fields «Then by» row `index` can choose (#447): the ranking fields of
 *  the market, minus «Rank by» and the fields of the other rows — the backend
 *  rejects a key equal to `sort_by` or repeated. The row's own field is always
 *  offered (the select must show what is saved, even a hidden or unknown one).
 *  `index === cfg.thenBy.length` gives the options of a row about to be added. */
export function thenByOptions(cfg: BuilderConfig, index: number): { k: string; label: string }[] {
  const own = cfg.thenBy[index]?.field;
  const taken = new Set([cfg.sortBy, ...cfg.thenBy.filter((_, i) => i !== index).map((t) => t.field)]);
  const out = SORT_FIELDS.filter(
    (f) => f.k === own || (!taken.has(f.k) && !sortHiddenInMarket(f.k, cfg.market)),
  );
  if (own && !out.some((f) => f.k === own)) out.push({ k: own, label: own });
  return out;
}

/** Change «Rank by»: a «Then by» row on the new field goes away (a key can't
 *  repeat `sort_by`). */
export function withSortBy(cfg: BuilderConfig, sortBy: string): BuilderConfig {
  const thenBy = cfg.thenBy.filter((t) => t.field !== sortBy);
  return { ...cfg, sortBy, thenBy: thenBy.length === cfg.thenBy.length ? cfg.thenBy : thenBy };
}

/** One thing the form would remove on a market switch (shown in the dialog). */
export interface MarketConflict {
  label: string;
}

/** Does one rule (or OR-option entry) not apply in `target`? Hidden fields,
 *  and `country` / `exchange` values of the other market (the backend would
 *  read the universe as the other market, or a mix as the US). */
function entryConflicts(e: RuleEntry | FilterOption[number], target: Market): boolean {
  if (isFilterGroup(e)) return false;
  if (isComparisonRule(e)) {
    const right = 'field' in e.right ? e.right.field : '';
    return fieldHiddenInMarket(e.left, target) || (!!right && fieldHiddenInMarket(right, target));
  }
  const key = e.key;
  if (fieldHiddenInMarket(key, target)) return true;
  if (key !== 'country' && key !== 'exchange') return false;
  const vals = isOpaqueEntry(e) ? e.raw : e.values;
  if (!Array.isArray(vals)) return false;
  return vals.some((v) => isCoValue(key, v) !== (target === 'CO'));
}

function entryLabel(e: RuleEntry | FilterOption[number]): string {
  if (isComparisonRule(e)) return formatComparison(e);
  if (isFilterGroup(e)) return 'OR group';
  if (isOpaqueEntry(e)) {
    const def = FIELD_BY_KEY.get(e.key as ScreenerFieldKey);
    return `${def?.label ?? e.key}${Array.isArray(e.raw) ? ` ${e.raw.join(', ')}` : ''}`;
  }
  const def = FIELD_BY_KEY.get(e.key);
  return def ? `${def.label} ${formatFilterValue(e, def)}` : e.key;
}

const RULE_SECTION_LABEL: Record<RuleSectionKey, string> = {
  additionalRules: 'Additional rules',
  selectionFilters: 'Selection rules',
  holdFilters: 'Hold conditions',
};
const RULE_SECTIONS: RuleSectionKey[] = ['additionalRules', 'selectionFilters', 'holdFilters'];

/** «Rank by» after a switch to `target`: reset when hidden there. */
const marketSortBy = (cfg: BuilderConfig, target: Market): string =>
  sortHiddenInMarket(cfg.sortBy, target) ? DEFAULT_CONFIG.sortBy : cfg.sortBy;

/** What `applyMarket(cfg, target)` would remove — empty when the switch
 *  loses nothing (then the form switches without asking). */
export function marketConflicts(cfg: BuilderConfig, target: Market): MarketConflict[] {
  const out: MarketConflict[] = [];
  if (target === 'CO' && cfg.companySizes.length) {
    const labels = cfg.companySizes.map((k) => MARKET_CAP_BUCKETS.find((b) => b.k === k)?.label ?? k);
    out.push({ label: `Company size: ${labels.join(', ')}` });
  }
  for (const section of RULE_SECTIONS) {
    const where = RULE_SECTION_LABEL[section];
    for (const r of cfg[section]) {
      if (isFilterGroup(r)) {
        for (const opt of r.options) {
          for (const e of opt) {
            if (entryConflicts(e, target)) out.push({ label: `${where} (OR group): ${entryLabel(e)}` });
          }
        }
      } else if (entryConflicts(r, target)) {
        out.push({ label: `${where}: ${entryLabel(r)}` });
      }
    }
  }
  if (sortHiddenInMarket(cfg.sortBy, target)) {
    const label = SORT_FIELDS.find((f) => f.k === cfg.sortBy)?.label ?? cfg.sortBy;
    out.push({ label: `Rank by: ${label} (reset to ${SORT_FIELDS[0].label})` });
  }
  const nextSort = marketSortBy(cfg, target);
  for (const t of cfg.thenBy) {
    if (sortHiddenInMarket(t.field, target) || t.field === nextSort) {
      out.push({ label: `Then by: ${sortFieldLabel(t.field)}` });
    }
  }
  return out;
}

/** One rule list without what doesn't apply in `target`. An OR group keeps
 *  its alternatives that still have a condition; left with one, its
 *  conditions become loose rules (the same AND) — unless it carries an
 *  entry the form can't write loose (opaque), then it stays for the user to
 *  fix; left with none, it goes. */
function stripRules(rules: RuleEntry[], target: Market): RuleEntry[] {
  const out: RuleEntry[] = [];
  for (const r of rules) {
    if (!isFilterGroup(r)) {
      if (!entryConflicts(r, target)) out.push(r);
      continue;
    }
    if (!r.options.some((opt) => opt.some((e) => entryConflicts(e, target)))) {
      out.push(r);
      continue;
    }
    const options = r.options
      .map((opt) => opt.filter((e) => !entryConflicts(e, target)))
      .filter((opt) => opt.length > 0);
    if (options.length >= 2) out.push({ ...r, options });
    else if (options.length === 1 && options[0].some(isOpaqueEntry)) out.push({ ...r, options });
    else if (options.length === 1) out.push(...(options[0] as RuleEntry[]));
  }
  return out;
}

/** Switch the form to `target`, removing what `marketConflicts` lists. */
export function applyMarket(cfg: BuilderConfig, target: Market): BuilderConfig {
  const sortBy = marketSortBy(cfg, target);
  return {
    ...cfg,
    market: target,
    companySizes: target === 'CO' ? [] : cfg.companySizes,
    sortBy,
    // «Then by» rows hidden in the market go, and so does one on the field
    // «Rank by» was reset to.
    thenBy: cfg.thenBy.filter((t) => !sortHiddenInMarket(t.field, target) && t.field !== sortBy),
    additionalRules: stripRules(cfg.additionalRules, target),
    selectionFilters: stripRules(cfg.selectionFilters, target),
    holdFilters: stripRules(cfg.holdFilters, target),
  };
}

/** Where the form shows a backtest error of the linter (#428). */
export type LintErrorSlot =
  | RuleSectionKey
  | 'sortBy'
  | `thenBy.${number}`
  | 'weighting'
  | 'trailingStopAtr'
  | 'form';

/** Start of the `location` of a violation on a «Then by» key (#447):
 *  `selection.then_by[<i>]`, optionally followed by `[news_history]` or
 *  `[market_history]` — matched by prefix. */
const THEN_BY_LOCATION = /^selection\.then_by\[(\d+)\]/;

/** Suffix of the `location` of a «no history in this market» violation
 *  (backend `MARKET_HISTORY_TAG`, #424). */
export const MARKET_HISTORY_TAG = '[market_history]';

function lintSlot(location: string): LintErrorSlot {
  if (location.startsWith('universe.sort_by')) return 'form';
  if (location.startsWith('universe.')) return 'additionalRules';
  if (location.startsWith('selection_filters.')) return 'selectionFilters';
  if (location.startsWith('hold_filters.')) return 'holdFilters';
  if (location.startsWith('selection.sort_by')) return 'sortBy';
  const thenBy = location.match(THEN_BY_LOCATION);
  if (thenBy) return `thenBy.${Number(thenBy[1])}`;
  if (location.startsWith('weighting.') || location.startsWith('layered.')) return 'weighting';
  if (location.startsWith('rebalance.trailing_stop_atr')) return 'trailingStopAtr';
  return 'form';
}

const lintFieldLabel = (v: string): string =>
  FIELD_BY_KEY.get(v as ScreenerFieldKey)?.label ?? SORT_FIELDS.find((f) => f.k === v)?.label ?? v;

/** A failed backtest's error (`GET /backtests/{id}` → `error`, the text of
 *  the backend `PITLintError`: one `  - <location>: '<field>' (source
 *  '<alias>') — <reason>` line per violation) → the messages by the form slot
 *  they belong next to, or `null` when it carries neither a
 *  `[market_history]` violation nor one on a «Then by» key (#447: those have
 *  a row to show next to, with or without a history suffix) — any other
 *  failure keeps the results-view error. Lines of the other lint rules that
 *  come along go to `form`. */
export function marketHistoryErrors(
  error: string | null | undefined,
): Partial<Record<LintErrorSlot, string>> | null {
  if (!error || !(error.includes(MARKET_HISTORY_TAG) || error.includes('selection.then_by['))) return null;
  const out: Partial<Record<LintErrorSlot, string>> = {};
  let found = false;
  for (const line of error.split('\n')) {
    const m = line.match(/^\s*-\s+([^\s:]+):\s+(.*)$/);
    if (!m) continue;
    const [, location, rest] = m;
    const parts = rest.match(/^'([^']*)'\s+\(source\s+'[^']*'\)\s+—\s+(.*)$/);
    const msg = parts ? `${lintFieldLabel(parts[1])}: ${parts[2]}` : rest;
    const slot = lintSlot(location);
    if (location.endsWith(MARKET_HISTORY_TAG) || slot.startsWith('thenBy.')) found = true;
    out[slot] = out[slot] ? `${out[slot]}\n${msg}` : msg;
  }
  return found ? out : null;
}

/** `selection.then_by` of a stored spec → «Then by» rows. Absent (the stored
 *  form of «no keys»), null or malformed → no rows; an entry without a field
 *  is skipped. */
function readThenBy(raw: unknown): ThenByKey[] {
  if (!Array.isArray(raw)) return [];
  const out: ThenByKey[] = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const { field, order } = e as { field?: unknown; order?: unknown };
    if (typeof field !== 'string' || field === '') continue;
    out.push({ field, order: order === 'asc' ? 'asc' : 'desc' });
  }
  return out;
}

export function cfgToSpec(cfg: BuilderConfig): StrategySpec {
  const universe = buildUniverse(cfg);
  const indexWeight = usesIndexWeight(cfg);
  // `basket_weight` is the legacy single-stage clause: with `layered` present
  // the backtester would ignore it, so the layered clause is dropped.
  const layered = indexWeight ? undefined : buildLayered(cfg);
  const selectionFilters = buildSelectionFilters(cfg);
  const holdFilters = buildHoldFilters(cfg);
  // Per-name cap: % (UI) → fraction (spec). Omitted when empty/≤0 so an uncapped
  // strategy keeps the legacy content_hash (the backend pops a null value).
  const maxPos =
    cfg.maxPositionWeight !== '' && cfg.maxPositionWeight > 0 ? cfg.maxPositionWeight / 100 : null;
  // Per-name floor: % (UI) → fraction (spec). Omitted when empty/≤0 so a
  // floor-less strategy keeps the legacy content_hash.
  const minPos =
    cfg.minPositionWeight !== '' && cfg.minPositionWeight > 0 ? cfg.minPositionWeight / 100 : null;

  return {
    general: {
      instrument_type: 'stocks',
      // Both derived from the market (#428), never chosen: USD + SPY, or a
      // book in pesos + ICOLCAP.CL.
      currency: currencyFor(cfg.market),
      benchmark: benchmarkFor(cfg.market),
      performance_metric: cfg.performanceMetric,
    },
    universe,
    entry_exit: {
      mode: 'trade_state',
      min_er: cfg.minEr,
      max_sm_atr_mult: 10,
      atr_spike_mult: 2,
      trail_atr_mult: cfg.trailAtrMult,
      emergency_atr_mult: 4,
      exit_rating_long: cfg.exitRatingLong,
      exit_rating_short: 1,
      use_trail_stop: cfg.useTrailStop,
    },
    selection: {
      sort_by: cfg.sortBy,
      sort_order: cfg.sortOrder,
      top_n: cfg.topN,
      per_sector: cfg.perSector ? cfg.maxPerSector : null,
      // Omitted when empty (#447): the backend stores no `then_by` for a spec
      // without keys, and a strategy without them keeps its body as before.
      ...(cfg.thenBy?.length
        ? { then_by: cfg.thenBy.map(({ field, order }) => ({ field, order })) }
        : {}),
    },
    // The layered pipeline is the weighting model now; `weighting` stays at the
    // vestigial default (the backtester reads `layered` when present). Omitted
    // `layered` (plain equal) keeps the legacy equal-spec content_hash intact.
    weighting: { method: indexWeight ? 'basket_weight' : 'equal' },
    ...(layered ? { layered } : {}),
    // Omitted when uncapped so an uncapped strategy keeps the legacy content_hash.
    ...(maxPos != null ? { max_position_weight: maxPos } : {}),
    ...(minPos != null ? { min_position_weight: minPos } : {}),
    // Omitted when empty so a strategy without selection filters keeps the legacy
    // content_hash (the backend pops a null `selection_filters` from canonical_json).
    ...(selectionFilters ? { selection_filters: selectionFilters } : {}),
    // Same omit-when-empty rule for the hold conditions (#310).
    ...(holdFilters ? { hold_filters: holdFilters } : {}),
    rebalance: {
      cadence: cfg.rebalance,
      // Omitted when it's the backend default so a pre-#158 monthly/weekly spec
      // keeps its legacy content_hash (same idiom as layer1.top_n).
      ...(cfg.rebalanceOn !== DEFAULT_REBALANCE_ON ? { on: cfg.rebalanceOn } : {}),
      // Reglas de la épica #154 — cada una se OMITE cuando está sin usar. El
      // backend las popea de canonical_json con el mismo criterio, así que
      // mandarlas como null rompería el content_hash de los specs guardados.
      ...rebalanceRules(cfg),
    },
    costs: { commission_bps: cfg.commission, slippage_bps: cfg.slippage },
    validation: {
      start: cfg.startDate,
      end: cfg.endDate,
      oos_split: cfg.oosSplit / 100,
      min_n_trades: cfg.minTrades,
    },
  };
}

/** Reverse of addFilters: pull the active filters out of a screen (universe or
 *  selection_filters) back into the form's FundamentalFilter[], dispatched on the
 *  catalog `type` (% range margins re-multiplied ×100; bool/multiselect/daterange
 *  reconstructed as-is — NOT coerced through the numeric range path, which would
 *  NaN a date string and drop bool/list values). `section` skips catalog fields not
 *  offered there (so a universe screen never reconstructs the hold-only
 *  `country` / `market_cap_category` into Additional rules, where their
 *  dedicated controls own them). */
function screenToFilters(
  fields: Record<string, unknown>,
  section: FilterSection,
): FundamentalFilter[] {
  const out: FundamentalFilter[] = [];
  for (const def of SCREENER_FILTERS) {
    if (!sectionAllows(def, section)) continue;
    const f = decodeFilter(def, fields[def.key]);
    if (f) out.push(f);
  }
  return out;
}

/** Decode one catalog field's screen value back into a form filter, or `null`
 *  when it carries no constraint the form can show. Shared by the flat screen
 *  (`screenToFilters`) and one OR alternative (`screenToOption`). */
function decodeFilter(def: ScreenerFilterDef, raw: unknown): FundamentalFilter | null {
  if (raw == null) return null;
  const type: FilterValueType = def.type ?? 'range';
  if (type === 'boolean') {
    return typeof raw === 'boolean' ? { key: def.key, type, value: raw } : null;
  }
  if (type === 'multiselect') {
    return Array.isArray(raw) && raw.length ? { key: def.key, type, values: raw as string[] } : null;
  }
  if (type === 'daterange') {
    const dr = raw as DateRange;
    return dr && (dr.min || dr.max)
      ? { key: def.key, type, dateMin: dr.min ?? '', dateMax: dr.max ?? '' }
      : null;
  }
  // A bound may come as a number or as a Decimal serialized as text ("15",
  // "0.02"): both decode to the number. The % ×100 is rounded to 15
  // significant digits so 0.07 shows as 7, not 7.000000000000001 (÷100 on
  // save gives back the same value).
  const rf = raw as Record<string, unknown>;
  const mul = def.kind === 'pct' ? 100 : 1;
  const bound = (v: unknown): number | '' => {
    if (v == null || v === '') return '';
    const n = Number(v);
    return Number.isFinite(n) ? Number((n * mul).toPrecision(15)) : '';
  };
  const min = bound(rf.min);
  const max = bound(rf.max);
  return min !== '' || max !== '' ? { key: def.key, type, min, max } : null;
}

/** Screener request defaults the backend serializes into every mini-screen
 *  (`limit` / `offset` / `sort_by` / `sort_order`). Inside an OR alternative
 *  they are not a condition: never shown, never re-emitted (#386). */
const OPTION_PAGINATION_DEFAULTS: Readonly<Record<string, unknown>> = {
  limit: 50,
  offset: 0,
  sort_by: 'ticker',
  sort_order: 'asc',
};

/** A value that constrains nothing: null, an empty list, or an object whose
 *  every member is null (e.g. `{min: null, max: null}`). */
function isNoCondition(raw: unknown): boolean {
  if (raw == null) return true;
  if (Array.isArray(raw)) return raw.length === 0;
  if (typeof raw === 'object') return Object.values(raw as object).every((v) => v == null);
  return false;
}

/** Decode one OR alternative (#386) WITHOUT losing anything: every key of the
 *  mini-screen, in its original order, becomes either an editable catalog
 *  filter (a field offered in this section) or an opaque read-only entry
 *  (`{opaque: true, key, raw}`) that `addOptionEntries` writes back verbatim.
 *  What the backend serializes and is not a condition — keys set to null and
 *  the pagination defaults — is skipped, so the emitted spec stays as today. */
function screenToOption(fields: Record<string, unknown>, section: FilterSection): FilterOption {
  const out: FilterOption = [];
  for (const [key, raw] of Object.entries(fields ?? {})) {
    if (isNoCondition(raw)) continue;
    if (key in OPTION_PAGINATION_DEFAULTS && OPTION_PAGINATION_DEFAULTS[key] === raw) continue;
    // #387: each comparison of the alternative becomes its own entry, in
    // order (editable, or read-only with its original). A non-list value is
    // not a comparison list: it stays opaque, like any unknown key.
    if (key === 'comparisons' && Array.isArray(raw)) {
      for (const c of raw) out.push(specToComparison(c));
      continue;
    }
    const def = FIELD_BY_KEY.get(key as ScreenerFieldKey);
    const decoded = def && sectionAllows(def, section) ? decodeFilter(def, raw) : null;
    out.push(decoded ?? { opaque: true, key, raw });
  }
  return out;
}

/** Reverse of `addRuleEntries`: rebuild a screen's rule list — loose filters
 *  PLUS its `any_of` groups — back into the form's `RuleEntry[]`. Loose
 *  filters decode through the catalog (`screenToFilters`; what it doesn't
 *  know stays out and feeds the top-level "live-only filters" notice). Each
 *  OR alternative decodes through `screenToOption`, which keeps EVERY
 *  condition — the ones the form can't edit as opaque read-only entries — so
 *  opening and saving a strategy returns the same `any_of` (#386). A group is
 *  dropped only when it doesn't have >= 2 alternatives with at least one
 *  condition each, which the backend never stores. */
function screenToRuleEntries(fields: Record<string, unknown>, section: FilterSection): RuleEntry[] {
  const loose: RuleEntry[] = screenToFilters(fields, section);
  const anyOf = fields.any_of as { options: Record<string, unknown>[] }[] | undefined;
  const groups: FilterGroup[] = (anyOf ?? [])
    .map((g) => ({
      id: newGroupId(),
      options: (g.options ?? []).map((opt) => screenToOption(opt, section)),
    }))
    .filter((g) => g.options.length >= 2 && g.options.every((opt) => opt.length > 0));
  // #387: the screen's loose comparisons, in order, after the groups (the
  // order `addRuleEntries` writes them back in).
  const comparisons = Array.isArray(fields.comparisons)
    ? (fields.comparisons as unknown[]).map(specToComparison)
    : [];
  return [...loose, ...groups, ...comparisons];
}

/** Reverse of cfgToSpec: rebuild a BuilderConfig from a backend StrategySpec so
 *  a server-persisted strategy (e.g. one the AI assistant created) can be shown
 *  and opened in the builder. Best-effort — universe filters the builder form
 *  doesn't expose (dividend_yield, volatility_252d, the Capa-3 gaps, …) are NOT
 *  carried into the form and would be dropped on a re-save. Robust to the
 *  serialized spec's explicit `null`s; falls back to DEFAULT_CONFIG. */
export function specToConfig(spec: StrategySpec, name: string): BuilderConfig {
  const u = spec.universe ?? ({} as UniverseSpec);
  const ufields = u as Record<string, unknown>;
  const ee = spec.entry_exit;
  const sel = spec.selection;
  const val = spec.validation;

  // Universe fundamentals → "Additional rules" (where they have always lived): a
  // server/legacy strategy's universe filters constrain the universe, so they
  // surface in the universe section, not the post-universe selection phase.
  // A Colombian universe carries `exchange: ['BVC']` from the market picker
  // (never a rule of the form): it is not surfaced as an additional rule.
  const coMarket = specMarket(spec) === 'CO';
  const additionalRules = screenToRuleEntries(ufields, 'universe').filter(
    (r) => !(coMarket && 'key' in r && r.key === 'exchange'),
  );
  // spec.selection_filters → "Selection rules" (the post-universe phase).
  const sf = (spec.selection_filters ?? {}) as Record<string, unknown>;
  const selectionFilters = screenToRuleEntries(sf, 'selection');
  // spec.hold_filters → "Hold conditions" (#310).
  const hf = (spec.hold_filters ?? {}) as Record<string, unknown>;
  const holdFilters = screenToRuleEntries(hf, 'hold');

  // #296: a stored `universe.basket_id` → the «Basket» source.
  const basketId = typeof u.basket_id === 'string' && u.basket_id !== '' ? u.basket_id : null;

  return {
    ...DEFAULT_CONFIG,
    name,
    performanceMetric: spec.general?.performance_metric ?? DEFAULT_CONFIG.performanceMetric,
    market: specMarket(spec),
    universeSource: basketId ? 'basket' : 'filters',
    basketId,
    companySizes: (u.market_cap_category ?? []) as MarketCapBucket[],
    excluded: (u.exclude ?? []).map((id) => ({ symbolId: id, ticker: '', name: '' })),
    additionalRules,
    selectionFilters,
    holdFilters,
    minEr: ee?.min_er ?? DEFAULT_CONFIG.minEr,
    useTrailStop: ee?.use_trail_stop ?? DEFAULT_CONFIG.useTrailStop,
    trailAtrMult: ee?.trail_atr_mult ?? DEFAULT_CONFIG.trailAtrMult,
    exitRatingLong: ee?.exit_rating_long ?? DEFAULT_CONFIG.exitRatingLong,
    sortBy: sel?.sort_by ?? DEFAULT_CONFIG.sortBy,
    sortOrder: sel?.sort_order ?? DEFAULT_CONFIG.sortOrder,
    thenBy: readThenBy(sel?.then_by),
    topN: sel?.top_n ?? DEFAULT_CONFIG.topN,
    perSector: sel?.per_sector != null,
    maxPerSector: sel?.per_sector ?? DEFAULT_CONFIG.maxPerSector,
    weight: spec.weighting?.method ?? DEFAULT_CONFIG.weight,
    // Layered weighting: prefer the spec's `layered` clause; otherwise map the
    // legacy single-stage `weighting.method` onto the closest Layer-3 method
    // (equal/rating_weighted/market_cap are all valid Layer-3 methods). Re-saving
    // such a spec adopts the layered model — see buildLayered.
    // Layer 1: without reading it back, editing a saved `top_marketcap`
    // strategy would silently revert it to the universe base on the next save.
    layer1Method: spec.layered?.layer1?.method ?? DEFAULT_CONFIG.layer1Method,
    layer1TopN: spec.layered?.layer1?.top_n ?? DEFAULT_CONFIG.layer1TopN,
    layer3Method:
      spec.layered?.layer3?.method ??
      ((spec.weighting?.method ?? 'equal') as Layer3Method),
    layer3Gamma: spec.layered?.layer3?.gamma != null ? spec.layered.layer3.gamma : '',
    sectorDeltas: spec.layered?.layer2?.deltas
      ? Object.fromEntries(
          Object.entries(spec.layered.layer2.deltas).map(([s, frac]) => [s, frac * 100]),
        )
      : {},
    sectorCaps: spec.layered?.layer2?.sector_caps
      ? Object.fromEntries(
          Object.entries(spec.layered.layer2.sector_caps).map(([s, frac]) => [s, frac * 100]),
        )
      : {},
    // fraction (spec) → % (UI); uncapped specs load as '' (empty input).
    maxPositionWeight: spec.max_position_weight != null ? spec.max_position_weight * 100 : '',
    minPositionWeight: spec.min_position_weight != null ? spec.min_position_weight * 100 : '',
    rebalance: spec.rebalance?.cadence ?? DEFAULT_CONFIG.rebalance,
    rebalanceOn: spec.rebalance?.on ?? DEFAULT_REBALANCE_ON,
    // Inversa de rebalanceRules: fracción → % para los que el formulario
    // muestra en porcentaje; ausente → '' (input vacío = regla apagada).
    holdRankBuffer: spec.rebalance?.hold_rank_buffer ?? '',
    prioritizeHeld: spec.rebalance?.prioritize_held ?? false,
    minHoldingDays: spec.rebalance?.min_holding_days ?? '',
    maxEntriesPerRebalance: spec.rebalance?.max_entries_per_rebalance ?? '',
    maxTurnoverPct: pctFromFraction(spec.rebalance?.max_turnover_pct),
    cashBufferPct: pctFromFraction(spec.rebalance?.cash_buffer_pct),
    minTradePct: pctFromFraction(spec.rebalance?.min_trade_pct),
    driftBandPct: pctFromFraction(spec.rebalance?.drift_band_pct),
    stopLossPct: pctFromFraction(spec.rebalance?.stop_loss_pct),
    trailingStopAtr: spec.rebalance?.trailing_stop_atr ?? '',
    exitOnStalePriceDays: spec.rebalance?.exit_on_stale_price_days ?? '',
    commission: spec.costs?.commission_bps ?? DEFAULT_CONFIG.commission,
    slippage: spec.costs?.slippage_bps ?? DEFAULT_CONFIG.slippage,
    startDate: val?.start ?? DEFAULT_CONFIG.startDate,
    endDate: val?.end ?? DEFAULT_CONFIG.endDate,
    oosSplit: val?.oos_split != null ? val.oos_split * 100 : DEFAULT_CONFIG.oosSplit,
    minTrades: val?.min_n_trades ?? DEFAULT_CONFIG.minTrades,
  };
}

// ---- result adaptation (backend fractions → display %) ----

export interface DisplayMetrics {
  totalReturn: number; // %
  benchReturn: number; // %
  cagr: number; // %
  sharpe: number;
  sortino: number;
  calmar: number;
  maxDD: number; // %
  alpha: number; // %
  beta: number;
  trades: number;
  lowConf: boolean;
  // ---- turnover / cost-drag (issue #156) — undefined for the 174 pre-#155
  // results, which must render without NaN/undefined (see ResultsView). Both
  // `*PctAnnual` fields carry the backend's `_pct` convention verbatim (already
  // a percent value, e.g. 976.3 — NOT a 0–1 fraction), matching every other
  // `_pct` screener field in this codebase (mapping.ts SCREENER_FILTERS). ----
  turnoverPctAnnual?: number; // % annual, two-sided convention
  totalCosts?: number; // USD
  costDragPctAnnual?: number; // % annual
  avgHoldingDays?: number; // days, entry → full exit of closed positions (#283)
  nExits?: number;
  avgLotDays?: number; // days, FIFO per lot (pre-#283 avg_holding_days); absent on older results
}

export interface DisplayResult {
  metrics: DisplayMetrics;
  /** equity-curve rows for recharts: rebased index + benchmark, plus the raw
   *  capital values so the chart can toggle Base 100 ↔ Capital without
   *  re-fetching (#134). */
  curve: {
    date: string;
    portfolio: number;
    benchmark: number | null;
    drawdown: number;
    totalValue: number;
    benchmarkValue: number | null;
  }[];
  initialCash: number;
  /** Currency of the book ('USD' | 'COP'); dollars when the backend sends none. */
  currency: string;
  fills: BacktestResultOut['trades'];
  /** Non-fatal run warnings (`BacktestStatusResponse.warnings`, #292/#296) —
   *  always an array (empty for legacy results that carry none). */
  warnings: string[];
}

export function adaptResult(r: BacktestResultOut, warnings?: string[] | null): DisplayResult {
  const eq = r.equity;
  const base = eq.length ? eq[0].total_value : 1;
  const benchBase = eq.find((p) => p.benchmark_value != null)?.benchmark_value ?? null;
  const lastBench = [...eq].reverse().find((p) => p.benchmark_value != null)?.benchmark_value;
  const benchReturn =
    benchBase != null && lastBench != null ? (lastBench / benchBase - 1) * 100 : 0;

  const m = r.metrics;
  return {
    metrics: {
      totalReturn: m.total_return * 100,
      benchReturn,
      cagr: m.cagr * 100,
      sharpe: m.sharpe,
      sortino: m.sortino,
      calmar: m.calmar,
      maxDD: m.max_drawdown * 100,
      alpha: m.alpha != null ? m.alpha * 100 : 0,
      beta: m.beta ?? 0,
      trades: m.n_trades,
      lowConf: m.low_sample_trades,
      turnoverPctAnnual: m.turnover_pct_annual,
      totalCosts: m.total_costs,
      costDragPctAnnual: m.cost_drag_pct_annual,
      avgHoldingDays: m.avg_holding_days,
      nExits: m.n_exits,
      avgLotDays: m.avg_lot_days,
    },
    curve: eq.map((p) => ({
      date: p.date,
      portfolio: base ? (p.total_value / base) * 100 : 100,
      benchmark:
        p.benchmark_value != null && benchBase ? (p.benchmark_value / benchBase) * 100 : null,
      drawdown: p.drawdown * 100,
      totalValue: p.total_value,
      // Benchmark in $ is anchored at the run's initial cash so both series
      // share the same starting point (same rule as the portfolio curve).
      benchmarkValue:
        p.benchmark_value != null && benchBase
          ? (p.benchmark_value / benchBase) * r.initial_cash
          : null,
    })),
    initialCash: r.initial_cash,
    currency: r.currency || 'USD',
    fills: sortFills(r.trades),
    warnings: Array.isArray(warnings) ? warnings.filter((w) => typeof w === 'string' && w !== '') : [],
  };
}

/** Trade-log order (#281): date asc, then ticker, then side (`buy` before
 *  `sell` — a same-day rebalance top-up followed by a stop of the same name).
 *  Same criterion as the backend's `BacktestResult.trades` `order_by`; kept
 *  here as defense in depth while the flat log exists (#278 retires it).
 *  Returns a copy — never mutates the API payload. */
export function sortFills(trades: BacktestResultOut['trades']): BacktestResultOut['trades'] {
  const key = (s: string | null) => s ?? '';
  return [...trades].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      key(a.ticker).localeCompare(key(b.ticker)) ||
      a.side.localeCompare(b.side),
  );
}

/** Position-flat threshold — same `_EPS` as the backend engine and
 *  `app/backtest/rebalance_snapshots.py`. */
export const FILL_EPS = 1e-9;
/** D5 of the trade-log epic: an adjustment worth < 0.5 % of the book is "small". */
export const SMALL_FILL_THRESHOLD = 0.005;

export type FillKind = 'entrada' | 'salida' | 'ajuste';

/** TS mirror of the backend's `classify_fill` (#282): `entrada` when the fill
 *  opens the position (before ≤ ε < after), `salida` when it closes it
 *  (before > ε ≥ after), `ajuste` otherwise (top-up / trim of an open
 *  position). `small` = value < threshold × book value — strict, so a fill
 *  exactly at the threshold is NOT small. Keep both in lockstep. */
export function classifyFill(
  sharesBefore: number,
  sharesAfter: number,
  value: number,
  bookValue: number,
  smallThreshold = SMALL_FILL_THRESHOLD,
): { kind: FillKind; small: boolean } {
  const wasOpen = sharesBefore > FILL_EPS;
  const isOpen = sharesAfter > FILL_EPS;
  const kind: FillKind = !wasOpen && isOpen ? 'entrada' : wasOpen && !isOpen ? 'salida' : 'ajuste';
  return { kind, small: value < smallThreshold * bookValue };
}

/** Classify every fill of an (already `sortFills`-ordered) log by replaying the
 *  per-symbol share balance; the book value is the equity curve's
 *  `totalValue` on the fill's date (as-of: the last point on or before it).
 *  With no curve point at all the book is unknown and nothing is `small`.
 *  `initialHeld` (#278) seeds the replay with a book that already exists —
 *  the per-rebalance detail passes its before-book (`symbol_id` → shares). */
export function classifyFills(
  fills: BacktestResultOut['trades'],
  curve: { date: string; totalValue: number }[],
  initialHeld?: ReadonlyMap<string, number>,
): { kind: FillKind; small: boolean }[] {
  const held = new Map<string, number>(initialHeld ?? []);
  let ci = 0;
  let book = Number.NaN;
  return fills.map((f) => {
    while (ci < curve.length && curve[ci].date <= f.date) {
      book = curve[ci].totalValue;
      ci += 1;
    }
    const key = f.symbol_id ?? f.ticker ?? '';
    const before = held.get(key) ?? 0;
    const after = f.side === 'buy' ? before + f.shares : before - f.shares;
    held.set(key, after);
    return classifyFill(before, after, f.value, book);
  });
}

/** Build a short sparkline (rebased) from a backtest's equity for the list card. */
export function sparkFromResult(r: BacktestResultOut, points = 16): number[] {
  const eq = r.equity;
  if (eq.length === 0) return [];
  const base = eq[0].total_value || 1;
  const step = Math.max(1, Math.floor(eq.length / points));
  const out: number[] = [];
  for (let i = 0; i < eq.length; i += step) out.push((eq[i].total_value / base) * 100);
  return out;
}

/** Universe keys the form fully manages: the dedicated universe controls plus
 *  every catalog filter offered in that section. For these, the form's output is
 *  the whole truth — including ABSENCE (the user deleted the filter row), so the
 *  merge below must not resurrect them from the original spec. */
//  `any_of` (issue #173) is form-managed in BOTH screens too — like `layered`,
//  the group/ungroup UI owns that clause end-to-end, so a form output with no
//  groups must delete an original `any_of` rather than let it survive the
//  `...preserved` spread below.
//  `comparisons` (#387) is form-managed in all three screens: every
//  comparison — including the ones with a field the form can't edit, carried
//  read-only with their original — lives in the form, so a deleted one must
//  stay deleted.
//  `basket_id` (#296) is form-managed too: switching a basket strategy back to
//  «Filters» must drop it, and with a basket the form omits `country` — which
//  is managed, so the original's `country: ['US']` is never resurrected.
const FORM_MANAGED_UNIVERSE_KEYS: ReadonlySet<string> = new Set([
  'basket_id',
  'country',
  'sector',
  'market_cap_category',
  'exclude',
  'any_of',
  'comparisons',
  ...SCREENER_FILTERS.filter((d) => sectionAllows(d, 'universe')).map((d) => d.key),
]);
/** Same idea for the selection-phase screen (its only controls are catalog rows). */
const FORM_MANAGED_SELECTION_KEYS: ReadonlySet<string> = new Set([
  'any_of',
  'comparisons',
  ...SCREENER_FILTERS.filter((d) => sectionAllows(d, 'selection')).map((d) => d.key),
]);

/** Same idea for the hold-conditions screen (#310): catalog rows (incl. the
 *  hold-only country / company size) + `any_of`. */
const FORM_MANAGED_HOLD_KEYS: ReadonlySet<string> = new Set([
  'any_of',
  'comparisons',
  ...SCREENER_FILTERS.filter((d) => sectionAllows(d, 'hold')).map((d) => d.key),
]);

/** Keep the original screen's live-only entries (fields the form cannot express:
 *  dividend_yield, vol caps, FCF yield… — the specToConfig gap documented in #34)
 *  and let the form's output win everywhere else. A form-managed key absent from
 *  the form spec was DELETED by the user and stays deleted (issue #98). */
function mergeScreenPreserving(
  original: Record<string, unknown> | undefined,
  form: Record<string, unknown> | undefined,
  managed: ReadonlySet<string>,
): Record<string, unknown> {
  const preserved = Object.fromEntries(
    Object.entries(original ?? {}).filter(([k, v]) => v != null && !managed.has(k)),
  );
  return { ...preserved, ...(form ?? {}) };
}

/** Deep-merge the form-produced spec over the ORIGINAL server spec so filters
 *  the form does not expose survive a round-trip edit instead of being silently
 *  dropped, while filters the user deleted in the form stay deleted. Used
 *  whenever an edit of a server-persisted strategy is saved. */
export function mergeSpecPreserving(original: StrategySpec, formSpec: StrategySpec): StrategySpec {
  const universe = mergeScreenPreserving(
    original.universe as Record<string, unknown>,
    formSpec.universe as Record<string, unknown>,
    FORM_MANAGED_UNIVERSE_KEYS,
  ) as UniverseSpec;
  const sel = mergeScreenPreserving(
    original.selection_filters as Record<string, unknown> | undefined,
    formSpec.selection_filters as Record<string, unknown> | undefined,
    FORM_MANAGED_SELECTION_KEYS,
  );
  const out: StrategySpec = { ...original, ...formSpec, universe };
  // An empty selection screen is omitted (same content_hash rule as elsewhere) —
  // and must not leak back in via the `...original` spread above.
  if (Object.keys(sel).length > 0) out.selection_filters = sel as UniverseSpec;
  else delete out.selection_filters;
  // Same merge + omit rule for the hold conditions (#310): the form owns its
  // rows, non-form keys of the original survive, and an empty screen is
  // dropped rather than leaking back through `...original`.
  const hold = mergeScreenPreserving(
    original.hold_filters as Record<string, unknown> | undefined,
    formSpec.hold_filters as Record<string, unknown> | undefined,
    FORM_MANAGED_HOLD_KEYS,
  );
  if (Object.keys(hold).length > 0) out.hold_filters = hold as UniverseSpec;
  else delete out.hold_filters;
  // Same leak, same fix, for `layered`: the form OWNS that clause end-to-end, so
  // when it produces none (plain equal strategy, default Layer 1) the saved one
  // must go. Otherwise switching a stored `top_marketcap` strategy back to the
  // universe base — which makes buildLayered return undefined — would let the
  // original clause survive the `...original` spread and the user's change would
  // silently not stick.
  if (formSpec.layered) out.layered = formSpec.layered;
  else delete out.layered;
  return out;
}

/** Universe filters present in a server spec that the builder form does NOT
 *  expose — computed by construction: whatever does not survive the
 *  specToConfig → cfgToSpec round-trip is unsupported. Feeds the read-only
 *  "live-only filters" banner (issue #59). */
export function unsupportedUniverseFilters(spec: StrategySpec): string[] {
  const rt = cfgToSpec(specToConfig(spec, spec ? 'x' : 'x')).universe as Record<string, unknown>;
  const orig = spec.universe as Record<string, unknown>;
  return Object.keys(orig)
    .filter((k) => orig[k] !== null && orig[k] !== undefined && (rt[k] === null || rt[k] === undefined))
    .sort();
}
