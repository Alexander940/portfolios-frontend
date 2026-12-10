/**
 * Verificación ejecutable del sector como regla del universo (portfolios-backend#375).
 *
 *     npx vite-node tests/checks/universe-sector-roundtrip.ts
 *
 * Mismo estilo que `or-filters-roundtrip.ts`. Lo que protege:
 *
 *   - S1–S3: una config que NO usa sector serializa a un spec byte-idéntico al
 *     de antes del cambio (strings grabados contra el front `b4196b6`) — el
 *     content_hash de las estrategias guardadas no se mueve;
 *   - R1–R4: el sector del universo viaja como fila de regla (lista completa,
 *     en orden; también dentro de un grupo OR y con universo «Basket»);
 *   - N1–N2: un borrador viejo con `sector` string se migra UNA vez a una fila;
 *   - M1, H1, D1: re-guardado, «Copy from universe» y duplicados.
 *
 * Los casts `as unknown as BuilderConfig` existen para que el MISMO archivo
 * corra contra el código anterior (red-first), donde `BuilderConfig.sector`
 * todavía existía.
 */
import {
  cfgToSpec,
  DEFAULT_CONFIG,
  findDuplicateRuleKeys,
  holdRulesFromUniverse,
  mergeSpecPreserving,
  normalizeCfg,
  specToConfig,
} from '../../src/features/strategy-builder/mapping';
import type {
  BuilderConfig,
  FilterGroup,
  FundamentalFilter,
  RuleEntry,
  StrategySpec,
} from '../../src/features/strategy-builder/types';
import { isFilterGroup } from '../../src/features/strategy-builder/types';

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
    fail++;
  } else {
    console.log(`ok   ${name}`);
  }
};
const ok = (name: string, cond: boolean, detail?: string) => {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    console.log(`FAIL ${name}${detail ? `\n  ${detail}` : ''}`);
    fail++;
  }
};

const rating = (min: number): FundamentalFilter => ({ key: 'rating', type: 'range', min, max: '' });
const peRatio = (max: number): FundamentalFilter => ({ key: 'pe_ratio', type: 'range', min: '', max });
const trendStrength = (min: number): FundamentalFilter => ({ key: 'trend_strength', type: 'range', min, max: '' });
const smartMomentum = (min: number): FundamentalFilter => ({ key: 'smart_momentum', type: 'range', min, max: '' });
const sectorRow = (...values: string[]): FundamentalFilter => ({ key: 'sector', type: 'multiselect', values });
const group = (...options: FundamentalFilter[][]): FilterGroup => ({ id: 'g_fixed', options });
const sectorRows = (rules: RuleEntry[]) =>
  rules.filter((r): r is FundamentalFilter => !isFilterGroup(r) && r.key === 'sector');

const BASKET_ID = '11111111-2222-3333-4444-555555555555';

// ---------------------------------------------------------------------------
// S1–S3 — snapshots grabados contra b4196b6 (antes del cambio). No regenerar.
// ---------------------------------------------------------------------------
const SNAP_S1 = 
  '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}';
const SNAP_S2 = 
  '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"basket_id":"11111111-2222-3333-4444-555555555555"},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}';
const SNAP_S3 = 
  '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"],"rating":{"min":1},"pe_ratio":{"max":30},"any_of":[{"options":[{"trend_strength":{"min":2}},{"smart_momentum":{"min":5}}]}]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}';

const cfgS2: BuilderConfig = { ...DEFAULT_CONFIG, universeSource: 'basket', basketId: BASKET_ID };
const cfgS3: BuilderConfig = {
  ...DEFAULT_CONFIG,
  name: 'X',
  additionalRules: [rating(1), peRatio(30), group([trendStrength(2)], [smartMomentum(5)])],
};
eq('S1 snapshot «Filters» (DEFAULT_CONFIG) byte-idéntico', JSON.stringify(cfgToSpec(DEFAULT_CONFIG)), SNAP_S1);
eq('S2 snapshot «Basket» byte-idéntico', JSON.stringify(cfgToSpec(cfgS2)), SNAP_S2);
eq('S3 snapshot con reglas + grupo OR byte-idéntico', JSON.stringify(cfgToSpec(cfgS3)), SNAP_S3);

// ---------------------------------------------------------------------------
// R1 — fila sector = [Technology, Energy] → universe.sector completo y estable.
// ---------------------------------------------------------------------------
{
  const cfg: BuilderConfig = { ...DEFAULT_CONFIG, name: 'X', additionalRules: [sectorRow('Technology', 'Energy')] };
  const spec = cfgToSpec(cfg);
  eq('R1 universe.sector con los dos valores, en orden', spec.universe.sector, ['Technology', 'Energy']);
  const spec2 = cfgToSpec(specToConfig(spec, 'X'));
  eq('R1 cfg → spec → cfg → spec estable', spec2.universe, spec.universe);
}

// ---------------------------------------------------------------------------
// R2 — spec con universe.sector de 2 valores → una fila con los dos.
// ---------------------------------------------------------------------------
const baseSpec = (universe: StrategySpec['universe']): StrategySpec => ({
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe,
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
  weighting: { method: 'equal' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
});
{
  const spec = baseSpec({ country: ['US'], sector: ['Technology', 'Energy'] });
  const cfg = specToConfig(spec, 'X');
  const rows = sectorRows(cfg.additionalRules);
  eq('R2 una fila de sector', rows.length, 1);
  eq('R2 la fila trae los dos valores', rows[0]?.values, ['Technology', 'Energy']);
  eq('R2 re-serializa sin truncar', cfgToSpec(cfg).universe.sector, ['Technology', 'Energy']);
}

// ---------------------------------------------------------------------------
// R3 — grupo OR del universo con una opción de sector sobrevive el round-trip.
// ---------------------------------------------------------------------------
{
  const cfg: BuilderConfig = {
    ...DEFAULT_CONFIG,
    name: 'X',
    additionalRules: [group([sectorRow('Technology')], [peRatio(10)])],
  };
  const spec = cfgToSpec(cfg);
  eq('R3 any_of con las dos opciones', spec.universe.any_of, [
    { options: [{ sector: ['Technology'] }, { pe_ratio: { max: 10 } }] },
  ]);
  const back = specToConfig(spec, 'X');
  eq('R3 vuelta: 1 grupo de 2 opciones', back.additionalRules.filter(isFilterGroup).map((g) => g.options.length), [2]);
  eq('R3 cfg → spec → cfg → spec estable', cfgToSpec(back).universe, spec.universe);
}

// ---------------------------------------------------------------------------
// R4 — «Basket» + fila de sector → { basket_id, sector } sin country.
// ---------------------------------------------------------------------------
{
  const cfg: BuilderConfig = { ...cfgS2, additionalRules: [sectorRow('Technology', 'Energy')] };
  eq('R4 universe basket + sector', cfgToSpec(cfg).universe, { basket_id: BASKET_ID, sector: ['Technology', 'Energy'] });
}

// ---------------------------------------------------------------------------
// N1 — borrador viejo con `sector` string → una fila, una sola vez.
// ---------------------------------------------------------------------------
{
  const draft = { ...DEFAULT_CONFIG, sector: 'Technology' } as unknown as BuilderConfig;
  const n = normalizeCfg(draft);
  const rows = sectorRows(n.additionalRules);
  eq('N1 una fila de sector', rows.map((r) => r.values), [['Technology']]);
  ok('N1 sin propiedad sector', !('sector' in n), JSON.stringify((n as unknown as Record<string, unknown>).sector));
  eq('N1 normalizeCfg idempotente', normalizeCfg(n), n);
  const removed = normalizeCfg({ ...n, additionalRules: n.additionalRules.filter((r) => isFilterGroup(r) || r.key !== 'sector') });
  eq('N1 quitar la fila y re-normalizar no la resucita', sectorRows(removed.additionalRules).length, 0);
}

// ---------------------------------------------------------------------------
// N2 — borrador con sector string Y ya una fila → queda solo la existente.
// ---------------------------------------------------------------------------
{
  const draft = { ...DEFAULT_CONFIG, sector: 'Energy', additionalRules: [sectorRow('Technology')] } as unknown as BuilderConfig;
  const n = normalizeCfg(draft);
  eq('N2 solo la fila existente', sectorRows(n.additionalRules).map((r) => r.values), [['Technology']]);
  ok('N2 sin propiedad sector', !('sector' in n));
}

// ---------------------------------------------------------------------------
// M1 — re-guardar sin fila de sector borra universe.sector del original.
// ---------------------------------------------------------------------------
{
  const original = baseSpec({ country: ['US'], sector: ['Technology'], rating: { min: 1 } });
  const form: BuilderConfig = { ...DEFAULT_CONFIG, name: 'X', additionalRules: [rating(1)] };
  const merged = mergeSpecPreserving(original, cfgToSpec(form));
  ok('M1 universo sin sector', !('sector' in merged.universe), JSON.stringify(merged.universe));
}

// ---------------------------------------------------------------------------
// H1 — «Copy from universe» trae exactamente una entrada de sector.
// ---------------------------------------------------------------------------
{
  const cfg: BuilderConfig = { ...DEFAULT_CONFIG, name: 'X', additionalRules: [sectorRow('Technology', 'Energy')] };
  const hold = holdRulesFromUniverse(cfg);
  eq('H1 una entrada sector', sectorRows(hold).map((r) => r.values), [['Technology', 'Energy']]);
}

// ---------------------------------------------------------------------------
// D1 — dos filas sueltas de sector en el universo se marcan como duplicado.
// ---------------------------------------------------------------------------
eq('D1 findDuplicateRuleKeys marca sector', findDuplicateRuleKeys([sectorRow('Technology'), sectorRow('Energy')]), ['sector']);

console.log(fail === 0 ? '\nTODO VERDE' : `\n${fail} FALLOS`);
process.exit(fail === 0 ? 0 : 1);
