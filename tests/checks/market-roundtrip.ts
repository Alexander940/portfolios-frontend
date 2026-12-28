/**
 * Verificación ejecutable del mercado en el formulario del builder
 * (portfolios-backend#428, HU7 de la épica #421).
 *
 *     npx vite-node tests/checks/market-roundtrip.ts
 *     MARKET_SNAPSHOT_WRITE=1 npx vite-node tests/checks/market-roundtrip.ts   # sólo en la base
 *
 * Lo que se protege (oráculo del design):
 *   - T1: `market = 'CO'` → `universe.country: ['CO']`, `general.benchmark:
 *     'ICOLCAP.CL'`, sin `market_cap_category` (aunque el borrador tenga
 *     tamaños elegidos);
 *   - T2: `market = 'US'` (o un borrador sin el campo) → spec idéntica byte a
 *     byte a la de la base `658584f` para cada fixture: configs del formulario,
 *     specs guardadas abiertas y re-guardadas (`mergeSpecPreserving`), «Copy
 *     from universe» y el aviso de filtros live-only. El snapshot se grabó con
 *     el código de la base (`MARKET_SNAPSHOT_WRITE=1`) y no se regenera;
 *   - T3: ida y vuelta spec → formulario → spec estable para `country: ['US']`,
 *     `country: ['CO']`, `exchange: ['BVC']`, sin mercado y basket colombiano;
 *   - M1–M4: el cambio de mercado (lo que no aplica y cómo se quita) y la
 *     lectura de los errores `[market_history]` del linter.
 *
 * El módulo se importa entero (`import * as`) para que, sin implementación,
 * cada caso falle con su nombre en vez de abortar el script (red-first).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import * as M from '../../src/features/strategy-builder/mapping';
import type {
  BuilderConfig,
  ComparisonRule,
  FilterGroup,
  FundamentalFilter,
  StrategySpec,
} from '../../src/features/strategy-builder/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const X = M as any;

let fail = 0;
const ok = (name: string, cond: boolean, detail?: string) => {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    console.log(`FAIL ${name}${detail ? `\n  ${detail}` : ''}`);
    fail++;
  }
};
const eq = (name: string, got: unknown, want: unknown) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  ok(name, g === w, `got:  ${g}\n  want: ${w}`);
};
const run = (name: string, fn: () => void) => {
  try {
    fn();
  } catch (e) {
    console.log(`FAIL ${name}\n  threw: ${(e as Error).message}`);
    fail++;
  }
};

// ---------------------------------------------------------------- fixtures --

const rng = (key: FundamentalFilter['key'], min: number | '', max: number | ''): FundamentalFilter => ({
  key,
  type: 'range',
  min,
  max,
});
const multi = (key: FundamentalFilter['key'], values: string[]): FundamentalFilter => ({
  key,
  type: 'multiselect',
  values,
});
const cmpV = (left: string, op: ComparisonRule['op'], value: number): ComparisonRule => ({
  kind: 'comparison',
  id: `c-${left}-${op}-${value}`,
  left,
  op,
  right: { value },
});
const cmpF = (left: string, op: ComparisonRule['op'], field: string): ComparisonRule => ({
  kind: 'comparison',
  id: `c-${left}-${op}-${field}`,
  left,
  op,
  right: { field },
});
const group = (...options: FilterGroup['options']): FilterGroup => ({ id: 'g', options });

/** Form states (patches over DEFAULT_CONFIG). JSON-serializable on purpose:
 *  they are stored in the snapshot next to the spec they produced. */
const CONFIGS: Record<string, Partial<BuilderConfig>> = {
  A_default: {},
  B_sizes_rules: {
    companySizes: ['large', 'mid'],
    excluded: [{ symbolId: 'sym-1', ticker: 'AAA', name: 'Aaa' }],
    additionalRules: [rng('rating', 1, ''), rng('gross_margin', 15, ''), multi('sector', ['Technology', 'Energy'])],
    selectionFilters: [rng('pe_ratio', '', 30), rng('adx', 20, '')],
    holdFilters: [rng('rating', 0, '')],
  },
  C_basket_index_weight: {
    universeSource: 'basket',
    basketId: 'bkt-sp500',
    weight: 'basket_weight',
    additionalRules: [multi('sector', ['Technology'])],
  },
  D_layered: {
    layer1Method: 'top_marketcap',
    layer1TopN: 500,
    layer3Method: 'rating_weighted',
    layer3Gamma: 1.5,
    sectorDeltas: { Technology: 10, Energy: -5 },
    sectorCaps: { Technology: 30 },
    maxPositionWeight: 10,
    minPositionWeight: 1,
  },
  E_rebalance_rules: {
    rebalance: 'quarterly',
    rebalanceOn: 'period_end',
    holdRankBuffer: 1.5,
    prioritizeHeld: true,
    minHoldingDays: 30,
    maxEntriesPerRebalance: 5,
    maxTurnoverPct: 40,
    cashBufferPct: 2,
    minTradePct: 0.5,
    driftBandPct: 3,
    stopLossPct: 15,
    trailingStopAtr: 3,
    exitOnStalePriceDays: 10,
  },
  F_or_groups_comparisons: {
    additionalRules: [
      rng('rating', 1, ''),
      group([rng('pe_ratio', '', 15)], [multi('sector', ['Technology']), rng('return_3m', 5, '')]),
      cmpF('return_3m', 'gt', 'return_6m'),
    ],
    selectionFilters: [cmpV('gross_margin', 'gte', 15), group([rng('adx', 25, '')], [rng('fss', 60, '')])],
  },
  G_news: {
    sortBy: 'news_score',
    additionalRules: [multi('news_level', ['alcista']), rng('news_score', 10, '')],
    selectionFilters: [multi('news_events_none', ['litigio'])],
  },
  H_hold_country_size: {
    holdFilters: [multi('country', ['US']), multi('market_cap_category', ['large']), rng('rating', -1, '')],
  },
  I_exchange_us: {
    companySizes: ['small'],
    additionalRules: [multi('exchange', ['NASDAQ', 'NYSE'])],
    sortBy: 'market_cap',
    sortOrder: 'asc',
    topN: 40,
    perSector: true,
    maxPerSector: 3,
  },
};

/** A stored spec as the backend serializes it (with its nulls), for the
 *  open → save paths. */
const storedSpec = (universe: Record<string, unknown>, extra: Partial<StrategySpec> = {}): StrategySpec =>
  ({
    general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'sharpe' },
    universe: { ...universe, sort_by: 'ticker', sort_order: 'asc', limit: 50, offset: 0 },
    entry_exit: {
      mode: 'trade_state',
      min_er: 0.3,
      max_sm_atr_mult: 10,
      atr_spike_mult: 2,
      trail_atr_mult: 3,
      emergency_atr_mult: 4,
      exit_rating_long: -1,
      exit_rating_short: 1,
      use_trail_stop: true,
    },
    selection: { sort_by: 'rating', sort_order: 'desc', top_n: 20, per_sector: null },
    weighting: { method: 'equal' },
    layered: null,
    max_position_weight: null,
    min_position_weight: null,
    selection_filters: null,
    hold_filters: null,
    rebalance: { cadence: 'monthly' },
    costs: { commission_bps: 5, slippage_bps: 8 },
    validation: { start: '2019-01-01', end: '2024-01-01', oos_split: 0.2, min_n_trades: 30 },
    ...extra,
  }) as unknown as StrategySpec;

const SPECS: Record<string, StrategySpec> = {
  S1_us_country: storedSpec({ country: ['US'], rating: { min: 1, max: null }, market_cap_category: ['large'] }),
  S2_no_market: storedSpec({ rating: { min: 2, max: null }, sector: ['Technology'] }),
  S3_live_only: storedSpec({ country: ['US'], dividend_yield: { min: 0.02, max: null }, volatility_252d: { min: null, max: 0.4 } }),
  S4_basket_spy: storedSpec({ basket_id: 'bkt-sp500', sector: ['Energy'] }, { weighting: { method: 'basket_weight' } } as Partial<StrategySpec>),
  S5_hold_and_selection: storedSpec(
    { country: ['US'] },
    {
      selection_filters: { pe_ratio: { min: null, max: 20 } },
      hold_filters: { country: ['US'], rating: { min: 0, max: null } },
    } as unknown as Partial<StrategySpec>,
  ),
};

const cfgOf = (patch: Partial<BuilderConfig>): BuilderConfig =>
  M.normalizeCfg({ ...M.DEFAULT_CONFIG, ...JSON.parse(JSON.stringify(patch)) } as BuilderConfig);

/** Everything T2 compares, as JSON strings (byte for byte). */
function usOutputs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, patch] of Object.entries(CONFIGS)) {
    const cfg = cfgOf(patch);
    out[`cfg:${k}`] = JSON.stringify(M.cfgToSpec(cfg));
    out[`hold-copy:${k}`] = JSON.stringify(
      M.holdRulesFromUniverse(cfg).map((r) => ('id' in r ? { ...r, id: 'x' } : r)),
    );
  }
  for (const [k, spec] of Object.entries(SPECS)) {
    const cfg = M.specToConfig(spec, 'n');
    const formSpec = M.cfgToSpec(cfg);
    out[`open-save:${k}`] = JSON.stringify(formSpec);
    out[`merge:${k}`] = JSON.stringify(M.mergeSpecPreserving(spec, formSpec));
    out[`live-only:${k}`] = JSON.stringify(M.unsupportedUniverseFilters(spec));
  }
  return out;
}

const SNAPSHOT = new URL('./market-snapshot-658584f.json', import.meta.url);

if (process.env.MARKET_SNAPSHOT_WRITE === '1') {
  writeFileSync(
    SNAPSHOT,
    `${JSON.stringify(
      {
        _comment:
          'Grabado con el código de la base 658584f (portfolios-backend#428, T2): specs de EE. UU. que el formulario debe seguir produciendo byte a byte. No regenerar.',
        outputs: usOutputs(),
      },
      null,
      2,
    )}\n`,
  );
  console.log(`snapshot written: ${Object.keys(usOutputs()).length} outputs`);
  process.exit(0);
}

// ----------------------------------------------------------------------- T2 --

run('T2 snapshot 658584f', () => {
  const snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as { outputs: Record<string, string> };
  const now = usOutputs();
  ok('T2 same output keys', JSON.stringify(Object.keys(now)) === JSON.stringify(Object.keys(snap.outputs)));
  for (const [k, want] of Object.entries(snap.outputs)) eq(`T2 ${k}`, now[k], want);
  // An explicit `market: 'US'` is the same as a draft without the field.
  for (const [k, patch] of Object.entries(CONFIGS)) {
    eq(
      `T2 explicit US ${k}`,
      JSON.stringify(M.cfgToSpec(cfgOf({ ...patch, market: 'US' } as Partial<BuilderConfig>))),
      snap.outputs[`cfg:${k}`],
    );
  }
  ok('T2 default market is US', (M.DEFAULT_CONFIG as unknown as { market?: string }).market === 'US');
  ok('T2 draft without market normalizes to US', (cfgOf({}) as unknown as { market?: string }).market === 'US');
});

// ----------------------------------------------------------------------- T1 --

const co = (patch: Partial<BuilderConfig>) => cfgOf({ ...patch, market: 'CO' } as Partial<BuilderConfig>);

run('T1 Colombian spec', () => {
  const spec = M.cfgToSpec(co({ companySizes: ['large'], additionalRules: [rng('rating', 1, '')] }));
  eq('T1 country CO', spec.universe.country, ['CO']);
  eq('T1 benchmark ICOLCAP.CL', spec.general.benchmark, 'ICOLCAP.CL');
  // The book of a Colombian strategy is simulated in pesos, over BVC shares
  // only (`country` alone would let in the New York ADRs, quoted in dollars).
  eq('T1 currency is COP', spec.general.currency, 'COP');
  eq('T1 exchange BVC', spec.universe.exchange, ['BVC']);
  ok('T1 no market_cap_category', !('market_cap_category' in spec.universe));
  eq('T1 universe key order', Object.keys(spec.universe), ['country', 'exchange', 'rating']);
  // Same shape as a US spec: only country + exchange + currency + benchmark differ.
  const us = M.cfgToSpec(cfgOf({ additionalRules: [rng('rating', 1, '')] }));
  eq('T1 US currency stays USD', us.general.currency, 'USD');
  ok('T1 US has no exchange', !('exchange' in us.universe));
  const strip = (s: StrategySpec) => {
    const universe = { ...(s.universe as Record<string, unknown>) };
    delete universe.exchange;
    return JSON.stringify({
      ...s,
      general: { ...s.general, benchmark: '-', currency: '-' },
      universe: { ...universe, country: ['-'] },
    });
  };
  eq('T1 otherwise identical to the US spec', strip(spec), strip(us));
  // Basket + CO: no country (the basket defines it), benchmark from the market.
  const b = M.cfgToSpec(co({ universeSource: 'basket', basketId: 'bkt-co' }));
  eq('T1 basket universe', b.universe, { basket_id: 'bkt-co' });
  eq('T1 basket benchmark', b.general.benchmark, 'ICOLCAP.CL');
  eq('T1 benchmarkFor', [X.benchmarkFor?.('US'), X.benchmarkFor?.('CO')], ['SPY', 'ICOLCAP.CL']);
  // «Copy from universe» brings the Colombian country and exchange across.
  eq('T1 hold copy country CO', M.holdRulesFromUniverse(co({})), [
    multi('exchange', ['BVC']),
    multi('country', ['CO']),
  ]);
  // The fixed exchange never shows up as an additional rule of the form.
  eq('T1 exchange is not a form rule', M.specToConfig(spec, 'x').additionalRules, [rng('rating', 1, '')]);
  eq('T1 currencyFor', [X.currencyFor?.('US'), X.currencyFor?.('CO')], ['USD', 'COP']);
});

// ----------------------------------------------------------------------- T3 --

const roundTrip = (s: StrategySpec) => M.cfgToSpec(M.specToConfig(s, 'n'));
const marketOfCfg = (s: StrategySpec) => (M.specToConfig(s, 'n') as unknown as { market?: string }).market;

run('T3 round trips', () => {
  const coSpec = storedSpec(
    { country: ['CO'], rating: { min: 1, max: null } },
    { general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'ICOLCAP.CL', performance_metric: 'cagr' } } as unknown as Partial<StrategySpec>,
  );
  const bvcSpec = storedSpec(
    { exchange: ['BVC'] },
    { general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'ICOLCAP.CL', performance_metric: 'cagr' } } as unknown as Partial<StrategySpec>,
  );
  const coBasket = storedSpec(
    { basket_id: 'bkt-co' },
    { general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'ICOLCAP.CL', performance_metric: 'cagr' } } as unknown as Partial<StrategySpec>,
  );
  const cases: [string, StrategySpec, string][] = [
    ['US', SPECS.S1_us_country, 'US'],
    ['CO', coSpec, 'CO'],
    ['BVC', bvcSpec, 'CO'],
    ['no market', SPECS.S2_no_market, 'US'],
    ['CO basket', coBasket, 'CO'],
    ['US basket', SPECS.S4_basket_spy, 'US'],
  ];
  for (const [name, s, market] of cases) {
    eq(`T3 ${name}: market read as ${market}`, marketOfCfg(s), market);
    const r1 = roundTrip(s);
    const r2 = roundTrip(r1);
    eq(`T3 ${name}: stable (second trip == first)`, r2, r1);
    eq(`T3 ${name}: benchmark`, r1.general.benchmark, market === 'CO' ? 'ICOLCAP.CL' : 'SPY');
    if (!s.universe.basket_id) eq(`T3 ${name}: country`, r1.universe.country, [market]);
  }
  // A Colombian spec saved before the peso book (dollars, country only) comes
  // back as pesos + BVC the next time it is saved.
  eq('T3 CO: universe gains the BVC exchange', roundTrip(coSpec).universe, {
    country: ['CO'],
    exchange: ['BVC'],
    rating: { min: 1 },
  });
  eq('T3 CO: currency becomes COP', roundTrip(coSpec).general.currency, 'COP');
  eq('T3 BVC: exchange kept', roundTrip(bvcSpec).universe, { country: ['CO'], exchange: ['BVC'] });
  // Mixed exchange (BVC + NYSE) is US for the backend (`_filter_market`).
  eq('T3 mixed exchange is US', marketOfCfg(storedSpec({ exchange: ['BVC', 'NYSE'] })), 'US');
  // Merge of a Colombian spec keeps it Colombian.
  const merged = M.mergeSpecPreserving(coSpec, roundTrip(coSpec));
  eq('T3 CO merge', [merged.universe.country, merged.general.benchmark], [['CO'], 'ICOLCAP.CL']);
});

// ------------------------------------------------------------------- M1–M4 --

run('M1 conflicts US → CO', () => {
  const cfg = cfgOf({
    companySizes: ['large', 'mid'],
    sortBy: 'news_score',
    additionalRules: [
      rng('rating', 1, ''),
      multi('news_level', ['alcista']),
      multi('exchange', ['NYSE']),
      group([rng('news_score', 5, '')], [rng('adx', 20, '')]),
    ],
    selectionFilters: [multi('news_events_any', ['litigio']), cmpF('news_score', 'gt', 'news_evidence')],
    holdFilters: [multi('market_cap_category', ['large']), multi('country', ['US']), rng('rating', 0, '')],
  });
  const conflicts = X.marketConflicts(cfg, 'CO') as { label: string }[];
  ok('M1 lists company size', conflicts.some((c) => /Company size/.test(c.label)), JSON.stringify(conflicts));
  ok('M1 lists news level', conflicts.some((c) => /News level/.test(c.label)));
  ok('M1 lists news inside OR group', conflicts.some((c) => /News score/.test(c.label) && /OR group/.test(c.label)));
  ok('M1 lists the US exchange row', conflicts.some((c) => /Exchange/.test(c.label)));
  ok('M1 lists the news comparison', conflicts.some((c) => /News score/.test(c.label) && /Selection/.test(c.label)));
  ok('M1 lists the hold company size', conflicts.some((c) => /Company size/.test(c.label) && /Hold/.test(c.label)));
  ok('M1 lists the hold country', conflicts.some((c) => /Country/.test(c.label) && /Hold/.test(c.label)));
  ok('M1 lists the news ranking', conflicts.some((c) => /Rank by/.test(c.label)));
  ok('M1 no conflict for plain rating', !conflicts.some((c) => /: Rating /.test(c.label)));
  const next = X.applyMarket(cfg, 'CO') as BuilderConfig;
  eq('M1 applied market', (next as unknown as { market: string }).market, 'CO');
  eq('M1 company size cleared', next.companySizes, []);
  eq('M1 sort reset', next.sortBy, 'rating');
  // The OR group loses its news alternative → one option left → loose rules.
  eq('M1 additional rules', next.additionalRules, [rng('rating', 1, ''), rng('adx', 20, '')]);
  eq('M1 selection filters', next.selectionFilters, []);
  eq('M1 hold filters', next.holdFilters, [rng('rating', 0, '')]);
  eq('M1 nothing left to clear', X.marketConflicts(next, 'CO'), []);
});

run('M2 conflicts CO → US and no-ops', () => {
  const cfg = co({ additionalRules: [multi('exchange', ['BVC']), rng('rating', 1, '')], holdFilters: [multi('country', ['CO'])] });
  const conflicts = X.marketConflicts(cfg, 'US') as { label: string }[];
  eq('M2 two conflicts', conflicts.length, 2);
  const next = X.applyMarket(cfg, 'US') as BuilderConfig;
  eq('M2 rules', next.additionalRules, [rng('rating', 1, '')]);
  eq('M2 hold', next.holdFilters, []);
  eq('M2 a plain US form has nothing to clear', X.marketConflicts(cfgOf({}), 'CO'), []);
  eq('M2 BVC exchange is fine in CO', X.marketConflicts(co({ additionalRules: [multi('exchange', ['BVC'])] }), 'CO'), []);
});

run('M3 hidden fields for CO', () => {
  ok('M3 news hidden', X.fieldHiddenInMarket('news_level', 'CO') === true && X.fieldHiddenInMarket('news_score', 'CO') === true);
  ok('M3 hold company size hidden', X.fieldHiddenInMarket('market_cap_category', 'CO') === true);
  ok('M3 rating shown', X.fieldHiddenInMarket('rating', 'CO') === false);
  ok('M3 nothing hidden in US', X.fieldHiddenInMarket('news_level', 'US') === false);
});

run('M4 market_history errors', () => {
  const err =
    "internal error: spec is not point-in-time-safe for a backtest:\n" +
    "  - universe.adx[market_history]: 'adx' (source 'ti') — 'adx' en universe.adx: el mercado colombiano (CO) tiene historia de indicadores técnicos desde 2023-12-26\n" +
    "  - selection_filters.any_of[0].options[1].pe_ratio[market_history]: 'pe_ratio' (source 'quarterly') — 'pe_ratio' en selection_filters: desde 2021-03-31\n" +
    "  - hold_filters.news_score[market_history]: 'news_score' (source 'news') — sin historia de noticias\n" +
    "  - selection.sort_by[market_history]: 'market_cap' (source 'val') — sin historia de valoración\n" +
    "  - layered.layer1.method[market_history]: 'universe_marketcap' (source 'val') — market cap\n" +
    "  - rebalance.trailing_stop_atr[market_history]: 'atr_calm' (source 'ti') — atr\n" +
    "  - universe.pe_ratio: 'pe_ratio' (source 'fund') — otra regla";
  const got = X.marketHistoryErrors(err) as Record<string, string> | null;
  ok('M4 parsed', !!got, String(got));
  if (!got) return;
  ok('M4 universe → additionalRules', /ADX/.test(got.additionalRules ?? '') && /2023-12-26/.test(got.additionalRules ?? ''));
  ok('M4 selection_filters (in any_of) → selectionFilters', /P\/E ratio/.test(got.selectionFilters ?? ''));
  ok('M4 hold_filters → holdFilters', /News score/.test(got.holdFilters ?? ''));
  ok('M4 selection.sort_by → sortBy', /market cap|Market Cap/i.test(got.sortBy ?? ''));
  ok('M4 layered → weighting', /market cap/.test(got.weighting ?? ''));
  ok('M4 trailing stop → trailingStopAtr', /atr/.test(got.trailingStopAtr ?? ''));
  // Lines of the other lint rules are routed by their location too.
  ok('M4 other lint lines → their section', /otra regla/.test(got.additionalRules ?? '') && !got.form);
  eq('M4 no market_history → null', X.marketHistoryErrors("spec is not point-in-time-safe:\n  - universe.pe_ratio: 'pe_ratio' (source 'fund') — x"), null);
  eq('M4 no error → null', X.marketHistoryErrors(null), null);
});

console.log(fail ? `\n${fail} FALLOS` : '\nTODO VERDE');
process.exit(fail ? 1 : 0);
