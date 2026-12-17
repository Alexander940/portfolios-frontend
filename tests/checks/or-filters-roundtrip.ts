/**
 * Verificación ejecutable del round-trip de los grupos OR (#173).
 *
 *     npx vite-node tests/checks/or-filters-roundtrip.ts
 *
 * Existe por la misma razón que `rebalance-rules-roundtrip.ts`: el navegador
 * de Playwright no arranca en este WSL, así que los e2e (`tests/e2e/
 * builder-or-filters.spec.ts`) se escriben pero no se pueden ejecutar aquí.
 * Lo que se protege es el riesgo real y silencioso de esta fase:
 *
 *   - una config SIN grupos no debe ganar la clave `any_of` en ninguno de los
 *     dos screens (universo y selection_filters) — eso cambiaría el
 *     content_hash de las 21 estrategias reales guardadas hoy, TODAS sin
 *     grupos, y rompería el dedupe de backtests;
 *   - un grupo de 2 opciones y otro de 3 deben sobrevivir cfg → spec → cfg →
 *     spec sin perder ni añadir nada — ni una opción, ni un campo, ni la
 *     distinción entre reglas sueltas y agrupadas;
 *   - un grupo de 1 opción (el mínimo del backend es 2) no debe llegar al
 *     spec, y el formulario debe marcarlo como inválido si de algún modo
 *     aparece en una config guardada a mano;
 *   - reglas sueltas + un grupo deben convivir: las sueltas siguen en el
 *     nivel plano del screen, el grupo va a `any_of`, y ninguna de las dos
 *     formas contamina a la otra.
 */
import {
  cfgToSpec,
  DEFAULT_CONFIG,
  findDuplicateRuleKeys,
  formatFilterValue,
  mergeSpecPreserving,
  normalizeCfg,
  ruleListError,
  SCREENER_FILTERS,
  specToConfig,
  unsupportedUniverseFilters,
} from '../../src/features/strategy-builder/mapping';
import type {
  BuilderConfig,
  FilterGroup,
  FundamentalFilter,
  RuleEntry,
  StrategySpec,
  UniverseSpec,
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
const trendStrength = (min: number): FundamentalFilter => ({
  key: 'trend_strength',
  type: 'range',
  min,
  max: '',
});
const smartMomentum = (min: number): FundamentalFilter => ({
  key: 'smart_momentum',
  type: 'range',
  min,
  max: '',
});
const returnYtd = (min: number): FundamentalFilter => ({ key: 'return_ytd', type: 'range', min, max: '' });
const group = (...options: FundamentalFilter[][]): FilterGroup => ({
  id: `g_${Math.random().toString(36).slice(2)}`,
  options,
});

// ---------------------------------------------------------------------------
// (a) Config SIN grupos → `any_of` no aparece en ninguno de los dos screens.
// ---------------------------------------------------------------------------
{
  const cfgNoGroups: BuilderConfig = {
    ...DEFAULT_CONFIG,
    name: 'X',
    additionalRules: [rating(1), peRatio(30)],
    selectionFilters: [returnYtd(0)],
  };
  const spec = cfgToSpec(cfgNoGroups);
  ok('(a) sin grupos → universe sin any_of', !('any_of' in spec.universe), JSON.stringify(spec.universe));
  ok(
    '(a) sin grupos → selection_filters sin any_of',
    !!spec.selection_filters && !('any_of' in spec.selection_filters),
    JSON.stringify(spec.selection_filters),
  );
  // Reglas sueltas normales siguen intactas (no se rompió nada de #98/#154).
  eq('(a) rating plano intacto', spec.universe.rating, { min: 1 });
  eq('(a) pe_ratio plano intacto', spec.universe.pe_ratio, { max: 30 });
}

// ---------------------------------------------------------------------------
// (b) Un grupo de 2 y otro de 3 opciones round-trippean cfg → spec → cfg → spec.
// ---------------------------------------------------------------------------
{
  const groupOf2 = group([trendStrength(2)], [smartMomentum(5)]);
  const groupOf3 = group([returnYtd(0)], [returnYtd(-5)], [returnYtd(10)]);
  const cfgWithGroups: BuilderConfig = {
    ...DEFAULT_CONFIG,
    name: 'X',
    additionalRules: [rating(1), groupOf2],
    selectionFilters: [groupOf3],
  };
  const spec = cfgToSpec(cfgWithGroups);

  ok('(b) universe.any_of presente', Array.isArray(spec.universe.any_of));
  eq('(b) universe.any_of: 1 grupo de 2 opciones', spec.universe.any_of?.length, 1);
  eq(
    '(b) universe.any_of[0].options',
    spec.universe.any_of?.[0].options,
    [{ trend_strength: { min: 2 } }, { smart_momentum: { min: 5 } }],
  );
  eq('(b) rating plano sigue fuera del grupo', spec.universe.rating, { min: 1 });
  ok('(b) universe NO tiene trend_strength/smart_momentum planos', !('trend_strength' in spec.universe) && !('smart_momentum' in spec.universe));

  ok('(b) selection_filters.any_of: 1 grupo de 3 opciones', spec.selection_filters?.any_of?.length === 1);
  eq(
    '(b) selection_filters.any_of[0].options (3)',
    spec.selection_filters?.any_of?.[0].options,
    [{ return_ytd: { min: 0 } }, { return_ytd: { min: -5 } }, { return_ytd: { min: 10 } }],
  );

  // spec → cfg: los grupos vuelven reconstruidos (loose primero, luego grupos).
  const back = specToConfig(spec, 'X');
  const backAdditionalGroups = back.additionalRules.filter(isFilterGroup);
  const backSelectionGroups = back.selectionFilters.filter(isFilterGroup);
  eq('(b) vuelta: 1 grupo en additionalRules', backAdditionalGroups.length, 1);
  eq('(b) vuelta: el grupo tiene 2 opciones', backAdditionalGroups[0]?.options.length, 2);
  eq(
    '(b) vuelta: opciones del grupo (additionalRules)',
    backAdditionalGroups[0]?.options.map((o) => o.map((f) => ({ key: f.key, min: f.min, max: f.max }))),
    [
      [{ key: 'trend_strength', min: 2, max: '' }],
      [{ key: 'smart_momentum', min: 5, max: '' }],
    ],
  );
  eq('(b) vuelta: rating plano sigue suelto', back.additionalRules.some((r) => !isFilterGroup(r) && r.key === 'rating'), true);
  eq('(b) vuelta: 1 grupo en selectionFilters', backSelectionGroups.length, 1);
  eq('(b) vuelta: el grupo tiene 3 opciones', backSelectionGroups[0]?.options.length, 3);

  // cfg → spec de la vuelta: el spec vuelve a ser BYTE-A-BYTE el mismo — el
  // guard real contra que specToConfig/cfgToSpec diverjan silenciosamente.
  const spec2 = cfgToSpec(back);
  eq('(b) round-trip completo: universe idéntico', spec2.universe, spec.universe);
  eq('(b) round-trip completo: selection_filters idéntico', spec2.selection_filters, spec.selection_filters);
}

// ---------------------------------------------------------------------------
// (c) Un grupo de 1 opción no se emite, y la validación del form lo rechaza.
// ---------------------------------------------------------------------------
{
  const badGroup: FilterGroup = { id: 'g_bad', options: [[rating(1)]] };
  const cfgBadGroup: BuilderConfig = {
    ...DEFAULT_CONFIG,
    name: 'X',
    additionalRules: [badGroup],
  };
  const spec = cfgToSpec(cfgBadGroup);
  ok('(c) grupo de 1 opción → any_of NO se emite', !('any_of' in spec.universe), JSON.stringify(spec.universe));
  ok('(c) grupo de 1 opción → universe queda vacío salvo country', Object.keys(spec.universe).sort().join(',') === 'country');

  const err = ruleListError(cfgBadGroup.additionalRules);
  ok('(c) ruleListError rechaza el grupo de 1 opción', !!err && /at least 2/.test(err), err);

  // La UI normal (FundamentalFilterGroup) nunca produce este estado — lo
  // confirma normalizeCfg dejándolo pasar sin reventar (solo el spec lo
  // silencia) y la validación arriba marcándolo, no un crash.
  const normalized = normalizeCfg(cfgBadGroup);
  ok('(c) normalizeCfg no revienta con un grupo inválido', Array.isArray(normalized.additionalRules));
}

// ---------------------------------------------------------------------------
// (d) Reglas sueltas + un grupo conviven sin pisarse.
// ---------------------------------------------------------------------------
{
  const g = group([peRatio(15)], [peRatio(50)]); // barbell: PE<15 OR PE>50 (mismo campo, dos alternativas)
  const cfgMixed: BuilderConfig = {
    ...DEFAULT_CONFIG,
    name: 'X',
    additionalRules: [rating(1), trendStrength(0), g],
  };
  const spec = cfgToSpec(cfgMixed);
  eq('(d) reglas sueltas siguen en el nivel plano', {
    rating: spec.universe.rating,
    trend_strength: spec.universe.trend_strength,
  }, { rating: { min: 1 }, trend_strength: { min: 0 } });
  ok('(d) el grupo va a any_of, no al nivel plano', Array.isArray(spec.universe.any_of) && spec.universe.any_of.length === 1);
  eq(
    '(d) el grupo reutiliza el mismo campo en 2 alternativas (barbell)',
    spec.universe.any_of?.[0].options,
    [{ pe_ratio: { max: 15 } }, { pe_ratio: { max: 50 } }],
  );

  const back = specToConfig(spec, 'X');
  const looseKeys = back.additionalRules.filter((r) => !isFilterGroup(r)).map((r) => (r as FundamentalFilter).key).sort();
  eq('(d) vuelta: reglas sueltas reconstruidas', looseKeys, ['rating', 'trend_strength']);
  eq('(d) vuelta: 1 grupo reconstruido', back.additionalRules.filter(isFilterGroup).length, 1);
  eq('(d) round-trip cfg→spec→cfg→spec idéntico', cfgToSpec(back).universe, spec.universe);
}

// ---------------------------------------------------------------------------
// Bonus — el defecto de claves duplicadas (#173 item 4) ahora es detectable,
// y ya NO se pisa en silencio: la primera regla gana, determinística.
// ---------------------------------------------------------------------------
{
  const dupRules: RuleEntry[] = [peRatio(10), peRatio(50)]; // dos reglas SUELTAS, mismo campo
  eq('(bonus) findDuplicateRuleKeys detecta el choque', findDuplicateRuleKeys(dupRules), ['pe_ratio']);
  const err = ruleListError(dupRules);
  ok('(bonus) ruleListError lo reporta', !!err && /Duplicate/.test(err), err);

  const cfgDup: BuilderConfig = { ...DEFAULT_CONFIG, name: 'X', additionalRules: dupRules };
  const universe: UniverseSpec = cfgToSpec(cfgDup).universe;
  eq('(bonus) addFilters no pisa en silencio: gana la PRIMERA regla', universe.pe_ratio, { max: 10 });

  // Claves repetidas ENTRE alternativas del MISMO grupo (barbell) no cuentan
  // como el defecto — son mini-screens independientes, no una colisión.
  const legitBarbell: RuleEntry[] = [group([peRatio(10)], [peRatio(50)])];
  eq('(bonus) el barbell dentro de un grupo NO se marca como duplicado', findDuplicateRuleKeys(legitBarbell), []);
}

// ---------------------------------------------------------------------------
// Bonus — mergeSpecPreserving (the real edit-and-resave path a server-
// persisted strategy goes through) treats `any_of` like `layered`: the form
// owns it end-to-end, so an unrelated edit keeps it, ungrouping in the form
// drops it, and a field the form can't express at all (live-only) survives
// either way.
// ---------------------------------------------------------------------------
{
  const original: StrategySpec = {
    general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
    universe: {
      country: ['US'],
      rating: { min: 1 },
      any_of: [{ options: [{ trend_strength: { min: 2 } }, { smart_momentum: { min: 5 } }] }],
    },
    entry_exit: {
      mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
      trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
      use_trail_stop: false,
    },
    selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
    weighting: { method: 'equal' },
    costs: { commission_bps: 5, slippage_bps: 8 },
    validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
  };

  const cfg = specToConfig(original, 'X');
  const unchanged = mergeSpecPreserving(original, cfgToSpec(cfg));
  eq('(merge) resave sin tocar nada conserva any_of', unchanged.universe.any_of, original.universe.any_of);

  const ungroupedCfg: BuilderConfig = {
    ...cfg,
    additionalRules: cfg.additionalRules.flatMap((r) => (isFilterGroup(r) ? r.options.flat() : [r])),
  };
  const afterUngroup = mergeSpecPreserving(original, cfgToSpec(ungroupedCfg));
  ok('(merge) ungroup en el form borra any_of del spec guardado', !('any_of' in afterUngroup.universe));
  eq('(merge) ungroup conserva los campos sueltos', {
    trend_strength: afterUngroup.universe.trend_strength,
    smart_momentum: afterUngroup.universe.smart_momentum,
  }, { trend_strength: { min: 2 }, smart_momentum: { min: 5 } });
}

// ---------------------------------------------------------------------------
// (e)–(i) #386 — las alternativas OR vuelven COMPLETAS. Abrir y guardar una
// estrategia con grupos OR devuelve el mismo `any_of` en los tres screens,
// aunque una alternativa tenga varios campos o campos que el formulario no
// ofrece (tamaño de empresa en el universo, `market_cap`, `volatility_252d`,
// cualquiera futuro). Esos van como entradas opacas de solo lectura.
// ---------------------------------------------------------------------------
{
  const baseSpec = (screens: Partial<StrategySpec>): StrategySpec =>
    ({
      general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
      universe: { country: ['US'] },
      entry_exit: {
        mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
        trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
        use_trail_stop: false,
      },
      selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
      weighting: { method: 'equal' },
      costs: { commission_bps: 5, slippage_bps: 8 },
      validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
      ...screens,
    }) as StrategySpec;
  type Screen = 'universe' | 'selection_filters' | 'hold_filters';
  const SCREENS: Screen[] = ['universe', 'selection_filters', 'hold_filters'];
  const anyOf = (spec: StrategySpec, screen: Screen) =>
    (spec[screen] as Record<string, unknown> | undefined)?.any_of;
  /** Abrir (specToConfig) y guardar (cfgToSpec + mergeSpecPreserving, el
   *  camino real de una estrategia del servidor) sin tocar nada. Pasa además
   *  por JSON + normalizeCfg: así viaja un borrador local del navegador. */
  const reopenAndSave = (spec: StrategySpec) => {
    const cfg = normalizeCfg(JSON.parse(JSON.stringify(specToConfig(spec, 'X'))) as BuilderConfig);
    const form = cfgToSpec(cfg);
    return { form, merged: mergeSpecPreserving(spec, form) };
  };

  const cases: [string, Record<string, unknown>[][]][] = [
    ['varios campos en una alternativa', [[{ pe_ratio: { max: 10 }, rating: { min: 2 } }, { sector: ['Technology'] }]]],
    ['market_cap_category acompañado', [[{ market_cap_category: ['mega'], pe_ratio: { max: 10 } }, { rating: { min: 2 } }]]],
    ['market_cap_category solo', [[{ market_cap_category: ['mega'] }, { rating: { min: 2 } }]]],
    ['volatility_252d', [[{ volatility_252d: { max: 0.3 } }, { rating: { min: 1 } }]]],
    ['market_cap', [[{ market_cap: { min: 10000000000 } }, { sector: ['Energy'] }]]],
    ['campo inventado', [[{ campo_del_futuro_xyz: { min: 1, max: 9 }, rating: { min: 1 } }, { pe_ratio: { max: 8 } }]]],
    [
      'dos grupos mezclados',
      [
        [{ market_cap: { min: 1e9 }, volatility_252d: { max: 0.4 } }, { market_cap_category: ['large', 'mega'] }],
        [{ rating: { min: 2 }, pe_ratio: { max: 15 } }, { gross_margin: { min: 0.4 } }, { sector: ['Utilities'] }],
      ],
    ],
  ];
  for (const [label, groups] of cases) {
    const any_of = groups.map((options) => ({ options }));
    for (const screen of SCREENS) {
      const spec = baseSpec(
        screen === 'universe'
          ? { universe: { country: ['US'], rating: { min: 0 }, any_of } as UniverseSpec }
          : { [screen]: { any_of } as UniverseSpec },
      );
      const { form, merged } = reopenAndSave(spec);
      eq(`(e) ${label} · ${screen}: cfgToSpec devuelve el mismo any_of`, anyOf(form, screen), any_of);
      eq(`(e) ${label} · ${screen}: el guardado (merge) devuelve el mismo any_of`, anyOf(merged, screen), any_of);
    }
  }

  // (f) La entrada opaca existe solo DENTRO de las alternativas; en el primer
  // nivel sigue valiendo el aviso de filtros que el formulario no muestra.
  {
    const spec = baseSpec({
      universe: {
        country: ['US'],
        volatility_252d: { max: 0.5 },
        any_of: [{ options: [{ volatility_252d: { max: 0.3 } }, { rating: { min: 1 } }] }],
      } as UniverseSpec,
    });
    const cfg = specToConfig(spec, 'X');
    const loose = cfg.additionalRules.filter((r) => !isFilterGroup(r));
    eq('(f) primer nivel: volatility_252d no entra como regla', loose.length, 0);
    const g = cfg.additionalRules.find(isFilterGroup);
    const opaque = g?.options[0]?.[0] as unknown as { opaque?: boolean; key?: string; raw?: unknown } | undefined;
    eq('(f) alternativa: volatility_252d como entrada opaca', opaque && { opaque: opaque.opaque, key: opaque.key, raw: opaque.raw }, {
      opaque: true,
      key: 'volatility_252d',
      raw: { max: 0.3 },
    });
    eq('(f) el aviso de primer nivel no cambia', unsupportedUniverseFilters(spec), ['volatility_252d']);
  }

  // (g) Lo que manda el backend dentro de una opción y NO es una condición —
  // claves a null y los defaults de paginación del screener — ni se muestra
  // como entrada opaca ni cambia el spec que hoy se emite.
  {
    const noise = { limit: 50, offset: 0, sort_by: 'ticker', sort_order: 'asc', rating: null, pe_ratio: null, sector: null, exclude: null, any_of: null, market_cap_category: null, volatility_252d: null };
    const spec = baseSpec({
      universe: {
        country: ['US'], rating: { min: 1 }, limit: 50, offset: 0, sort_by: 'ticker', sort_order: 'asc', pe_ratio: null,
        any_of: [{ options: [{ ...noise, pe_ratio: { max: 10 } }, { ...noise, sector: ['Technology'] }] }],
      } as unknown as UniverseSpec,
      selection_filters: { any_of: [{ options: [{ ...noise, return_ytd: { min: 0 } }, { ...noise, gross_margin: { min: 0.4 } }] }] } as unknown as UniverseSpec,
      hold_filters: { any_of: [{ options: [{ ...noise, market_cap_category: ['mega'] }, { ...noise, rating: { min: 2 } }] }] } as unknown as UniverseSpec,
    });
    const cfg = specToConfig(spec, 'X');
    const allOptions = [...cfg.additionalRules, ...cfg.selectionFilters, ...cfg.holdFilters]
      .filter(isFilterGroup)
      .flatMap((g) => g.options);
    eq('(g) ruido del backend: cada alternativa tiene una sola entrada', allOptions.map((o) => o.length), [1, 1, 1, 1, 1, 1]);
    ok('(g) ruido del backend: ninguna entrada opaca', allOptions.flat().every((e) => !('opaque' in e)));
    const { form, merged } = reopenAndSave(spec);
    // Snapshot medido en 1a964e5 (cfgToSpec y mergeSpecPreserving sobre este mismo spec).
    eq('(g) snapshot 1a964e5: cfgToSpec', JSON.stringify(form),
      '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"],"rating":{"min":1},"any_of":[{"options":[{"pe_ratio":{"max":10}},{"sector":["Technology"]}]}]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":false},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"selection_filters":{"any_of":[{"options":[{"return_ytd":{"min":0}},{"gross_margin":{"min":0.4}}]}]},"hold_filters":{"any_of":[{"options":[{"market_cap_category":["mega"]},{"rating":{"min":2}}]}]},"rebalance":{"cadence":"monthly"},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2024-01-02","end":"2024-06-28","oos_split":0.2,"min_n_trades":30}}');
    eq('(g) snapshot 1a964e5: mergeSpecPreserving', JSON.stringify(merged),
      '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"limit":50,"offset":0,"sort_by":"ticker","sort_order":"asc","country":["US"],"rating":{"min":1},"any_of":[{"options":[{"pe_ratio":{"max":10}},{"sector":["Technology"]}]}]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":false},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2024-01-02","end":"2024-06-28","oos_split":0.2,"min_n_trades":30},"selection_filters":{"any_of":[{"options":[{"return_ytd":{"min":0}},{"gross_margin":{"min":0.4}}]}]},"hold_filters":{"any_of":[{"options":[{"market_cap_category":["mega"]},{"rating":{"min":2}}]}]},"rebalance":{"cadence":"monthly"}}');
  }

  // (h) Snapshot byte-idéntico a 1a964e5: una config sin OR y otra con
  // alternativas de un solo campo (valores medidos con cfgToSpec en 1a964e5).
  {
    const noOr: BuilderConfig = {
      ...DEFAULT_CONFIG,
      name: 'Snap',
      additionalRules: [rating(1), peRatio(30), { key: 'sector', type: 'multiselect', values: ['Technology', 'Energy'] }],
      selectionFilters: [returnYtd(0)],
      holdFilters: [{ key: 'market_cap_category', type: 'multiselect', values: ['mega', 'large'] }],
    };
    const singleOr: BuilderConfig = {
      ...noOr,
      name: 'Snap OR',
      additionalRules: [rating(1), group([peRatio(10)], [{ key: 'sector', type: 'multiselect', values: ['Technology'] }])],
      selectionFilters: [
        group([returnYtd(0)], [{ key: 'return_ytd', type: 'range', min: '', max: -5 }], [{ key: 'gross_margin', type: 'range', min: 40, max: '' }]),
      ],
      holdFilters: [group([{ key: 'market_cap_category', type: 'multiselect', values: ['mega'] }], [rating(2)])],
    };
    eq('(h) snapshot 1a964e5: config sin OR', JSON.stringify(cfgToSpec(noOr)),
      '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"],"rating":{"min":1},"pe_ratio":{"max":30},"sector":["Technology","Energy"]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"selection_filters":{"return_ytd":{"min":0}},"hold_filters":{"market_cap_category":["mega","large"]},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}');
    eq('(h) snapshot 1a964e5: alternativas de un campo', JSON.stringify(cfgToSpec(singleOr)),
      '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"],"rating":{"min":1},"any_of":[{"options":[{"pe_ratio":{"max":10}},{"sector":["Technology"]}]}]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"selection_filters":{"any_of":[{"options":[{"return_ytd":{"min":0}},{"return_ytd":{"max":-5}},{"gross_margin":{"min":0.4}}]}]},"hold_filters":{"any_of":[{"options":[{"market_cap_category":["mega"]},{"rating":{"min":2}}]}]},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}');
  }

  // (i) La reconstrucción mantiene el orden de campos de la alternativa y la
  // distinción editable / opaca (lo que el formulario pinta).
  {
    const spec = baseSpec({
      universe: {
        country: ['US'],
        any_of: [{ options: [{ market_cap_category: ['mega'], pe_ratio: { max: 10 } }, { rating: { min: 2 } }] }],
      } as UniverseSpec,
    });
    const g = specToConfig(spec, 'X').additionalRules.find(isFilterGroup);
    eq(
      '(i) universo: tamaño opaco + P/E editable, en su orden',
      g?.options[0]?.map((e) => ('opaque' in e ? `opaque:${e.key}` : `filter:${e.key}`)),
      ['opaque:market_cap_category', 'filter:pe_ratio'],
    );
    const hold = specToConfig(baseSpec({ hold_filters: spec.universe }), 'X').holdFilters.find(isFilterGroup);
    eq(
      '(i) hold: el tamaño SÍ es editable allí',
      hold?.options[0]?.map((e) => ('opaque' in e ? `opaque:${e.key}` : `filter:${e.key}`)),
      ['filter:market_cap_category', 'filter:pe_ratio'],
    );
  }
}

// ---------------------------------------------------------------------------
// (j) #386 revisión — el backend serializa los Decimal como TEXTO ("15",
// "0.02"). Una condición EDITABLE con valor en texto dentro de una alternativa
// de varios campos se muestra con su número y se guarda con el mismo valor
// (como número: la misma conversión que ya hacen las reglas sueltas).
// ---------------------------------------------------------------------------
{
  const spec = {
    general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
    universe: {
      country: ['US'],
      any_of: [
        {
          options: [
            { pe_ratio: { min: null, max: '15' }, gross_margin: { min: '0.02', max: null }, market_cap: { min: '1000000000', max: null } },
            { rating: { min: '2', max: null }, gross_margin: { min: '0.07', max: '0.55' } },
          ],
        },
      ],
    },
    entry_exit: {
      mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
      trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
      use_trail_stop: false,
    },
    selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
    weighting: { method: 'equal' },
    costs: { commission_bps: 5, slippage_bps: 8 },
    validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
  } as unknown as StrategySpec;
  const g = specToConfig(spec, 'X').additionalRules.find(isFilterGroup);
  const shown = g?.options.map((o) =>
    o.map((e) => {
      if ('opaque' in e) return `${e.key}=opaque`;
      const def = SCREENER_FILTERS.find((d) => d.key === e.key);
      return `${e.key}=${def ? formatFilterValue(e, def) : '?'}`;
    }),
  );
  eq('(j) valores en texto: se muestran con su número', shown, [
    ['pe_ratio=≤ 15', 'gross_margin=≥ 2 %', 'market_cap=opaque'],
    ['rating=≥ 2', 'gross_margin=7 % – 55 %'],
  ]);
  const saved = mergeSpecPreserving(spec, cfgToSpec(specToConfig(spec, 'X'))).universe.any_of;
  eq('(j) valores en texto: se guardan con el mismo valor (número) y el opaco idéntico', saved, [
    {
      options: [
        { pe_ratio: { max: 15 }, gross_margin: { min: 0.02 }, market_cap: { min: '1000000000', max: null } },
        { rating: { min: 2 }, gross_margin: { min: 0.07, max: 0.55 } },
      ],
    },
  ]);
}

console.log(fail === 0 ? '\nTODO VERDE' : `\n${fail} FALLOS`);
process.exit(fail === 0 ? 0 : 1);
