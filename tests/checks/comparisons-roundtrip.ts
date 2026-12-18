/**
 * Verificación ejecutable de la capa de datos de las comparaciones
 * (portfolios-backend#387, HU5 de la épica #382).
 *
 *     npx vite-node tests/checks/comparisons-roundtrip.ts
 *     COMPARISONS_CONTRACT_DIR=/tmp/x npx vite-node tests/checks/comparisons-roundtrip.ts
 *
 * Con `COMPARISONS_CONTRACT_DIR`, escribe en `<dir>/specs.json` todos los
 * specs que genera, para validarlos con `StrategySpec` del backend (oráculo 2
 * del design: contrato cruzado).
 *
 * Lo que se protege:
 *   - C1: los 4 operadores × número / campo × regla suelta / dentro de una
 *     alternativa OR × los 3 screens vuelven idénticos (abrir → guardar);
 *   - C2: la escala — `pct` ÷100 al guardar y ×100 al cargar sin ruido
 *     (15 ↔ 0.15, 7 ↔ 0.07, 29 ↔ 0.29); los demás tal cual (return_3m 15 ↔ 15);
 *   - C3: una config SIN comparaciones da un spec byte-idéntico a 1a964e5;
 *   - C4: borrar la regla la quita también en `mergeSpecPreserving`;
 *   - C5: «Copy from universe» las trae y la marca de diferencias funciona;
 *   - C6: un borrador anterior sin el campo, y normalizar dos veces;
 *   - C7: una comparación con un campo que el catálogo local no conoce se
 *     conserva intacta, en su sitio y en su orden;
 *   - F: `ruleListError` (incompletas, repetidas, el mismo campo izquierdo dos
 *     veces es legal) y el cargador con caché del catálogo.
 *
 * El módulo se importa entero (`import * as`) para que, sin implementación,
 * cada caso falle con su nombre en vez de abortar el script (red-first).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import * as M from '../../src/features/strategy-builder/mapping';
import * as T from '../../src/features/strategy-builder/types';
import type {
  BuilderConfig,
  ComparisonRule,
  FilterGroup,
  FundamentalFilter,
  RuleEntry,
  StrategySpec,
} from '../../src/features/strategy-builder/types';

// Import dinámico: sin implementación el módulo no existe y los casos H
// fallan con su nombre en vez de abortar el script.
type HookModule = typeof import('../../src/features/strategy-builder/hooks/useComparisonFields');
const H = (await import('../../src/features/strategy-builder/hooks/useComparisonFields').catch(
  () => ({}),
)) as HookModule;

let fail = 0;
let pass = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
    fail++;
  } else {
    pass++;
  }
};
const ok = (name: string, cond: boolean, detail?: string) => {
  if (cond) pass++;
  else {
    console.log(`FAIL ${name}${detail ? `\n  ${detail}` : ''}`);
    fail++;
  }
};
const run = (name: string, fn: () => void) => {
  try {
    fn();
  } catch (e) {
    console.log(`FAIL ${name} (excepción)\n  ${(e as Error)?.message ?? String(e)}`);
    fail++;
  }
};

// Specs generados, para el contrato cruzado con el backend.
const generated: { name: string; spec: StrategySpec }[] = [];
const keep = (name: string, spec: StrategySpec) => {
  generated.push({ name, spec });
  return spec;
};

type Screen = 'universe' | 'selection' | 'hold';
const SCREENS: Screen[] = ['universe', 'selection', 'hold'];
const CFG_KEY: Record<Screen, 'additionalRules' | 'selectionFilters' | 'holdFilters'> = {
  universe: 'additionalRules',
  selection: 'selectionFilters',
  hold: 'holdFilters',
};
const specScreen = (spec: StrategySpec, s: Screen): Record<string, unknown> =>
  ((s === 'universe' ? spec.universe : s === 'selection' ? spec.selection_filters : spec.hold_filters) ??
    {}) as Record<string, unknown>;

let seq = 0;
const cmp = (
  left: string,
  op: T.ComparisonOp,
  right: { field: string } | { value: number | '' },
): ComparisonRule => ({ kind: 'comparison', id: `t${++seq}`, left, op, right });
const rng = (key: string, min: number | '', max: number | ''): FundamentalFilter =>
  ({ key, type: 'range', min, max }) as FundamentalFilter;
const group = (...options: T.FilterOption[]): FilterGroup => ({ id: `g${++seq}`, options });

const cfgWith = (over: Partial<BuilderConfig>): BuilderConfig =>
  M.normalizeCfg({ ...M.DEFAULT_CONFIG, ...over });
const withScreen = (s: Screen, rules: RuleEntry[]): BuilderConfig =>
  cfgWith({ [CFG_KEY[s]]: rules } as Partial<BuilderConfig>);

/** abrir → guardar: spec → config → spec. */
const reopen = (spec: StrategySpec): StrategySpec => M.cfgToSpec(M.specToConfig(spec, 'x'));

/** El backend devuelve los Decimal como texto: `right_value` 0.15 → "0.15". */
const asBackendText = (spec: StrategySpec): StrategySpec =>
  JSON.parse(
    JSON.stringify(spec, (k, v) => (k === 'right_value' && typeof v === 'number' ? String(v) : v)),
  ) as StrategySpec;

const sortKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]))
      : v;

const OPS: T.ComparisonOp[] = ['gt', 'gte', 'lt', 'lte'];

// ---------------------------------------------------------------------------
// C1 — 4 operadores × número / campo × suelta / en OR × 3 screens.
// ---------------------------------------------------------------------------
for (const s of SCREENS) {
  for (const op of OPS) {
    const cases: { right: 'number' | 'field'; rule: () => ComparisonRule; wire: Record<string, unknown> }[] = [
      {
        right: 'number',
        rule: () => cmp('revenue_growth_3m', op, { value: 15 }),
        wire: { left: 'revenue_growth_3m', op, right_value: 0.15 },
      },
      {
        right: 'field',
        rule: () => cmp('return_3m', op, { field: 'return_6m' }),
        wire: { left: 'return_3m', op, right_field: 'return_6m' },
      },
    ];
    for (const c of cases) {
      const base = `C1 ${s} ${op} ${c.right}`;
      run(`${base} suelta`, () => {
        const cfg = withScreen(s, [rng('rating', 1, ''), c.rule()]);
        const spec = keep(`${base} suelta`, M.cfgToSpec(cfg));
        eq(`${base} suelta: comparisons en el spec`, specScreen(spec, s).comparisons, [c.wire]);
        eq(`${base} suelta: abrir → guardar idéntico`, reopen(spec), spec);
        eq(`${base} suelta: con right_value en texto (backend)`, reopen(asBackendText(spec)), spec);
        const back = M.specToConfig(spec, 'x')[CFG_KEY[s]];
        ok(
          `${base} suelta: vuelve como ComparisonRule editable`,
          back.some((r) => T.isComparisonRule(r) && !r.readOnly && r.left === c.wire.left),
        );
      });
      run(`${base} en OR`, () => {
        // Alternativa 1: solo la comparación; alternativa 2: un filtro + la
        // comparación (mezcla dentro de la misma alternativa).
        const cfg = withScreen(s, [
          group([c.rule()], [rng('pe_ratio', '', 20), c.rule()]),
        ]);
        const spec = keep(`${base} en OR`, M.cfgToSpec(cfg));
        eq(`${base} en OR: any_of en el spec`, specScreen(spec, s).any_of, [
          { options: [{ comparisons: [c.wire] }, { pe_ratio: { max: 20 }, comparisons: [c.wire] }] },
        ]);
        ok(`${base} en OR: sin comparisons en el primer nivel`, !('comparisons' in specScreen(spec, s)));
        eq(`${base} en OR: abrir → guardar idéntico`, reopen(spec), spec);
        eq(`${base} en OR: con right_value en texto (backend)`, reopen(asBackendText(spec)), spec);
        const g = M.specToConfig(spec, 'x')[CFG_KEY[s]].find(T.isFilterGroup);
        ok(
          `${base} en OR: la alternativa trae ComparisonRule, no una entrada opaca`,
          !!g && g.options.every((o) => o.some((e) => T.isComparisonRule(e) && !e.readOnly)) &&
            g.options.flat().every((e) => !T.isOpaqueEntry(e)),
        );
      });
    }
  }
}

// Dos comparaciones sobre el mismo campo izquierdo y un rango + comparación
// sobre el mismo campo son legales: se emiten las dos y en su orden.
run('C1 mismo campo izquierdo dos veces + rango del mismo campo', () => {
  for (const s of SCREENS) {
    const cfg = withScreen(s, [
      rng('return_3m', 5, ''),
      cmp('return_3m', 'gt', { field: 'return_6m' }),
      cmp('return_3m', 'lt', { value: 40 }),
    ]);
    const spec = keep(`C1 mismo campo ${s}`, M.cfgToSpec(cfg));
    const sc = specScreen(spec, s);
    eq(`C1 mismo campo (${s}): rango`, sc.return_3m, { min: 5 });
    eq(`C1 mismo campo (${s}): dos comparaciones en orden`, sc.comparisons, [
      { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
      { left: 'return_3m', op: 'lt', right_value: 40 },
    ]);
    eq(`C1 mismo campo (${s}): ruleListError`, M.ruleListError(cfg[CFG_KEY[s]]), undefined);
    eq(`C1 mismo campo (${s}): abrir → guardar`, reopen(spec), spec);
  }
});

// ---------------------------------------------------------------------------
// C2 — escala.
// ---------------------------------------------------------------------------
const wireOf = (rule: ComparisonRule) =>
  specScreen(M.cfgToSpec(withScreen('universe', [rule])), 'universe').comparisons;
const uiValueOf = (wire: Record<string, unknown>): unknown => {
  const spec = M.cfgToSpec(DEFAULT_CFG());
  (spec.universe as Record<string, unknown>).comparisons = [wire];
  const r = M.specToConfig(spec, 'x').additionalRules.find(T.isComparisonRule);
  return r && 'value' in r.right ? r.right.value : undefined;
};
function DEFAULT_CFG(): BuilderConfig {
  return cfgWith({});
}
run('C2 escala', () => {
  eq('C2 revenue_growth_3m > 15 % → 0.15', wireOf(cmp('revenue_growth_3m', 'gt', { value: 15 })), [
    { left: 'revenue_growth_3m', op: 'gt', right_value: 0.15 },
  ]);
  eq('C2 return_3m > 15 % → 15 (sin ÷100)', wireOf(cmp('return_3m', 'gt', { value: 15 })), [
    { left: 'return_3m', op: 'gt', right_value: 15 },
  ]);
  eq('C2 gross_margin ≥ 7 → 0.07', wireOf(cmp('gross_margin', 'gte', { value: 7 })), [
    { left: 'gross_margin', op: 'gte', right_value: 0.07 },
  ]);
  eq('C2 operating_margin ≤ 29 → 0.29', wireOf(cmp('operating_margin', 'lte', { value: 29 })), [
    { left: 'operating_margin', op: 'lte', right_value: 0.29 },
  ]);
  eq('C2 earnings_growth_12m > 1.1 → 0.011 (sin ruido)', wireOf(cmp('earnings_growth_12m', 'gt', { value: 1.1 })), [
    { left: 'earnings_growth_12m', op: 'gt', right_value: 0.011 },
  ]);
  eq('C2 sharpe_12m > 1.5 tal cual', wireOf(cmp('sharpe_12m', 'gt', { value: 1.5 })), [
    { left: 'sharpe_12m', op: 'gt', right_value: 1.5 },
  ]);
  eq('C2 free_cash_flow (usd) > 1e9 tal cual', wireOf(cmp('free_cash_flow', 'gt', { value: 1e9 })), [
    { left: 'free_cash_flow', op: 'gt', right_value: 1e9 },
  ]);
  eq('C2 carga 0.07 → 7', uiValueOf({ left: 'gross_margin', op: 'gt', right_value: 0.07 }), 7);
  eq('C2 carga "0.07" → 7', uiValueOf({ left: 'gross_margin', op: 'gt', right_value: '0.07' }), 7);
  eq('C2 carga "0.29" → 29', uiValueOf({ left: 'operating_margin', op: 'gt', right_value: '0.29' }), 29);
  eq('C2 carga "0.15" → 15', uiValueOf({ left: 'revenue_growth_3m', op: 'gt', right_value: '0.15' }), 15);
  eq('C2 carga 0.57 → 57', uiValueOf({ left: 'revenue_growth_3m', op: 'gt', right_value: 0.57 }), 57);
  eq('C2 carga return_3m "15" → 15', uiValueOf({ left: 'return_3m', op: 'gt', right_value: '15' }), 15);
  eq('C2 carga "-0.5" → -50', uiValueOf({ left: 'eps_minus_rev_growth_3m', op: 'gt', right_value: '-0.5' }), -50);
  // Ida y vuelta del número de la interfaz.
  for (const v of [7, 29, 15, 0.5, 57, 1.1, 33.3, -12.5]) {
    const wire = wireOf(cmp('revenue_growth_12m', 'gt', { value: v })) as Record<string, unknown>[];
    eq(`C2 ${v} % → guardar → cargar → ${v}`, uiValueOf(wire[0]), v);
  }
});

// ---------------------------------------------------------------------------
// C3 — config sin comparaciones: byte-idéntica a 1a964e5.
// ---------------------------------------------------------------------------
run('C3 snapshot 1a964e5', () => {
  const snap = JSON.parse(
    readFileSync(new URL('./comparisons-snapshot-1a964e5.json', import.meta.url), 'utf8'),
  ) as { configs: Record<string, Partial<BuilderConfig>>; specs: Record<string, string> };
  for (const [k, over] of Object.entries(snap.configs)) {
    const spec = M.cfgToSpec(cfgWith(over));
    keep(`C3 ${k}`, spec);
    eq(`C3 config ${k} byte-idéntica a 1a964e5`, JSON.stringify(spec), snap.specs[k]);
    ok(`C3 config ${k}: ninguna clave comparisons`, !JSON.stringify(spec).includes('comparisons'));
    // Al reabrir, las reglas sueltas vuelven en el orden del catálogo (ya era
    // así en 1a964e5): se compara sin orden de claves.
    eq(`C3 config ${k}: abrir → guardar (sin orden de claves)`, sortKeys(reopen(spec)), sortKeys(JSON.parse(snap.specs[k])));
  }
});

// ---------------------------------------------------------------------------
// C4 — borrar la regla la quita en mergeSpecPreserving.
// ---------------------------------------------------------------------------
run('C4 mergeSpecPreserving', () => {
  const c1 = () => cmp('return_3m', 'gt', { field: 'return_6m' });
  const c2 = () => cmp('gross_margin', 'gt', { value: 30 });
  const cfg = cfgWith({
    additionalRules: [c1(), group([c2()], [rng('pe_ratio', '', 15)])],
    selectionFilters: [c2()],
    holdFilters: [c1(), c2()],
  });
  const original = M.cfgToSpec(cfg);
  keep('C4 original', original);
  // Abrir y guardar sin cambios: el merge devuelve lo mismo.
  const opened = M.specToConfig(original, 'x');
  eq('C4 sin cambios: merge idéntico', M.mergeSpecPreserving(original, M.cfgToSpec(opened)), original);
  // Borrar TODAS las comparaciones del formulario.
  const stripped: BuilderConfig = {
    ...opened,
    additionalRules: opened.additionalRules
      .filter((r) => !T.isComparisonRule(r))
      .map((r) =>
        T.isFilterGroup(r)
          ? { ...r, options: r.options.map((o) => (o.some(T.isComparisonRule) ? [rng('rating', 2, '')] : o)) }
          : r,
      ),
    selectionFilters: opened.selectionFilters.filter((r) => !T.isComparisonRule(r)),
    holdFilters: opened.holdFilters.filter((r) => !T.isComparisonRule(r)),
  };
  const merged = keep('C4 merged', M.mergeSpecPreserving(original, M.cfgToSpec(stripped)));
  ok('C4 borradas: universo sin comparisons', !('comparisons' in (merged.universe as object)));
  ok('C4 borradas: ninguna en la alternativa', !JSON.stringify(merged.universe.any_of).includes('comparisons'));
  ok('C4 borradas: selection_filters desaparece (vacío)', !('selection_filters' in merged));
  ok('C4 borradas: hold_filters desaparece (vacío)', !('hold_filters' in merged));
  // Borrar solo una de las dos del hold.
  const oneLess: BuilderConfig = { ...opened, holdFilters: opened.holdFilters.slice(1) };
  const merged2 = M.mergeSpecPreserving(original, M.cfgToSpec(oneLess));
  eq('C4 borrar una: queda la otra', (merged2.hold_filters as Record<string, unknown>).comparisons, [
    { left: 'gross_margin', op: 'gt', right_value: 0.3 },
  ]);
  // Una comparación con un campo desconocido en el primer nivel sobrevive al
  // merge (va en el formulario como solo lectura) y se borra si se quita.
  const withUnknown = structuredClone(original);
  (withUnknown.universe as Record<string, unknown>).comparisons = [
    { left: 'volatility_252d', op: 'lt', right_value: '30' },
    { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
  ];
  const o2 = M.specToConfig(withUnknown, 'x');
  const m3 = M.mergeSpecPreserving(withUnknown, M.cfgToSpec(o2));
  eq('C4 desconocida en el primer nivel: se conserva tras el merge', (m3.universe as Record<string, unknown>).comparisons, [
    { left: 'volatility_252d', op: 'lt', right_value: '30' },
    { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
  ]);
  const o3: BuilderConfig = {
    ...o2,
    additionalRules: o2.additionalRules.filter((r) => !(T.isComparisonRule(r) && r.left === 'volatility_252d')),
  };
  const m4 = M.mergeSpecPreserving(withUnknown, M.cfgToSpec(o3));
  eq('C4 desconocida borrada: no resucita', (m4.universe as Record<string, unknown>).comparisons, [
    { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
  ]);
});

// ---------------------------------------------------------------------------
// C5 — «Copy from universe» y la marca de diferencias.
// ---------------------------------------------------------------------------
run('C5 copy from universe', () => {
  const cfg = cfgWith({
    additionalRules: [
      rng('rating', 1, ''),
      cmp('return_3m', 'gt', { field: 'return_6m' }),
      cmp('revenue_growth_3m', 'gte', { value: 10 }),
      group([cmp('pe_ratio', 'lt', { field: 'ps_ratio' })], [rng('pe_ratio', '', 12)]),
    ],
  });
  const hold = M.holdRulesFromUniverse(cfg);
  const withHold = { ...cfg, holdFilters: hold };
  const spec = keep('C5 copy', M.cfgToSpec(withHold));
  eq('C5 copia: comparisons sueltas iguales', (spec.hold_filters as Record<string, unknown>).comparisons, (spec.universe as Record<string, unknown>).comparisons);
  eq('C5 copia: any_of igual', spec.hold_filters?.any_of, spec.universe.any_of);
  ok('C5 copia: ids nuevos (no comparte objetos)', hold.filter(T.isComparisonRule).every((h) => !cfg.additionalRules.includes(h)));
  eq('C5 copia: marca de diferencias de filtros intacta', [...M.holdFilterDiffKeys(withHold)], []);
  eq('C5 copia: ninguna comparación marcada', [...M.holdComparisonDiffIds(withHold)], []);
  // Cambiar el valor de una comparación del hold → marcada; una sobre un
  // campo que el universo no compara → no hay contra qué comparar.
  const changed = hold.map((r) =>
    T.isComparisonRule(r) && r.left === 'revenue_growth_3m' ? { ...r, right: { value: 20 } } : r,
  );
  const extra = cmp('sharpe_12m', 'gt', { value: 1 });
  const cfg2 = { ...cfg, holdFilters: [...changed, extra] };
  const diff = M.holdComparisonDiffIds(cfg2);
  const changedId = changed.find((r) => T.isComparisonRule(r) && r.left === 'revenue_growth_3m') as ComparisonRule;
  eq('C5 diferencia: solo la cambiada', [...diff], [changedId.id]);
  // Un hold con un filtro de rango que difiere sigue marcándose como antes.
  const cfg3 = { ...cfg, holdFilters: [rng('rating', 2, ''), ...hold] };
  eq('C5 holdFilterDiffKeys sigue funcionando con comparaciones en la lista', [...M.holdFilterDiffKeys(cfg3)], ['rating']);
});

// ---------------------------------------------------------------------------
// C6 — borrador anterior sin el campo; normalizar dos veces.
// ---------------------------------------------------------------------------
run('C6 normalizeCfg', () => {
  // Borrador de antes de las comparaciones (y de antes de holdFilters): sin
  // ninguna clave nueva → normaliza y produce el spec de siempre.
  const legacy = { ...M.DEFAULT_CONFIG } as Record<string, unknown>;
  delete legacy.holdFilters;
  const n1 = M.normalizeCfg(legacy as unknown as BuilderConfig);
  ok('C6 borrador anterior: sin comparisons', !JSON.stringify(M.cfgToSpec(n1)).includes('comparisons'));
  const withC = cfgWith({
    additionalRules: [cmp('return_3m', 'gt', { field: 'return_6m' }), group([cmp('adx', 'gt', { field: 'adxr' })], [rng('adx', 20, '')])],
    holdFilters: [cmp('gross_margin', 'gt', { value: 30 })],
  });
  const twice = M.normalizeCfg(M.normalizeCfg(withC));
  eq('C6 normalizar dos veces: misma config', twice, withC);
  eq('C6 normalizar dos veces: mismo spec', M.cfgToSpec(twice), M.cfgToSpec(withC));
  // La migración de la perilla vieja minRating no confunde una comparación
  // sobre `rating` con una fila de rating ya existente.
  const knob = M.normalizeCfg({
    ...M.DEFAULT_CONFIG,
    additionalRules: [cmp('rating', 'gte', { value: 1 })],
    minRating: 2,
  } as unknown as BuilderConfig);
  eq('C6 minRating con una comparación sobre rating: añade la fila', knob.additionalRules.filter(T.isCatalogFilter), [
    { key: 'rating', type: 'range', min: 2, max: '' },
  ]);
  ok('C6 minRating: la comparación sigue', knob.additionalRules.some(T.isComparisonRule));
  // JSON (localStorage) → normalize → mismo spec.
  const stored = JSON.parse(JSON.stringify(withC)) as BuilderConfig;
  eq('C6 borrador guardado en JSON: mismo spec', M.cfgToSpec(M.normalizeCfg(stored)), M.cfgToSpec(withC));
});

// ---------------------------------------------------------------------------
// C7 — campo que el catálogo local no conoce → conservado.
// ---------------------------------------------------------------------------
run('C7 campos desconocidos', () => {
  for (const s of SCREENS) {
    const spec = M.cfgToSpec(DEFAULT_CFG());
    const screen = {
      rating: { min: 1 },
      comparisons: [
        { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
        { left: 'volatility_252d', op: 'lt', right_value: '30' },
        { left: 'market_cap', op: 'gte', right_value: '1000000000' },
        { left: 'return_1m', op: 'gt', right_field: 'volatility_252d' },
        { left: 'liquidity_usd_m', op: 'gt', right_value: 5 },
        { left: 'gross_margin', op: 'gt', right_value: '0.3' },
      ],
      any_of: [
        {
          options: [
            {
              pe_ratio: { max: 20 },
              comparisons: [
                { left: 'volatility_252d', op: 'lt', right_field: 'return_12m' },
                { left: 'pe_ratio', op: 'lt', right_field: 'ps_ratio' },
              ],
              rating: { min: 2 },
            },
            { comparisons: [{ left: 'liquidity_usd_m', op: 'gte', right_value: '2.5' }] },
          ],
        },
      ],
    };
    const target = s === 'universe' ? spec.universe : s === 'selection' ? (spec.selection_filters = {}) : (spec.hold_filters = {});
    Object.assign(target, s === 'universe' ? { country: ['US'], ...screen } : screen);
    const back = reopen(spec);
    keep(`C7 ${s}`, back);
    const bs = specScreen(back, s);
    // Las editables salen como número; las de solo lectura, tal cual vinieron.
    eq(`C7 ${s}: primer nivel en orden, desconocidas intactas`, bs.comparisons, [
      { left: 'return_3m', op: 'gt', right_field: 'return_6m' },
      { left: 'volatility_252d', op: 'lt', right_value: '30' },
      { left: 'market_cap', op: 'gte', right_value: '1000000000' },
      { left: 'return_1m', op: 'gt', right_field: 'volatility_252d' },
      { left: 'liquidity_usd_m', op: 'gt', right_value: 5 },
      { left: 'gross_margin', op: 'gt', right_value: 0.3 },
    ]);
    eq(`C7 ${s}: alternativa mixta en orden de claves y de comparaciones`, bs.any_of, screen.any_of);
    eq(`C7 ${s}: abrir → guardar dos veces estable`, reopen(back), back);
    const rules = M.specToConfig(spec, 'x')[CFG_KEY[s]];
    const ro = rules.filter((r) => T.isComparisonRule(r) && r.readOnly) as ComparisonRule[];
    eq(`C7 ${s}: solo lectura las que tienen un campo desconocido`, ro.map((r) => r.left), [
      'volatility_252d',
      'market_cap',
      'return_1m',
      'liquidity_usd_m',
    ]);
    if (s === 'universe') {
      eq('C7 unsupportedUniverseFilters no lista comparisons', M.unsupportedUniverseFilters(spec), []);
    }
  }
  // Una `comparisons` que no es una lista dentro de una alternativa (spec
  // escrito a mano) se conserva como opaca.
  const spec = M.cfgToSpec(DEFAULT_CFG());
  spec.universe.any_of = [{ options: [{ comparisons: 'raro' } as never, { pe_ratio: { max: 9 } }] }];
  eq('C7 comparisons malformada en OR: opaca y conservada', reopen(spec).universe.any_of, spec.universe.any_of);
});

// ---------------------------------------------------------------------------
// F — ruleListError, cfgToSpec descarta las incompletas, guards.
// ---------------------------------------------------------------------------
run('F ruleListError', () => {
  eq('F incompleta: sin campo izquierdo', typeof M.ruleListError([cmp('', 'gt', { value: 1 })]), 'string');
  eq('F incompleta: sin número', typeof M.ruleListError([cmp('return_3m', 'gt', { value: '' })]), 'string');
  eq('F incompleta: sin campo derecho', typeof M.ruleListError([cmp('return_3m', 'gt', { field: '' })]), 'string');
  eq('F contra sí mismo', typeof M.ruleListError([cmp('return_3m', 'gt', { field: 'return_3m' })]), 'string');
  eq(
    'F repetida (mismas unidades guardadas)',
    typeof M.ruleListError([cmp('gross_margin', 'gt', { value: 15 }), cmp('gross_margin', 'gt', { value: 15.0 })]),
    'string',
  );
  eq(
    'F repetida dentro de una alternativa',
    typeof M.ruleListError([
      group([cmp('return_3m', 'gt', { field: 'return_6m' }), cmp('return_3m', 'gt', { field: 'return_6m' })], [rng('rating', 1, '')]),
    ]),
    'string',
  );
  eq(
    'F la misma en dos alternativas distintas es legal',
    M.ruleListError([group([cmp('return_3m', 'gt', { field: 'return_6m' })], [cmp('return_3m', 'gt', { field: 'return_6m' }), rng('rating', 1, '')])]),
    undefined,
  );
  eq(
    'F mismo izquierdo, distinto operador: legal',
    M.ruleListError([cmp('return_3m', 'gt', { value: 5 }), cmp('return_3m', 'lt', { value: 30 })]),
    undefined,
  );
  eq(
    'F incompleta dentro de una alternativa',
    typeof M.ruleListError([group([cmp('return_3m', 'gt', { value: '' })], [rng('rating', 1, '')])]),
    'string',
  );
  const many = Array.from({ length: 21 }, (_, i) => cmp('return_3m', 'gt', { value: i }));
  eq('F más de 20 por screen', typeof M.ruleListError(many), 'string');
  eq('F 20 exactas: legal', M.ruleListError(many.slice(0, 20)), undefined);
  eq('F error de filtro duplicado se conserva', M.ruleListError([rng('rating', 1, ''), rng('rating', 2, '')]), 'Duplicate filter: rating.');
  // Con el catálogo del backend: unidades distintas y «solo número».
  const catalog: T.ComparisonFieldsCatalog = {
    operators: [
      { key: 'gt', symbol: '>' },
      { key: 'gte', symbol: '≥' },
      { key: 'lt', symbol: '<' },
      { key: 'lte', symbol: '≤' },
    ],
    groups: [
      { key: 'pct_points', label: 'Puntos porcentuales', fields: ['return_3m', 'return_6m'] },
      { key: 'fraction', label: 'Fracción', fields: ['gross_margin', 'operating_margin'] },
    ],
    number_only: ['rating', 'market_cap'],
  };
  eq('F con catálogo: misma unidad legal', M.ruleListError([cmp('return_3m', 'gt', { field: 'return_6m' })], catalog), undefined);
  eq('F con catálogo: unidades distintas', typeof M.ruleListError([cmp('return_3m', 'gt', { field: 'gross_margin' })], catalog), 'string');
  eq('F con catálogo: solo número contra campo', typeof M.ruleListError([cmp('rating', 'gt', { field: 'return_3m' })], catalog), 'string');
  eq('F con catálogo: solo número contra número legal', M.ruleListError([cmp('rating', 'gt', { value: 1 })], catalog), undefined);
  eq('F helpers: comparableFields', M.comparableFields(catalog, 'return_3m'), ['return_6m']);
  eq('F helpers: comparableFields de solo número', M.comparableFields(catalog, 'rating'), []);
  // Las de solo lectura nunca dan error (vienen del backend tal cual).
  const ro = M.specToConfig(
    { ...M.cfgToSpec(DEFAULT_CFG()), universe: { country: ['US'], comparisons: [{ left: 'volatility_252d', op: 'lt', right_value: '30' }] } } as StrategySpec,
    'x',
  ).additionalRules;
  eq('F solo lectura: sin error', M.ruleListError(ro, catalog), undefined);
});
run('F cfgToSpec descarta las incompletas y deduplica', () => {
  const cfg = cfgWith({
    additionalRules: [
      cmp('', 'gt', { value: 1 }),
      cmp('return_3m', 'gt', { value: '' }),
      cmp('return_3m', 'gt', { field: '' }),
      cmp('return_3m', 'gt', { field: 'return_3m' }),
      cmp('gross_margin', 'gt', { value: 15 }),
      cmp('gross_margin', 'gt', { value: 15 }),
    ],
  });
  eq('F solo la válida, una vez', (M.cfgToSpec(cfg).universe as Record<string, unknown>).comparisons, [
    { left: 'gross_margin', op: 'gt', right_value: 0.15 },
  ]);
  const allBad = cfgWith({ selectionFilters: [cmp('return_3m', 'gt', { value: '' })] });
  ok('F todas incompletas: sin selection_filters', !('selection_filters' in M.cfgToSpec(allBad)));
  const optBad = cfgWith({ additionalRules: [group([cmp('return_3m', 'gt', { value: '' })], [rng('rating', 1, '')], [rng('pe_ratio', '', 9)])] });
  eq('F alternativa con solo una incompleta: se cae la alternativa', M.cfgToSpec(optBad).universe.any_of, [
    { options: [{ rating: { min: 1 } }, { pe_ratio: { max: 9 } }] },
  ]);
});
run('F guards y formato', () => {
  const c = cmp('return_3m', 'gt', { value: 1 });
  const f = rng('rating', 1, '');
  ok('F isComparisonRule', T.isComparisonRule(c) && !T.isComparisonRule(f) && !T.isComparisonRule(group([f], [f])));
  ok('F isCatalogFilter', T.isCatalogFilter(f) && !T.isCatalogFilter(c) && !T.isCatalogFilter(group([f], [f])) && !T.isCatalogFilter({ opaque: true, key: 'x', raw: 1 }));
  ok('F isFilterGroup no confunde una comparación', !T.isFilterGroup(c));
  eq('F findDuplicateRuleKeys ignora comparaciones', M.findDuplicateRuleKeys([c, f, cmp('return_3m', 'lt', { value: 2 })]), []);
  eq('F formatComparison número pct', M.formatComparison(cmp('gross_margin', 'gte', { value: 15 })), 'Gross margin ≥ 15 %');
  eq('F formatComparison campo', M.formatComparison(cmp('return_3m', 'gt', { field: 'return_6m' })), 'Return 3M > Return 6M');
  const ro = M.specToConfig(
    { ...M.cfgToSpec(DEFAULT_CFG()), universe: { country: ['US'], comparisons: [{ left: 'volatility_252d', op: 'lt', right_value: '30' }] } } as StrategySpec,
    'x',
  ).additionalRules.find(T.isComparisonRule);
  eq('F formatComparison solo lectura', ro && M.formatComparison(ro), 'volatility_252d < 30');
});

// ---------------------------------------------------------------------------
// Catálogo del backend: cargador con caché y tres estados.
// ---------------------------------------------------------------------------
const PAYLOAD = {
  operators: [
    { key: 'gt', symbol: '>' },
    { key: 'gte', symbol: '≥' },
    { key: 'lt', symbol: '<' },
    { key: 'lte', symbol: '≤' },
  ],
  groups: [{ key: 'pct_points', label: 'Puntos porcentuales', fields: ['return_3m', 'return_6m'] }],
  number_only: ['rating'],
};
const catalogChecks = async () => {
  try {
    H.resetComparisonFieldsCache();
    let calls = 0;
    const okFetch = async () => {
      calls++;
      return structuredClone(PAYLOAD);
    };
    eq('H estado inicial: cargando', H.comparisonFieldsSnapshot().status, 'loading');
    const [a, b] = await Promise.all([H.loadComparisonFields(okFetch), H.loadComparisonFields(okFetch)]);
    eq('H dos cargas a la vez: una sola llamada', calls, 1);
    ok('H misma respuesta', a === b && a?.groups[0].key === 'pct_points');
    await H.loadComparisonFields(okFetch);
    eq('H caché: no vuelve a llamar', calls, 1);
    eq('H estado: listo', H.comparisonFieldsSnapshot().status, 'ready');
    H.resetComparisonFieldsCache();
    const res = await H.loadComparisonFields(async () => {
      throw new Error('500');
    });
    eq('H error: null', res, null);
    eq('H error: no disponible', H.comparisonFieldsSnapshot().status, 'unavailable');
    const again = await H.loadComparisonFields(okFetch);
    ok('H tras un error, un montaje posterior reintenta', again !== null && H.comparisonFieldsSnapshot().status === 'ready');
    H.resetComparisonFieldsCache();
    const bad = await H.loadComparisonFields(async () => ({ groups: 'x' }) as never);
    eq('H respuesta malformada: no disponible', [bad, H.comparisonFieldsSnapshot().status], [null, 'unavailable']);
  } catch (e) {
    console.log(`FAIL H catálogo (excepción)\n  ${(e as Error)?.message ?? String(e)}`);
    fail++;
  }
};

await catalogChecks();

const dir = process.env.COMPARISONS_CONTRACT_DIR;
if (dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'specs.json'), JSON.stringify(generated, null, 1));
  console.log(`specs para el contrato cruzado: ${generated.length} → ${join(dir, 'specs.json')}`);
}

console.log(`\n${pass} ok, ${fail} FAIL`);
if (fail) {
  console.log(`\n${fail} FALLO(S)`);
  process.exit(1);
}
console.log('\nTODO OK');
