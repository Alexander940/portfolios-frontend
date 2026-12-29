// Types for the Strategy Builder feature — mirror the backend StrategySpec
// (Loop 1) and the backtest result DTO (Loop 4).

export interface RangeFilter {
  min?: number;
  max?: number;
}

/** Inclusive date-range filter (mirrors the backend DateRangeFilter). */
export interface DateRange {
  min?: string; // ISO YYYY-MM-DD
  max?: string;
}

/** How a catalog filter is entered/serialized. Defaults to 'range' for the
 *  pre-batch-2 numeric filters; bool / multiselect / daterange were added in
 *  batch 2 (in_trade excluded — see mapping.ts). */
export type FilterValueType = 'range' | 'boolean' | 'multiselect' | 'daterange';

export type SortOrder = 'asc' | 'desc';
/** `basket_weight` (#294/#296) = the index's own weights (SSGA SPY snapshot,
 *  lag 1 day, renormalized; market-cap fallback declared in `warnings`). Only
 *  valid with a basket universe (`universe.basket_id`) — the backend 422s it
 *  otherwise. Not a layer-3 method: it is the legacy single-stage clause, so a
 *  spec with it carries no `layered`. */
export type WeightMethod = 'equal' | 'rating_weighted' | 'market_cap' | 'basket_weight';
/** Rebalance cadence (issue #157/#158). `weekly`/`monthly` are the original
 *  pair; `quarterly`/`semiannual`/`annual` are the longer cadences added to cut
 *  turnover/cost drag (epic #154). */
export type Cadence = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';
/** Which trading day of the period a rebalance fires on. `period_start` (first
 *  trading day) is the backend default — it reproduces the pre-#157 engine
 *  behavior byte-identically, so it is the value omitted from a serialized spec
 *  (see RebalanceSpec.on). */
export type RebalanceOn = 'period_start' | 'period_end';
export type Currency = 'USD' | 'COP';
/** #428: the benchmark is derived from the market, never chosen — SPY for the
 *  US, ICOLCAP.CL (iShares MSCI COLCAP) for Colombia. The backend rejects a
 *  benchmark of the other market (`benchmark_market_error`). */
export type Benchmark = 'SPY' | 'ICOLCAP.CL';
/** #428: a strategy is either US or Colombian. Read by the backend from
 *  `universe.country` / `universe.exchange` (`spec_market`); none → US. */
export type Market = 'US' | 'CO';
export type PerformanceMetric =
  | 'total_return'
  | 'cagr'
  | 'sharpe'
  | 'sortino'
  | 'calmar'
  | 'alpha'
  | 'max_drawdown';

/** General/meta parameters — currency is locked (USD), the benchmark follows
 *  the market (#428); performance_metric is the headline strategy-vs-benchmark
 *  comparison metric. */
export interface GeneralSpec {
  instrument_type: InstrumentType;
  currency: Currency;
  benchmark: Benchmark;
  performance_metric: PerformanceMetric;
}

/** PIT-safe subset of the screener's ScreenerRequest used as the universe.
 *  Fundamentals/performance/pf fields are intentionally omitted — the backend's
 *  PIT linter rejects them in a backtest. */
export type MarketCapBucket = 'mega' | 'large' | 'mid' | 'small' | 'micro' | 'nano';
export type InstrumentType = 'stocks';

/** The screener fundamentals enabled as PIT backtest filters (Selection rules),
 *  resolved by the backend as-of `fundamentals_quarterly`. Beyond the directly-
 *  comparable ratios/margins these include the mapped growth metrics, trailing PEG,
 *  price/dividend, and per-period free cash flow. `pd_ratio` and `free_cash_flow`
 *  are per-quarter (not annual/TTM) — enabled by request. Per-quarter flow metrics
 *  (roe, dividend_yield, fcf/share…) stay excluded by the backend's PIT linter. */
export type FundamentalKey =
  | 'pe_ratio'
  | 'ps_ratio'
  | 'pb_ratio'
  | 'pcf_ratio'
  | 'gross_margin'
  | 'operating_margin'
  | 'revenue_growth_3m'
  | 'revenue_growth_12m'
  | 'earnings_growth_3m'
  | 'earnings_growth_12m'
  | 'eps_minus_rev_growth_3m'
  | 'eps_minus_rev_growth_12m'
  | 'peg_ratio_trailing'
  | 'pd_ratio'
  | 'free_cash_flow';

/** Screener "performance view" fields, PIT via the backfilled symbol_performance
 *  history. Returns are stored as percent (entered as-is); sharpe is unitless. */
export type PerformanceKey =
  | 'return_1w'
  | 'return_1m'
  | 'return_3m'
  | 'return_6m'
  | 'return_12m'
  | 'return_ytd'
  | 'sharpe_6m'
  | 'sharpe_12m';

/** Trend / TrendRating range fields, PIT via the `trend`/`ade` dated series.
 *  `rating` / `smart_momentum` / `trend_strength` live in the catalog since issue
 *  #98 (no default filters — their old dedicated universe knobs are gone).
 *  `days_since_rating` works as a FILTER but is NOT a valid selection.sort_by
 *  (the backend ranking path can't resolve the computed column), so it must
 *  never be offered as a sort key. */
export type TrendKey =
  | 'rating'
  | 'smart_momentum'
  | 'trend_strength'
  | 'retracement'
  | 'days_since_rating';

/** Smart-Momentum (ADE variant) per-side range fields, PIT via the `ade` series. */
export type SmartMomentumKey =
  | 'sm_long_points'
  | 'sm_short_points'
  | 'sm_long_pct'
  | 'sm_short_pct'
  | 'sm_long_ratio'
  | 'sm_short_ratio'
  | 'sm_long_peak_ratio'
  | 'sm_short_peak_ratio';

/** 90-day trend slopes + bull-cycle / retracement / trade-machine numeric fields,
 *  PIT via the `ade` series. */
export type AdeCycleKey =
  | 'slope_clenow_90d'
  | 'slope_tema_90d'
  | 'bull_cycle_origin_price'
  | 'tracking_low'
  | 'days_in_cycle'
  | 'cycle_retracement_pct'
  | 'off_high_52w_pct'
  | 'trend_high'
  | 'trend_low'
  | 'fss'
  | 'price_runway'
  | 'time_runway'
  | 'trend_runway'
  | 'trade'
  | 'trade_dir';

/** Technical-indicator range fields, PIT via the `technical_indicators` series. */
export type IndicatorKey =
  | 'adx'
  | 'adxr'
  | 'mfi_14'
  | 'rvi'
  | 'aroon_oscillator'
  | 'atr'
  | 'atr_calm'
  | 'vmc_z_score'
  | 'tema_30'
  | 'maa'
  | 'kama_er';

/** Latest market-bar range fields, PIT via `price_data` (resolved as-of). */
export type PriceKey = 'open' | 'high' | 'low' | 'close' | 'volume';

/** Boolean (ade) fields, PIT via the `ade` series. `new_high`/`new_low` are
 *  TRUE-ONLY toggles (the backend gates on truthiness; =False is a no-op).
 *  `in_trade` is intentionally NOT here — the backtester force-gates the universe
 *  to in_trade=True, so a user value is overwritten (footgun). */
export type BooleanFieldKey =
  | 'new_high'
  | 'new_low'
  | 'in_bull_cycle'
  | 'bull_cycle_started'
  | 'bull_origin_active'
  | 'bear_origin_active'
  | 'atr_spike'
  /** M&A exclusion (épica #175). NOT PIT-safe yet: until the backend has
   *  `MA_DEALS_HISTORY_FROM` configured, the PIT linter REJECTS it in a
   *  backtest and accepts it in live tracking. */
  | 'exclude_pending_deals';

/** Multiselect (sym) classification fields. `sector` and `exchange` are offered
 *  in all three sections (#375: the universe sector is an ordinary Additional-
 *  rules row). Current-only (the symbols table is not historized) — a
 *  documented PIT caveat. */
/** `country` / `market_cap_category` are catalog rows ONLY in the hold
 *  conditions (#310): in the universe they have dedicated controls (country is
 *  locked to US, company size is the bucket picker), but `hold_filters` is a
 *  screen of its own and «Copy from universe» must carry them across. */
export type ClassificationKey = 'sector' | 'exchange' | 'country' | 'market_cap_category';

/** Date-range (ade) fields, PIT via the `ade` series. */
export type DateRangeFieldKey = 'bull_cycle_origin_date';

/** Indicador de noticias (épica #262, alias `news`). PIT con lag de 1 día, pero
 *  el linter del backend RECHAZA cualquiera en un backtest mientras no esté
 *  `NEWS_INDICATOR_HISTORY_FROM` (su mensaje se muestra tal cual); en vivo sí. */
export type NewsFieldKey =
  | 'news_level'
  | 'news_score'
  | 'news_evidence'
  | 'news_events_any'
  | 'news_events_none';

/** Any screener field the user can add as a filter (Additional or Selection
 *  rules). All are PIT-safe in a backtest — the backend's PIT linter accepts the
 *  ade/ti/tr/price/sym aliases; Profit-Factor, non-quarterly fundamentals, and
 *  volatility/liquidity fields stay out because the linter rejects them. */
export type ScreenerFieldKey =
  | FundamentalKey
  | PerformanceKey
  | TrendKey
  | SmartMomentumKey
  | AdeCycleKey
  | IndicatorKey
  | PriceKey
  | BooleanFieldKey
  | ClassificationKey
  | DateRangeFieldKey
  | NewsFieldKey;

/** One active filter the user added (the rule sections are dynamic — the user
 *  picks fields from a catalog). The shape carries every value type; the catalog's
 *  `def.type` (mapping.ts) is the source of truth for which fields are populated.
 *  Pre-batch-2 saved filters are `{key,min,max}` with no `type` → treated as range.
 *  '' = no bound on that side (range/daterange). */
export interface FundamentalFilter {
  key: ScreenerFieldKey;
  type?: FilterValueType; // absent → 'range'
  min?: number | ''; // range
  max?: number | ''; // range
  value?: boolean; // boolean
  values?: string[]; // multiselect
  dateMin?: string; // daterange (ISO)
  dateMax?: string; // daterange (ISO)
}

/** Una condición de una alternativa OR que el formulario NO sabe editar ahí
 *  (#386): un campo fuera del catálogo de esa sección (el tamaño de empresa en
 *  el universo, `market_cap`, `volatility_252d`, cualquiera futuro). Se guarda
 *  tal cual vino (`raw`) y `cfgToSpec` la reescribe sin cambios, para que abrir
 *  y guardar no la pierda. Solo existe DENTRO de una alternativa: en el primer
 *  nivel de un screen sigue valiendo el aviso de filtros que el formulario no
 *  muestra (`unsupportedUniverseFilters` + `mergeSpecPreserving`). */
export interface OpaqueEntry {
  opaque: true;
  key: string;
  raw: unknown;
}

export function isOpaqueEntry(entry: unknown): entry is OpaqueEntry {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    (entry as { opaque?: unknown }).opaque === true &&
    typeof (entry as { key?: unknown }).key === 'string'
  );
}

/** Operator of a comparison (#384/#387): `>`, `≥`, `<`, `≤`. */
export type ComparisonOp = 'gt' | 'gte' | 'lt' | 'lte';

/** Wire shape of one comparison (`StrategyUniverse.comparisons[]`, #384):
 *  `left <op> right_field` OR `left <op> right_value` — exactly one right side;
 *  the unused one is OMITTED, never `null`. `right_value` is in the STORED
 *  units of `left` (a `pct` field as a fraction: 15 % → 0.15). The backend
 *  returns it as TEXT ("0.15"), like every Decimal. */
export interface ComparisonSpec {
  left: string;
  op: ComparisonOp;
  right_field?: string;
  right_value?: number | string;
}

/** Right side of a form comparison: another field, or a number in FORM units
 *  (a `pct` field in percent: 15 means 15 %). `''` = not filled in yet. */
export type ComparisonRight = { field: string } | { value: number | '' };

/** One comparison condition in the form (#387): a loose rule of a screen or an
 *  entry of an OR alternative. `id` is UI-only (React key / edit target) and
 *  never serialized.
 *
 *  `readOnly` + `raw`: a comparison whose `left` or `right_field` the local
 *  catalog (`SCREENER_FILTERS`) does not know (`volatility_252d`,
 *  `market_cap`, …), or a malformed one. The form can't edit it (unknown
 *  unit), so `cfgToSpec` writes `raw` back verbatim — opening and saving never
 *  loses it, at the top level of a screen too (where #386's opaque entries do
 *  not exist). For these, `left`/`op`/`right` are display-only. */
export interface ComparisonRule {
  kind: 'comparison';
  id: string;
  left: string;
  op: ComparisonOp;
  right: ComparisonRight;
  readOnly?: true;
  raw?: ComparisonSpec;
}

export function isComparisonRule(entry: unknown): entry is ComparisonRule {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    (entry as { kind?: unknown }).kind === 'comparison'
  );
}

/** One entry of an OR alternative: an editable catalog filter, a read-only
 *  opaque one (#386), or a comparison (#387). */
export type OptionEntry = FundamentalFilter | OpaqueEntry | ComparisonRule;

/** One alternative inside an OR group (issue #173): a small set of entries
 *  ANDed together — mirrors one backend `any_of[].options[]` mini-screen. The
 *  builder UI only creates single-field alternatives, but a multi-field one —
 *  e.g. reloaded from a spec some other client wrote — round-trips through the
 *  same shape, entry by entry and in its original key order (#386). */
export type FilterOption = OptionEntry[];

/** A group of >= 2 alternative filter-sets, OR'd together: a symbol admits the
 *  group when it matches ANY ONE option. Groups AND with everything else in
 *  the rule list (loose rules + other groups) and with each other — mirrors
 *  the backend's `any_of[]` semantics exactly (between groups = AND, within a
 *  group = OR, within one option = AND). `id` is UI-only (a stable React key
 *  and edit target) and is never sent to the backend — `cfgToSpec` builds the
 *  wire `{options: UniverseSpec[]}` shape straight from `options` below. */
export interface FilterGroup {
  id: string;
  options: FilterOption[];
}

/** One entry of an Additional/Selection rules list. A loose rule keeps the
 *  exact pre-#173 `FundamentalFilter` shape (no wrapper, no discriminant) so
 *  every config saved before this feature — local drafts and the 21 real
 *  server-persisted strategies alike — is already a valid `RuleEntry[]` with
 *  zero migration. A `FilterGroup` is distinguished structurally: it has an
 *  `options` array (no `key`), which a `FundamentalFilter` never has. */
//  A `ComparisonRule` (#387) is distinguished by `kind: 'comparison'`.
export type RuleEntry = FundamentalFilter | FilterGroup | ComparisonRule;

export function isFilterGroup(entry: RuleEntry | OptionEntry): entry is FilterGroup {
  return typeof entry === 'object' && entry !== null && 'options' in entry;
}

/** A plain catalog filter (`FundamentalFilter`): not an OR group, not a
 *  comparison, not an opaque entry. Use this — never «not a group» — wherever a
 *  rule's `key` is read (#387). */
export function isCatalogFilter(entry: RuleEntry | OptionEntry): entry is FundamentalFilter {
  return !isFilterGroup(entry) && !isComparisonRule(entry) && !isOpaqueEntry(entry);
}

/** The three rule lists of the form (#388: where a backend 422 is shown). */
export type RuleSectionKey = 'additionalRules' | 'selectionFilters' | 'holdFilters';

/** Wire shape of one `any_of` group (mirrors the backend's `OrGroup`: >= 2
 *  mini-screens, enforced by the backend — the builder enforces it too by
 *  construction, see `FundamentalFilterGroup`'s group/ungroup logic). */
export interface OrGroupSpec {
  options: UniverseSpec[];
}

export interface UniverseSpec {
  /** Basket as the BASE universe (#292/#296, ADR 0011). When set, the builder
   *  omits `country` / `market_cap_category` (the basket defines country and
   *  instrument); sector / exclude / additional rules still AND on top. Never
   *  inside `selection_filters` or an `any_of` option (the backend rejects it). */
  basket_id?: string;
  rating?: RangeFilter;
  trend_strength?: RangeFilter;
  smart_momentum?: RangeFilter;
  adx?: RangeFilter;
  sector?: string[];
  country?: string[];
  market_cap_category?: MarketCapBucket[];
  exclude?: string[]; // symbol_ids to exclude
  // Selection-rules fundamentals (PIT via fundamentals_quarterly). Margins are
  // fractions 0–1 in the spec (the UI enters % and divides by 100).
  pe_ratio?: RangeFilter;
  ps_ratio?: RangeFilter;
  pb_ratio?: RangeFilter;
  pcf_ratio?: RangeFilter;
  gross_margin?: RangeFilter;
  operating_margin?: RangeFilter;
  // Growth (fractions in the spec; the UI enters % and divides by 100) + trailing
  // PEG, price/dividend, and per-period absolute-USD free cash flow.
  revenue_growth_3m?: RangeFilter;
  revenue_growth_12m?: RangeFilter;
  earnings_growth_3m?: RangeFilter;
  earnings_growth_12m?: RangeFilter;
  eps_minus_rev_growth_3m?: RangeFilter;
  eps_minus_rev_growth_12m?: RangeFilter;
  peg_ratio_trailing?: RangeFilter;
  pd_ratio?: RangeFilter;
  free_cash_flow?: RangeFilter; // per-period absolute USD (backtest-only)
  // Selection-rules performance (PIT via symbol_performance). Returns are in
  // percent (no transform); sharpe is unitless.
  return_1w?: RangeFilter;
  return_1m?: RangeFilter;
  return_3m?: RangeFilter;
  return_6m?: RangeFilter;
  return_12m?: RangeFilter;
  return_ytd?: RangeFilter;
  sharpe_6m?: RangeFilter;
  sharpe_12m?: RangeFilter;
  // ---- ade / ti / tr / price range filters (raw values; resolved as-of in a
  // backtest). Added to the Additional/Selection-rules catalog (see mapping.ts). ----
  // Trend / TrendRating (alias tr/ade). rating/trend_strength/smart_momentum are
  // declared at the top of this interface — catalog filters since issue #98.
  retracement?: RangeFilter;
  days_since_rating?: RangeFilter; // filter-only — not a valid sort_by (see TrendKey)
  // Smart Momentum (ADE variant, alias ade)
  sm_long_points?: RangeFilter;
  sm_short_points?: RangeFilter;
  sm_long_pct?: RangeFilter;
  sm_short_pct?: RangeFilter;
  sm_long_ratio?: RangeFilter;
  sm_short_ratio?: RangeFilter;
  sm_long_peak_ratio?: RangeFilter;
  sm_short_peak_ratio?: RangeFilter;
  // 90d slopes + bull-cycle / retracement / trend extremes / FSS / trade machine (ade)
  slope_clenow_90d?: RangeFilter;
  slope_tema_90d?: RangeFilter;
  bull_cycle_origin_price?: RangeFilter;
  tracking_low?: RangeFilter;
  days_in_cycle?: RangeFilter;
  cycle_retracement_pct?: RangeFilter;
  off_high_52w_pct?: RangeFilter;
  trend_high?: RangeFilter;
  trend_low?: RangeFilter;
  fss?: RangeFilter;
  price_runway?: RangeFilter;
  time_runway?: RangeFilter;
  trend_runway?: RangeFilter;
  trade?: RangeFilter;
  trade_dir?: RangeFilter;
  // Technical indicators (alias ti). `adx` is declared above (legacy universe field).
  adxr?: RangeFilter;
  mfi_14?: RangeFilter;
  rvi?: RangeFilter;
  aroon_oscillator?: RangeFilter;
  atr?: RangeFilter;
  atr_calm?: RangeFilter;
  vmc_z_score?: RangeFilter;
  tema_30?: RangeFilter;
  maa?: RangeFilter;
  kama_er?: RangeFilter;
  // Latest market bar (alias price)
  open?: RangeFilter;
  high?: RangeFilter;
  low?: RangeFilter;
  close?: RangeFilter;
  volume?: RangeFilter;
  // ---- batch-2 non-range filters ----
  // Boolean (ade). new_high/new_low are TRUE-only (backend gates on truthiness).
  new_high?: boolean;
  new_low?: boolean;
  in_bull_cycle?: boolean;
  bull_cycle_started?: boolean;
  bull_origin_active?: boolean;
  bear_origin_active?: boolean;
  atr_spike?: boolean;
  /** M&A exclusion (#185). Live-only until the deals history is backfilled. */
  exclude_pending_deals?: boolean;
  // Multiselect (sym). `sector` / `country` are declared above (string[]); `exchange`
  // is new. `country` stays universe-only (locked US); `sector` catalog filter is
  // Selection-rules-only to avoid colliding with the dedicated universe control.
  exchange?: string[];
  // Date-range (ade): bull-cycle origin date, resolved as-of.
  bull_cycle_origin_date?: DateRange;
  // ---- compound OR filters (issue #171/#173) ----
  /** Optional OR groups, ANDed with every field above and with each other.
   *  Omitted (never an empty array — the backend normalizes `[]` to `None`
   *  and `cfgToSpec` never emits one either) so a spec without groups keeps
   *  its legacy content_hash. */
  any_of?: OrGroupSpec[];
  /** Comparisons (#384/#387), ANDed with everything else in the screen; also
   *  valid inside an `any_of` option. Omitted when there are none (never `[]`)
   *  so a spec without comparisons keeps its content_hash. Max 20 per screen,
   *  no exact duplicates. */
  comparisons?: ComparisonSpec[];
}

/** `GET /strategies/comparison-fields` (#384): which fields can be compared
 *  with each other. `groups[].label` comes in Spanish — the builder UI is in
 *  English and must not rely on it. `number_only` fields only go against a
 *  number. */
export interface ComparisonFieldsCatalog {
  operators: { key: ComparisonOp; symbol: string }[];
  groups: { key: string; label: string; fields: string[] }[];
  number_only: string[];
}

/** A stock chosen for the Exclusion list (kept with ticker/name for display). */
export interface ExcludedSymbol {
  symbolId: string;
  ticker: string;
  name: string;
}

export interface EntryExitSpec {
  mode: 'trade_state';
  min_er: number;
  max_sm_atr_mult: number;
  atr_spike_mult: number;
  trail_atr_mult: number;
  emergency_atr_mult: number;
  exit_rating_long: number;
  exit_rating_short: number;
  use_trail_stop: boolean;
}

/** One tiebreak key of the ranking (#447): orders the names tied on the
 *  previous key. */
export interface ThenByKey {
  field: string;
  order: SortOrder;
}

export interface SelectionSpec {
  sort_by: string;
  sort_order: SortOrder;
  top_n: number;
  per_sector?: number | null;
  /** Tiebreak keys after `sort_by`, 0–3 (#447). A spec without keys has NO
   *  `then_by` (absent = empty) — never sent empty, so a strategy without
   *  them keeps its body and content_hash. Ties left after the last key are
   *  broken by ticker (A→Z) in the engine. */
  then_by?: ThenByKey[];
}

export interface WeightingSpec {
  method: WeightMethod;
}

// ---- layered weighting (sector base → sector tilt → intra-sector) ----
// Mirrors the backend LayeredWeighting clause. Layers 1 & 2 are locked to a
// single method in v1 (the Literal has one value); layer 3 is pluggable.
export type Layer1Method = 'universe_marketcap' | 'top_marketcap';
export type Layer2Method = 'user_increment';
export type Layer3Method = 'equal' | 'rating_weighted' | 'inverse_atr_calm' | 'market_cap';
/** Lookback for the displayed sector alpha (display-only — not stored in the spec). */
export type AlphaWindow = '3m' | '6m' | '12m';

export interface Layer1Spec {
  method: Layer1Method;
  /** Size of the reference population for `top_marketcap` (the N largest US
   *  stocks). The backend REQUIRES it on that method and REJECTS it (422) on
   *  `universe_marketcap` — a present `top_n: null` is still a rejection, so it
   *  must be omitted by spread, never nulled. */
  top_n?: number | null;
}
export interface Layer2Spec {
  method: Layer2Method;
  /** sector (FMP name) → relative tilt as a fraction (+0.2 = +20%). */
  deltas: Record<string, number>;
  /** sector (FMP name) → max weight as a fraction in (0, 1] (0.3 = cap at 30%).
   *  Optional/omitted when empty so the backend content_hash of a pre-caps layered
   *  spec is unchanged (the backend pops an empty `sector_caps` from canonical_json). */
  sector_caps?: Record<string, number>;
}
export interface Layer3Spec {
  method: Layer3Method;
  gamma?: number | null; // only rating_weighted
}
export interface LayeredWeightingSpec {
  layer1: Layer1Spec;
  layer2: Layer2Spec;
  layer3: Layer3Spec;
}

// ---- resolve-universe DTOs (POST /strategies/resolve-universe) ----
export interface SectorRow {
  sector: string; // FMP-normalized; NULL bucket is "Unclassified"
  member_count: number;
  alpha_coverage: number;
  base_weight_pct: number; // Layer 1 market-cap share
  alpha_vs_spy: number | null; // median member alpha; null if coverage too low
}
export interface ResolveUniverseResponse {
  as_of: string;
  alpha_window: string;
  alpha_metric: string;
  alpha_pit_safe: boolean;
  base_method: Layer1Method;
  top_n?: number | null; // echo of the requested top-N size; null unless top_marketcap
  total_market_cap: number;
  eligible_count: number;
  coverage_pct: number;
  sectors: SectorRow[];
}

export interface RebalanceSpec {
  cadence: Cadence;
  /** Day of the period the rebalance fires on. Optional — omitted when it
   *  equals the backend default (`period_start`) so the content_hash of a
   *  pre-#157 monthly/weekly spec stays byte-identical (same idiom as
   *  `layer1.top_n` / `layer2.sector_caps`). */
  on?: RebalanceOn;

  // --- Reglas opcionales (épica #154). TODAS se omiten del spec cuando no se
  // usan: el backend las popea de canonical_json con ese mismo criterio, así que
  // emitirlas con null/0 cambiaría el content_hash de una estrategia existente.
  // Los valores son los del BACKEND (fracciones, no porcentajes de UI).

  // Permanencia en cartera
  /** Un tenedor sobrevive mientras su rank ≤ top_n × este multiplicador (> 1). */
  hold_rank_buffer?: number;
  /** Los tenedores que siguen cumpliendo filtros entran sin pasar por el corte. */
  prioritize_held?: boolean;
  /** Días mínimos antes de poder vender. SOLO BACKTEST: necesita la fecha de
   *  entrada por posición, que solo lleva el `_Book` del motor. */
  min_holding_days?: number;
  /** Tope de nombres nuevos por rebalanceo. SOLO BACKTEST (misma razón). */
  max_entries_per_rebalance?: number;

  // Ejecución
  /** Techo de rotación por rebalanceo, fracción del valor del libro en (0, 1]. */
  max_turnover_pct?: number;
  /** Fracción del portafolio que se deja en caja, en (0, 1). */
  cash_buffer_pct?: number;
  /** Diferencia mínima para operar un nombre, fracción del total en (0, 1). */
  min_trade_pct?: number;
  /** Si ningún peso se desvió más que esta fracción, se salta el rebalanceo. */
  drift_band_pct?: number;

  // Salidas fuera de calendario
  /** Caída desde el costo base que dispara la venta, fracción en (0, 1). */
  stop_loss_pct?: number;
  /** Trailing stop en múltiplos de ATR (> 0). */
  trailing_stop_atr?: number;
  /** Días de feed de precio muerto que fuerzan la salida de un tenedor.
   *  Aplica al TRACKER en vivo; el backtest conserva los delistados a propósito. */
  exit_on_stale_price_days?: number;
}

export interface CostsSpec {
  commission_bps: number;
  slippage_bps: number;
}

export interface ValidationSpec {
  start: string; // ISO YYYY-MM-DD
  end: string;
  oos_split: number; // 0..1
  min_n_trades: number;
}

export interface StrategySpec {
  general: GeneralSpec;
  universe: UniverseSpec;
  entry_exit: EntryExitSpec;
  selection: SelectionSpec;
  weighting: WeightingSpec;
  /** Optional 3-layer weighting. When present the backtester uses it instead of
   *  `weighting`; omitted (kept undefined) for a plain equal strategy so the
   *  backend content_hash of pre-layered specs is unchanged. */
  layered?: LayeredWeightingSpec | null;
  /** Optional per-name MAX weight (a fraction in (0, 1]): no single position may
   *  exceed this share of the portfolio. Applied as a final clamp on the target
   *  weights (both the legacy and the layered path). Omitted (kept undefined) when
   *  uncapped so the backend content_hash of pre-existing specs is unchanged (the
   *  backend pops a null `max_position_weight` from canonical_json). */
  max_position_weight?: number | null;
  /** Optional per-name MIN weight (a fraction in (0, 1)): positions that do not
   *  reach this share of the portfolio are dropped and their weight is
   *  redistributed among the remaining names — the book may end up with fewer
   *  positions than the top-N. Must be below max_position_weight when both are
   *  set (backend 422s otherwise). Omitted (kept undefined) when no floor so the
   *  backend content_hash of pre-existing specs is unchanged. */
  min_position_weight?: number | null;
  /** Optional post-universe selection filters (same screen vocabulary as the
   *  universe). When present the backtester narrows the ranked set by them AFTER
   *  resolving the universe and computing the Layer-1 base — so they never bias
   *  the weighting. Omitted (kept undefined) for strategies without one, so the
   *  backend content_hash of pre-existing specs is unchanged. */
  selection_filters?: UniverseSpec | null;
  /** Hold conditions (#306–#310, D1): a name ALREADY HELD stays if it passes
   *  `universe ∧ selection_filters` OR this screen — it widens the exit, never
   *  restricts it, and non-held names never enter through it. Same vocabulary
   *  as `universe` (incl. `any_of`), but never `basket_id` (the backend rejects
   *  it). Omitted (kept undefined) when the user defined nothing, so the
   *  backend content_hash of pre-existing specs is unchanged. */
  hold_filters?: UniverseSpec | null;
  rebalance: RebalanceSpec;
  costs: CostsSpec;
  validation: ValidationSpec;
}

// ---- backend response DTOs (Loop 4) ----

export interface StrategyCreatedResponse {
  strategy_id: string;
  version: number;
  content_hash: string;
}

/** `PUT /strategies/{id}` — update in place (rename and/or a new spec version).
 *  `spec_changed: false` = same canonical hash as the latest version, nothing
 *  was created — the builder turns that into the "dates haven't changed" notice. */
export interface StrategyUpdatedResponse {
  strategy_id: string;
  version: number;
  content_hash: string;
  spec_changed: boolean;
}

/** One row of `GET /strategies/` — the current user's saved strategies (head +
 *  the latest version's spec). Lets the builder list + open server-persisted
 *  strategies (incl. ones the AI assistant created), not just local ones. */
export interface StrategyListItem {
  strategy_id: string;
  name: string;
  description: string | null;
  latest_version: number;
  created_at: string; // ISO
  updated_at: string; // ISO
  spec: StrategySpec;
  /** Provenance (issue #58): which catalog template/version this strategy was
   *  instantiated from; null for from-scratch strategies. */
  template_slug: string | null;
  template_version: number | null;
}

// ---- Strategy sharing (portfolios-backend#345/#348) ----

/** The caller's effective role on a strategy (`StrategyDetailResponse.permission`). */
export type StrategyPermission = 'owner' | 'co_owner' | 'viewer';

/** Role a share grant can carry — ownership is never "shared". */
export type StrategySharePermission = Exclude<StrategyPermission, 'owner'>;

/** `StrategyShareResponse` — a collaborator grant (with the collaborator's email). */
export interface StrategyShare {
  share_id: string;
  strategy_id: string;
  shared_with_user_id: string;
  email: string;
  permission: StrategySharePermission;
  created_at: string; // ISO
}

/** `StrategyShareList` — `GET /strategies/{id}/shares`. */
export interface StrategyShareList {
  items: StrategyShare[];
  total: number;
}

export interface StrategyShareCreate {
  email: string;
  permission: StrategySharePermission;
}

export interface StrategyShareUpdate {
  permission: StrategySharePermission;
}

/** One row of `GET /strategies/shared-with-me`: a `StrategyListItem` plus the
 *  caller's grant and the owner's email. */
export interface SharedStrategyListItem extends StrategyListItem {
  permission: StrategySharePermission;
  owner_email: string;
}

/** `SharedStrategyList` — paginated «shared with me». */
export interface SharedStrategyList {
  items: SharedStrategyListItem[];
  total: number;
  limit: number;
  offset: number;
}

/** `GET /strategies/{id}` — one strategy with its latest version's spec.
 *  `permission`/`owner_email` are optional on the client so an older backend
 *  (pre-#344) still type-checks; the current one always sends `permission`. */
export interface StrategyDetailResponse {
  strategy_id: string;
  name: string;
  description: string | null;
  latest_version: number;
  created_at: string; // ISO
  updated_at: string; // ISO
  version: number;
  content_hash: string;
  spec: StrategySpec;
  template_slug: string | null;
  template_version: number | null;
  permission?: StrategyPermission;
  /** null for system strategies. */
  owner_email?: string | null;
}

// ---- Strategy Templates (Fase 2, issues #57/#58/#59) ----

/** Readable chips for a template card in the gallery (`GET /templates/`). */
export interface TemplateSummary {
  filters_count: number;
  top_n: number | null;
  cadence: string | null;
  weighting: string | null;
  objective_metric: string | null;
}

export interface TemplateListItem {
  slug: string;
  title: string;
  description: string | null;
  status: 'active' | 'paused';
  latest_version: number;
  updated_at: string | null;
  summary: TemplateSummary;
}

export interface BacktestSubmitResponse {
  job_id: string;
  status: string;
  cached: boolean;
}

export interface BacktestMetrics {
  total_return: number;
  cagr: number;
  volatility: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  max_drawdown: number;
  alpha: number | null;
  beta: number | null;
  n_trades: number;
  n_rebalances: number;
  is_sharpe: number | null;
  oos_sharpe: number | null;
  low_sample_trades: boolean;
  low_sample_universe: boolean;
  // ---- turnover / cost-drag metrics (issue #155/#156) — ALL optional: the 174
  // results saved before #155 shipped don't have them and must keep rendering. ----
  /** Annualized two-sided turnover as a percent (e.g. 976.3 = 976.3%; the
   *  two-sided convention is (Σ sells + Σ buys) / (2 × avg equity) — 100% means
   *  the whole book turned over once). */
  turnover_pct_annual?: number;
  /** Total commission + slippage paid over the whole window, in USD. */
  total_costs?: number;
  /** Annualized percent of return given up to trading costs (e.g. 2.5 = 2.5%/yr). */
  cost_drag_pct_annual?: number;
  /** Mean calendar days from the buy that OPENED a position (0 → >0) to the
   *  sell that flattened it (>0 → 0), over closed positions only (#283).
   *  Top-ups don't move the entry date and partial trims add no sample; 0 when
   *  nothing closed. Results stored before #283 carry the old FIFO-lot value
   *  here (now `avg_lot_days`). */
  avg_holding_days?: number;
  /** Number of position closes (mirrors n_trades' entries — a `>0 → 0` transition). */
  n_exits?: number;
  /** Mean calendar days per FIFO-matched lot (buy lot → the sell that consumed
   *  it; partial trims count) — the pre-#283 definition of avg_holding_days.
   *  Absent on results stored before #283. */
  avg_lot_days?: number;
}

export interface EquityPoint {
  date: string;
  total_value: number;
  cash: number;
  invested: number;
  benchmark_value: number | null;
  daily_return: number;
  drawdown: number;
}

export interface TradeRow {
  symbol_id: string | null;
  ticker: string | null;
  date: string;
  side: string;
  shares: number;
  price: number;
  value: number;
  cost: number;
  /** Off-calendar exit reason (#280): `null`/absent = rebalance fill;
   *  `"stop_loss"` / `"trailing_stop_atr"` = stop sale. Legacy results
   *  (before #280) do not carry the key at all. */
  reason?: string | null;
  /** Only on a Strategy Tracker's rebalances (portfolios-backend#360): there
   *  `reason` is also why a name fully left at the rebalance
   *  (`fell_out_of_top_n`, `left_filters`…), `detail` its readable text and
   *  `kind` the backend's own fill class. Absent on a backtest. */
  detail?: string | null;
  kind?: string | null;
}

export interface BacktestResultOut {
  metrics: BacktestMetrics;
  coverage_pct: number;
  fill_convention: string;
  initial_cash: number;
  /** Currency of every amount of the result (capital, curve, cash, prices,
   *  costs): 'USD', or 'COP' for a book simulated in pesos. Absent on an older
   *  backend (= dollars). */
  currency?: string;
  window_start: string;
  window_end: string;
  equity: EquityPoint[];
  trades: TradeRow[];
}

export interface BacktestStatusResponse {
  job_id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  error: string | null;
  result: BacktestResultOut | null;
  /** Non-fatal run warnings (#292). Basket ones start with
   *  `basket_user_static:` (own list applied to the whole period —
   *  survivorship bias) or `basket_weight:` (no weights snapshot → market-cap
   *  fallback). `[]` while running and absent on results saved before #292. */
  warnings?: string[];
}

/** What defined the base of the `universe` stage (#292) — selection trace and
 *  `GET /strategies/{id}/holdings`. Absent on legacy responses (= filters). */
export type UniverseSource =
  | { type: 'basket'; basket_id: string; name: string; kind: 'index' | 'user' }
  | { type: 'filters' };

// ---- selection trace / funnel (issue #174, Fase B) ----
// `GET /backtests/{job_id}/selection-trace` — mirrors the section order the
// engine actually runs in: Universe → Selection rules → Ranking → Weighting →
// Execution. Fixed contract, see docs/loops-history/issue-174/design.md.

export type SelectionStageKey =
  | 'universe'
  | 'selection_rules'
  | 'ranking'
  | 'weighting'
  | 'execution';

/** A short code for WHY a candidate didn't make it past a stage — always
 *  translate this for display, never render it raw (see `reasonLabel`). */
export type SelectionExitReason =
  | 'top_n_cut'
  | 'per_sector_full'
  | 'below_floor'
  | 'no_price'
  | 'turnover_cap'
  | 'min_trade'
  | 'min_holding'
  | 'max_entries'
  // La etapa de ejecución solo nombra una causa concreta cuando es la única
  // posible; si hay varias, el backend manda este código a propósito.
  | 'execution_skip';

export interface SelectionStage {
  key: SelectionStageKey;
  count: number;
  dropped_from_prev: number;
  /** false = the strategy has no rules in this section — the stage still shows
   *  (greyed, "no rules") rather than disappearing; the count just carries over. */
  applies: boolean;
  /** #294 — only on the `weighting` stage of a `basket_weight` run: where the
   *  weights came from (`market_cap_fallback` = no snapshot yet). Null on every
   *  other stage; absent on legacy traces. */
  weights_source?: WeightsSource | null;
}

export interface SelectionRow {
  symbol_id: string;
  ticker: string;
  name: string;
  sector: string | null;
  /** The value of the `sort_by` ranking key for this candidate — null if it
   *  never reached ranking (e.g. cut by the universe or selection rules). */
  score: number | null;
  /** Position in the `sort_by` ranking — null for the same reason as `score`. */
  rank: number | null;
  /** The value of each `then_by` key for this candidate (#447) — null when it
   *  has none. Absent on traces of an API older than the tiebreak keys. */
  tiebreak_values?: Record<string, number | null> | null;
  /** Stage key where this candidate exited the funnel; null = it made it into
   *  the portfolio at the last rebalance. */
  exit_stage: SelectionStageKey | null;
  reason: SelectionExitReason | string | null;
  weight_pct: number | null;
  /** The basket's index weight for this name, in PERCENT (7.776316 = 7.78 %)
   *  — #294. Null when the basket has no snapshot for it; absent on legacy
   *  traces and on filter universes. */
  index_weight?: number | null;
}

/** Where the weighting stage's weights came from (#294). */
export type WeightsSource = 'ssga_spy' | 'market_cap' | 'market_cap_fallback';

export interface SelectionTraceResponse {
  as_of: string;
  sort_by: string;
  /** The strategy's tiebreak keys, as in the spec (#447). Absent on traces of
   *  an older API and on strategies without keys. */
  then_by?: ThenByKey[] | null;
  candidates_count: number;
  total: number;
  /** True if the backend's 5,000-row hard cap trimmed `rows` — must be surfaced
   *  in the UI, never silently swallowed. */
  truncated: boolean;
  stages: SelectionStage[];
  rows: SelectionRow[];
  /** #292 — absent on legacy traces (treat as `{ type: 'filters' }`). The
   *  weights source is NOT here: it lives on the `weighting` stage (#294). */
  universe_source?: UniverseSource;
}

// ---- per-rebalance trade log (issue #278) ----
// `GET /backtests/{job_id}/rebalances` (+ `/{seq}`). Mirrors
// app/schemas/backtest.py: EVERY ratio is a FRACTION (0.05 = 5 %), never a
// percent. A result persisted before the rebalances table answers 409.

export interface RebalanceIndexRow {
  seq: number;
  decision_date: string;
  /** Always present (the session after the decision), even when `skipped`. */
  fill_date: string;
  period_end: string;
  skipped: boolean;
  period_return: number | null;
  bench_return: number | null;
  excess: number | null;
  max_drawdown: number | null;
  turnover_pct: number | null;
  costs: number | null;
  n_entries: number | null;
  n_exits: number | null;
  n_adjust: number | null;
  n_stops: number | null;
  cash_after: number | null;
  value_after: number | null;
  n_positions_before: number | null;
  n_positions_after: number | null;
  /** portfolios-backend#351 — realized P&L booked on this rebalance:
   *  `realized_pnl = realized_pnl_rebalance + realized_pnl_off_calendar`.
   *  The off-calendar part is the exits (stops) since the PREVIOUS rebalance.
   *  The two parts are null/absent on a result saved before the backend
   *  change and not recomputed. */
  realized_pnl?: number | null;
  realized_pnl_rebalance?: number | null;
  realized_pnl_off_calendar?: number | null;
  /** Strategy Tracker only (portfolios-backend#360); absent on a backtest.
   *  `skip_reason`: why the boundary was skipped; `reason`: cadence /
   *  version_rebase / initial_materialization; `period_open`: the period is
   *  still running (returns are «to date»); `reconstructed`: the row was
   *  rebuilt from the ledger, not captured live. */
  skip_reason?: string | null;
  reason?: string | null;
  period_open?: boolean | null;
  reconstructed?: boolean | null;
}

/** Where the «Rebalanceos» views read from: a backtest job (builder) or a
 *  Strategy Tracker (portfolios-backend#362). Same response shapes; the views
 *  only branch on `kind` for wording. Callers must memoize it — its identity
 *  is the fetch key. */
export interface RebalancesSource {
  kind: 'backtest' | 'tracker';
  getIndex(): Promise<RebalancesIndexResponse>;
  getDetail(seq: number): Promise<RebalanceDetailOut>;
  downloadRebalancesCsv(): Promise<void>;
  downloadTradesCsv(): Promise<void>;
  /** Readable text for a skip / exit reason code (tracker). */
  skipReasonText?: (code: string | null | undefined) => string | null;
  exitReasonText?: (code: string | null | undefined) => string | null;
}

export interface RebalancePeriodRef {
  seq: number;
  decision_date: string;
  period_return: number;
}

export interface RebalancesSummary {
  n_executed: number;
  n_skipped: number;
  /** Share of periods (executed AND skipped) with `excess > 0`, over those
   *  with a benchmark; null when no period has one. */
  pct_periods_beating_bench: number | null;
  /** Median over EXECUTED rebalances only. */
  median_turnover_pct: number | null;
  total_costs: number;
  best: RebalancePeriodRef | null;
  worst: RebalancePeriodRef | null;
  /** portfolios-backend#351 — null/absent when no row carries the accounting.
   *  The off-calendar total includes the exits AFTER the last rebalance, which
   *  are in no row's `realized_pnl`. */
  total_realized_pnl?: number | null;
  total_realized_pnl_rebalance?: number | null;
  total_realized_pnl_off_calendar?: number | null;
}

export interface RebalancesIndexResponse {
  items: RebalanceIndexRow[];
  total: number;
  summary: RebalancesSummary;
}

/** Book at the decision CLOSE, before the fills. */
export interface PositionBefore {
  symbol_id: string;
  /** Resolved at read time (#278 fase 4); null if the symbol is gone. */
  ticker?: string | null;
  shares: number;
  /** Close of `decision_date`. */
  price: number | null;
  value: number;
  weight: number;
  entry_date: string;
  days_held: number;
  cost_basis: number;
  unrealized_pnl_pct: number | null;
  destino: 'sale' | 'recorta' | 'refuerza' | 'mantiene';
}

/** Book at the fill OPEN, after the rebalance fills and same-day stops. */
export interface PositionAfter {
  symbol_id: string;
  /** Resolved at read time (#278 fase 4); null if the symbol is gone. */
  ticker?: string | null;
  shares: number;
  /** Fill price (= as-of open of `fill_date`). */
  price: number | null;
  value: number;
  weight: number;
  target_weight: number;
  period_return: number | null;
  contribution: number | null;
  cambio: 'nueva' | 'refuerzo' | 'recorte' | 'igual';
  /** portfolios-backend#351 — the name left off-calendar inside the period:
   *  `period_return` runs to that sale's price, not to the period's close. */
  exit_date?: string | null;
  exit_reason?: string | null;
}

/** An off-calendar exit (stop_loss / trailing_stop_atr / stale_price_feed)
 *  with its P&L, gross of costs — portfolios-backend#351. */
export interface OffCalendarExit {
  symbol_id: string;
  ticker?: string | null;
  date: string;
  reason: string;
  shares: number;
  /** Sale price (the open of `date`). */
  price: number;
  /** Average cost when sold. */
  cost_basis: number;
  value: number;
  cost: number;
  /** `(price − cost_basis) × shares`. */
  pnl: number;
  /** `price / cost_basis − 1` (fraction). */
  pnl_pct: number | null;
}

export interface RebalanceDetailOut {
  seq: number;
  decision_date: string;
  fill_date: string;
  period_end: string;
  skipped: boolean;
  /** The index row's metrics (same keys as `RebalanceIndexRow`, plus any the
   *  backend adds, e.g. `realized_pnl`). */
  metrics: Record<string, unknown>;
  positions_before: PositionBefore[];
  positions_after: PositionAfter[];
  /** The rebalance's own fills (from `fill_indexes`). */
  trades: TradeRow[];
  /** Off-calendar exits (by `reason`) booked on this rebalance: the ones since
   *  the previous rebalance (portfolios-backend#351). On a result saved before
   *  that change: the ones within the period that follows. */
  stops: TradeRow[];
  /** The same exits with their P&L (they add up to
   *  `metrics.realized_pnl_off_calendar`). Empty/absent on an old result. */
  off_calendar_exits?: OffCalendarExit[];
  /** Only on the LAST rebalance: the exits after it. Not part of its
   *  `realized_pnl`. */
  off_calendar_exits_after?: OffCalendarExit[];
  /** Strategy Tracker only — see `RebalanceIndexRow`. */
  skip_reason?: string | null;
  reason?: string | null;
  period_open?: boolean | null;
  reconstructed?: boolean | null;
}

// ---- form config (UI-side) ----

export interface BuilderConfig {
  name: string;
  // general parameters (currency is locked, the benchmark follows the market;
  // metric is selectable)
  performanceMetric: PerformanceMetric;
  /** #428 — the strategy's market. 'US' (default) is the pre-#428 universe:
   *  `country: ['US']` + SPY, byte-identical spec. 'CO' = `country: ['CO']` +
   *  ICOLCAP.CL; with a basket only the benchmark follows it. Never mixed. */
  market: Market;
  // investment universe (instrument type is locked; country follows the market)
  /** #296 — where the BASE universe comes from. 'filters' (default) = the
   *  pre-#296 universe (country US + company size + rules), byte-identical
   *  payload. 'basket' = `universe.basket_id` replaces country / company size
   *  (the basket defines them); exclusions + additional rules still AND. */
  universeSource: 'filters' | 'basket';
  /** The chosen basket (only meaningful with universeSource 'basket'). */
  basketId: string | null;
  companySizes: MarketCapBucket[];
  excluded: ExcludedSymbol[];
  // "Additional rules" — fundamental/performance filters that CONSTRAIN the
  // investment universe (and therefore the Layer-1 sector weighting base). They
  // map into spec.universe. Pre-existing strategies' filters load here. Each
  // entry is a loose rule or an OR group of alternative rules (issue #173) —
  // see `RuleEntry`.
  additionalRules: RuleEntry[];
  // "Selection rules" — the SAME field catalog, but applied as a post-universe
  // phase: they narrow which names are ranked/picked WITHOUT shrinking the
  // universe or the weighting base. They map into spec.selection_filters.
  selectionFilters: RuleEntry[];
  // "Hold conditions" (#310, Section 8) — the same catalog again, but they only
  // decide whether a name ALREADY in the book survives the rebalance (OR'd with
  // the universe + selection filters). They map into spec.hold_filters.
  holdFilters: RuleEntry[];
  // universe (PIT-safe). rating / trend_strength / smart_momentum have no
  // dedicated knobs since issue #98, nor sector since #375 — they are ordinary
  // catalog filters (Additional-rules rows) now.
  // entry / exit (the real 8 trade-state knobs, friendly subset shown)
  minEr: number; // min_er 0..1
  useTrailStop: boolean;
  trailAtrMult: number; // trail_atr_mult
  exitRatingLong: number; // exit_rating_long
  // selection
  sortBy: string;
  sortOrder: SortOrder;
  /** «Then by» rows (#447) → `selection.then_by`; empty = no tiebreak keys. */
  thenBy: ThenByKey[];
  topN: number;
  perSector: boolean;
  maxPerSector: number;
  // weighting (legacy single-stage — still read from older saved specs). Since
  // #296 `basket_weight` here selects the «Index weight» method: cfgToSpec then
  // emits `weighting: { method: 'basket_weight' }` and no `layered` — but only
  // with a basket universe; any other value keeps the vestigial `equal`.
  weight: WeightMethod;
  // layered weighting: layer 1 (sector base) picks WHICH population the sector
  // shares are measured over; layer 2 (sector tilt) is locked; layer 3
  // (intra-sector) is the pluggable method. `sectorDeltas` is keyed by FMP
  // sector name and held in PERCENT (UI) — divided by 100 into the spec.
  layer1Method: Layer1Method;
  /** Reference population size for `top_marketcap`. NOT `topN` above — that one
   *  is the SELECTION top-N (how many holdings the book carries). '' = unset. */
  layer1TopN: number | '';
  layer3Method: Layer3Method;
  layer3Gamma: number | ''; // only rating_weighted; '' = default (1.0)
  sectorDeltas: Record<string, number>; // FMP sector → % relative tilt
  sectorCaps: Record<string, number>; // FMP sector → max weight in PERCENT (30 = 30%)
  // Per-name max weight in PERCENT (10 = cap every position at 10%); '' = uncapped.
  // Applies to any strategy (both paths); divided by 100 into spec.max_position_weight.
  maxPositionWeight: number | '';
  // Per-name min weight in PERCENT (5 = drop positions under 5%); '' = no floor.
  // Divided by 100 into spec.min_position_weight; must stay below maxPositionWeight.
  minPositionWeight: number | '';
  // rebalance (Section 8 — issue #158)
  rebalance: Cadence;
  /** Which trading day of the period the rebalance fires on. Always populated
   *  in the form (default `period_start`) — cfgToSpec omits it from the wire
   *  spec when it equals that default. */
  rebalanceOn: RebalanceOn;
  // --- Reglas de rebalanceo (épica #154). '' = sin usar (el spec las omite).
  // OJO con las unidades: en el formulario se escriben en PORCENTAJE y
  // cfgToSpec las divide por 100, salvo holdRankBuffer y trailingStopAtr
  // (multiplicadores) y los tres campos en días (enteros).
  /** Multiplicador sobre top_n; > 1. */
  holdRankBuffer: number | '';
  prioritizeHeld: boolean;
  /** Días. Solo backtest. */
  minHoldingDays: number | '';
  /** Nombres nuevos por rebalanceo. Solo backtest. */
  maxEntriesPerRebalance: number | '';
  /** % del libro. */
  maxTurnoverPct: number | '';
  /** % del portafolio. */
  cashBufferPct: number | '';
  /** % del total. */
  minTradePct: number | '';
  /** Puntos porcentuales de desviación de peso. */
  driftBandPct: number | '';
  /** % de caída desde el costo. */
  stopLossPct: number | '';
  /** Múltiplos de ATR. */
  trailingStopAtr: number | '';
  /** Días de feed muerto. Solo tracker en vivo. */
  exitOnStalePriceDays: number | '';
  // costs
  commission: number;
  slippage: number;
  // validation
  startDate: string;
  endDate: string;
  oosSplit: number; // 0..50 (%)
  minTrades: number;
}

/** A saved strategy in the local list (no backend list endpoint in v1). */
export interface SavedStrategy {
  id: string; // strategy_id from the backend (or a local draft id)
  name: string;
  // 'saved' = persisted on the server (e.g. created by the AI assistant) but not
  // yet backtested in this client; 'draft' = local-only; 'backtested' = has a run.
  status: 'draft' | 'backtested' | 'saved';
  updated: number; // epoch ms
  cfg: BuilderConfig;
  /** Raw server spec (server-persisted strategies only). Carried so an EDIT can
   *  round-trip WITHOUT losing the filters the form does not expose (the lossy
   *  specToConfig gap of #34): saving merges the form output over this spec. */
  spec?: StrategySpec;
  /** Provenance (issue #58): template slug/version this strategy came from. */
  templateSlug?: string | null;
  templateVersion?: number | null;
  jobId?: string;
  summary?: {
    totalReturn: number;
    sharpe: number;
    maxDD: number;
    trades: number;
    lowConf: boolean;
  };
  spark?: number[];
}
