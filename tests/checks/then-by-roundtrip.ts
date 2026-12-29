/**
 * Verificación ejecutable de las claves «Then by» del ranking
 * (portfolios-backend#447, HU4 de la épica #440).
 *
 *     npx vite-node tests/checks/then-by-roundtrip.ts
 *     THEN_BY_SNAPSHOT_WRITE=1 npx vite-node tests/checks/then-by-roundtrip.ts   # sólo en la base
 *
 * Lo que se protege (oráculo del design):
 *   - T1: una estrategia SIN claves de desempate produce un spec idéntico byte
 *     a byte al de la base `c3e3c5e` (sin la clave `then_by`): configs del
 *     formulario, borradores guardados antes de que existiera el campo y specs
 *     guardadas abiertas y re-guardadas (`mergeSpecPreserving`). El snapshot se
 *     grabó con el código de la base (`THEN_BY_SNAPSHOT_WRITE=1`) y no se
 *     regenera;
 *   - T2: `cfg.thenBy` → `selection.then_by` en orden; lista vacía → sin clave;
 *   - T3: ida y vuelta spec → formulario → spec estable con 1, 2 y 3 claves;
 *     quitar todas las filas de una estrategia guardada quita la clave;
 *   - T4: `sharpe_6m` es una opción de ranking; las opciones de una fila
 *     excluyen «Rank by», las otras filas y lo oculto en el mercado;
 *   - T5: cambiar «Rank by» o el mercado quita las filas que ya no valen;
 *   - T6: los errores del linter en `selection.then_by[i]` (con y sin sufijo)
 *     van a la fila i.
 *
 * El módulo se importa entero (`import * as`) para que, sin implementación,
 * cada caso falle con su nombre en vez de abortar el script (red-first).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import * as M from '../../src/features/strategy-builder/mapping';
import type { BuilderConfig, StrategySpec } from '../../src/features/strategy-builder/types';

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

const BASE_SPEC: StrategySpec = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe: { country: ['US'], rating: { min: 1 } },
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  // `per_sector: null` as the form writes it, so a re-save is the identity.
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25, per_sector: null },
  weighting: { method: 'equal' },
  rebalance: { cadence: 'monthly' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2019-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
} as unknown as StrategySpec;

const withSel = (sel: Record<string, unknown>): StrategySpec =>
  ({ ...BASE_SPEC, selection: { ...BASE_SPEC.selection, ...sel } }) as unknown as StrategySpec;

const CO_SPEC = {
  ...BASE_SPEC,
  general: { ...BASE_SPEC.general, currency: 'COP', benchmark: 'ICOLCAP.CL' },
  universe: { country: ['CO'], exchange: ['BVC'] },
} as unknown as StrategySpec;

/** A draft saved before `thenBy` existed (localStorage): no such property. */
function legacyDraft(over: Partial<BuilderConfig> = {}): BuilderConfig {
  const cfg = { ...M.DEFAULT_CONFIG, ...over } as Record<string, unknown>;
  delete cfg.thenBy;
  return cfg as unknown as BuilderConfig;
}

/** What the builder sends for a saved strategy opened and saved untouched. */
const resave = (spec: StrategySpec): StrategySpec =>
  M.mergeSpecPreserving(spec, M.cfgToSpec(M.normalizeCfg(M.specToConfig(spec, 'x'))));

// Every output here is a strategy WITHOUT tiebreak keys: its body must not
// change with this feature.
const NO_THEN_BY: Record<string, () => unknown> = {
  'default config': () => M.cfgToSpec(M.DEFAULT_CONFIG),
  'legacy draft (no thenBy property)': () => M.cfgToSpec(M.normalizeCfg(legacyDraft())),
  'legacy draft, sort by alpha asc, per sector': () =>
    M.cfgToSpec(
      M.normalizeCfg(legacyDraft({ sortBy: 'alpha', sortOrder: 'asc', perSector: true, maxPerSector: 3, topN: 40 })),
    ),
  'legacy draft, Colombia': () => M.cfgToSpec(M.normalizeCfg(legacyDraft({ market: 'CO' }))),
  'saved spec re-saved': () => resave(BASE_SPEC),
  'saved spec re-saved, per_sector + market_cap': () =>
    resave(withSel({ sort_by: 'market_cap', sort_order: 'desc', top_n: 10, per_sector: 2 })),
  'saved spec re-saved, Colombia': () => resave(CO_SPEC),
};

// ---------------------------------------------------------------- snapshot --

const SNAPSHOT = new URL('./then-by-snapshot-c3e3c5e.json', import.meta.url);

if (process.env.THEN_BY_SNAPSHOT_WRITE === '1') {
  const outputs: Record<string, string> = {};
  for (const [name, fn] of Object.entries(NO_THEN_BY)) outputs[name] = JSON.stringify(fn());
  writeFileSync(SNAPSHOT, JSON.stringify({ base: 'c3e3c5e', outputs }, null, 2) + '\n');
  console.log(`snapshot written: ${Object.keys(outputs).length} outputs`);
  process.exit(0);
}

// ---------------------------------------------------------------------- T1 --

run('T1 snapshot', () => {
  const snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as { outputs: Record<string, string> };
  for (const [name, fn] of Object.entries(NO_THEN_BY)) {
    run(`T1 ${name}`, () => {
      const got = JSON.stringify(fn());
      eq(`T1 sin claves — cuerpo idéntico a la base: ${name}`, got, snap.outputs[name]);
      ok(`T1 sin claves — sin «then_by»: ${name}`, !got.includes('then_by'));
    });
  }
});

run('T1 specToConfig sin la clave', () => {
  eq('T1 spec sin then_by → thenBy []', M.specToConfig(BASE_SPEC, 'x').thenBy, []);
  eq('T1 spec con then_by: [] → thenBy []', M.specToConfig(withSel({ then_by: [] }), 'x').thenBy, []);
  eq('T1 spec con then_by: null → thenBy []', M.specToConfig(withSel({ then_by: null }), 'x').thenBy, []);
  eq('T1 borrador viejo normalizado → thenBy []', M.normalizeCfg(legacyDraft()).thenBy, []);
  eq('T1 DEFAULT_CONFIG.thenBy', M.DEFAULT_CONFIG.thenBy, []);
});

// ---------------------------------------------------------------------- T2 --

const TWO = [
  { field: 'sharpe_6m', order: 'desc' },
  { field: 'market_cap', order: 'asc' },
];

run('T2 cfg → spec', () => {
  const spec = M.cfgToSpec({ ...M.DEFAULT_CONFIG, thenBy: TWO } as BuilderConfig);
  eq('T2 dos claves, en orden', (spec.selection as unknown as Record<string, unknown>).then_by, TWO);
  eq(
    'T2 el resto de selection no cambia',
    { ...spec.selection, then_by: undefined },
    { ...M.cfgToSpec(M.DEFAULT_CONFIG).selection, then_by: undefined },
  );
  const empty = M.cfgToSpec({ ...M.DEFAULT_CONFIG, thenBy: [] } as BuilderConfig);
  ok('T2 lista vacía → sin la clave', !('then_by' in empty.selection));
  eq('T2 lista vacía = default', empty, M.cfgToSpec(M.DEFAULT_CONFIG));
});

// ---------------------------------------------------------------------- T3 --

run('T3 ida y vuelta', () => {
  const cases: [string, { field: string; order: string }[]][] = [
    ['una clave', [{ field: 'sharpe_6m', order: 'desc' }]],
    ['dos claves', TWO],
    ['tres claves', [...TWO, { field: 'adx', order: 'desc' }]],
  ];
  for (const [name, keys] of cases) {
    const spec = withSel({ then_by: keys });
    eq(`T3 spec → cfg: ${name}`, M.specToConfig(spec, 'x').thenBy, keys);
    eq(`T3 spec → cfg → spec: ${name}`, resave(spec), spec);
  }
  // Removing every row of a saved strategy drops the key (it must not leak
  // back from the original spec).
  const saved = withSel({ then_by: TWO });
  const cleared = { ...M.specToConfig(saved, 'x'), thenBy: [] };
  const out = M.mergeSpecPreserving(saved, M.cfgToSpec(cleared));
  ok('T3 quitar todas las filas quita la clave', !('then_by' in out.selection));
  eq('T3 quitar todas las filas = spec sin claves', out, BASE_SPEC);
  // Malformed entries of a stored spec are not turned into rows.
  eq(
    'T3 entradas mal formadas se ignoran',
    M.specToConfig(withSel({ then_by: [{ field: 'adx', order: 'asc' }, { order: 'desc' }, 'x', null] }), 'x').thenBy,
    [{ field: 'adx', order: 'asc' }],
  );
});

// ---------------------------------------------------------------------- T4 --

run('T4 opciones', () => {
  const sortKeys = M.SORT_FIELDS.map((f) => f.k);
  ok('T4 sharpe_6m está en SORT_FIELDS', sortKeys.includes('sharpe_6m'));
  eq('T4 etiqueta de sharpe_6m', M.SORT_FIELDS.find((f) => f.k === 'sharpe_6m')?.label, 'Sharpe 6M');
  eq('T4 máximo de claves', X.MAX_THEN_BY, 3);

  const cfg = { ...M.DEFAULT_CONFIG, sortBy: 'rating', thenBy: TWO } as BuilderConfig;
  const opts0 = X.thenByOptions(cfg, 0).map((f: { k: string }) => f.k) as string[];
  ok('T4 fila 0: incluye su propio campo', opts0.includes('sharpe_6m'));
  ok('T4 fila 0: excluye «Rank by»', !opts0.includes('rating'));
  ok('T4 fila 0: excluye el campo de la otra fila', !opts0.includes('market_cap'));
  const optsNew = X.thenByOptions(cfg, cfg.thenBy.length).map((f: { k: string }) => f.k) as string[];
  ok('T4 fila nueva: excluye todo lo usado', !['rating', 'sharpe_6m', 'market_cap'].some((k) => optsNew.includes(k)));
  eq('T4 fila nueva: el resto de SORT_FIELDS', optsNew, sortKeys.filter((k) => !['rating', 'sharpe_6m', 'market_cap'].includes(k)));

  const co = { ...M.DEFAULT_CONFIG, market: 'CO', thenBy: [] } as BuilderConfig;
  const coOpts = X.thenByOptions(co, 0).map((f: { k: string }) => f.k) as string[];
  ok('T4 Colombia: sin news_score ni market_cap', !coOpts.includes('news_score') && !coOpts.includes('market_cap'));
  ok('T4 Colombia: con sharpe_6m', coOpts.includes('sharpe_6m'));
  // A saved key outside the catalog still shows in its own row.
  const odd = { ...M.DEFAULT_CONFIG, thenBy: [{ field: 'weird_field', order: 'desc' }] } as BuilderConfig;
  ok('T4 un campo guardado fuera del catálogo se ofrece en su fila', X.thenByOptions(odd, 0).some((f: { k: string }) => f.k === 'weird_field'));
});

// ---------------------------------------------------------------------- T5 --

run('T5 Rank by y mercado', () => {
  const cfg = { ...M.DEFAULT_CONFIG, sortBy: 'rating', thenBy: TWO } as BuilderConfig;
  const next = X.withSortBy(cfg, 'sharpe_6m') as BuilderConfig;
  eq('T5 Rank by → campo de una fila: sortBy', next.sortBy, 'sharpe_6m');
  eq('T5 Rank by → campo de una fila: la fila se va', next.thenBy, [{ field: 'market_cap', order: 'asc' }]);
  const same = X.withSortBy(cfg, 'adx') as BuilderConfig;
  eq('T5 Rank by → otro campo: las filas quedan', same.thenBy, TWO);

  const conflicts = M.marketConflicts(cfg, 'CO').map((c) => c.label);
  ok('T5 cambio a Colombia: avisa la fila oculta', conflicts.some((l) => l.startsWith('Then by: Market Cap')), conflicts.join(' | '));
  eq('T5 cambio a Colombia: quita la fila oculta', M.applyMarket(cfg, 'CO').thenBy, [{ field: 'sharpe_6m', order: 'desc' }]);
  // «Rank by» reset to Rating must not collide with a «Then by: Rating» row.
  const reset = { ...M.DEFAULT_CONFIG, sortBy: 'market_cap', thenBy: [{ field: 'rating', order: 'desc' }, { field: 'adx', order: 'desc' }] } as BuilderConfig;
  const applied = M.applyMarket(reset, 'CO');
  eq('T5 Rank by reiniciado a Rating', applied.sortBy, 'rating');
  eq('T5 la fila Rating se va con el reinicio', applied.thenBy, [{ field: 'adx', order: 'desc' }]);
  eq('T5 sin filas, los conflictos no cambian', M.marketConflicts(M.DEFAULT_CONFIG, 'CO'), []);
});

// ---------------------------------------------------------------------- T6 --

const LINT_PREFIX = 'internal error: spec is not point-in-time-safe for a backtest:\n';

run('T6 linter', () => {
  const plain = M.marketHistoryErrors(
    `${LINT_PREFIX}  - selection.then_by[1]: 'news_score' (source 'ni') — no se puede usar en un backtest`,
  );
  eq('T6 sin sufijo → fila 1', plain, { 'thenBy.1': 'News score: no se puede usar en un backtest' });
  const news = M.marketHistoryErrors(
    `${LINT_PREFIX}  - selection.then_by[0][news_history]: 'news_score' (source 'ni') — sin historia de noticias`,
  );
  eq('T6 sufijo [news_history] → fila 0', news, { 'thenBy.0': 'News score: sin historia de noticias' });
  const market = M.marketHistoryErrors(
    `${LINT_PREFIX}  - selection.then_by[2][market_history]: 'adx' (source 'ti') — sin historia en el mercado\n` +
      "  - selection.sort_by[market_history]: 'alpha' (source 'sp') — sin historia",
  );
  eq('T6 sufijo [market_history] → fila 2, junto a sort_by', market, {
    'thenBy.2': 'ADX: sin historia en el mercado',
    sortBy: 'Alpha (12M vs S&P): sin historia',
  });
  eq(
    'T6 un error del linter sin then_by ni [market_history] sigue fuera del formulario',
    M.marketHistoryErrors(`${LINT_PREFIX}  - universe.pe_ratio: 'pe_ratio' (source 'f') — not PIT`),
    null,
  );
  eq('T6 sin error', M.marketHistoryErrors(null), null);
});

console.log(fail === 0 ? '\nTODO VERDE' : `\n${fail} FALLO(S)`);
process.exit(fail === 0 ? 0 : 1);
