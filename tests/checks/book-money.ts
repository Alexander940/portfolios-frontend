/**
 * Verificación ejecutable del dinero de un resultado de backtest según la
 * moneda en que se simuló su libro (`BacktestResultOut.currency`).
 *
 *     npx vite-node tests/checks/book-money.ts
 *
 *   - T1: dólares (o sin moneda) dan EXACTAMENTE los textos de siempre;
 *   - T2: pesos: tamaños en millones, importes exactos y precios sin decimales,
 *     con el código `COP` y separadores colombianos, nunca con «$»;
 *   - T3: nulos / no numéricos → el guion «—»;
 *   - T4: `adaptResult` lleva la moneda del resultado (ausente → dólares).
 */
import { bookMoney } from '../../src/features/strategy-builder/bookMoney';
import { adaptResult, formatUsd } from '../../src/features/strategy-builder/mapping';
import { fmtUsdExact } from '../../src/features/strategy-builder/rebalances';
import type { BacktestResultOut } from '../../src/features/strategy-builder/types';

let fail = 0;
let pass = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
    fail++;
  } else {
    console.log(`ok   ${name}`);
    pass++;
  }
};

// T1 — dólares: los textos históricos
for (const cur of ['USD', undefined, null, '']) {
  const m = bookMoney(cur);
  const tag = `T1 [${String(cur)}]`;
  eq(`${tag} currency`, m.currency, 'USD');
  eq(`${tag} abbr`, m.abbr(278658.4), formatUsd(278658));
  eq(`${tag} abbr small`, m.abbr(250), '$250');
  eq(`${tag} exact`, m.exact(-1260.4), fmtUsdExact(-1260.4));
  eq(`${tag} price`, m.price(12.38), '$12.38');
  eq(`${tag} axis`, m.axis(278658), (278658).toLocaleString(undefined, { maximumFractionDigits: 0 }));
}

// T2 — pesos
const cop = bookMoney('COP');
eq('T2 currency', cop.currency, 'COP');
eq('T2 abbr initial capital', cop.abbr(100_000_000), 'COP 100,0 M');
eq('T2 abbr millions', cop.abbr(949_123_456), 'COP 949,1 M');
eq('T2 abbr thousands of millions', cop.abbr(1_427_700_000), 'COP 1.427,7 M');
eq('T2 abbr negative', cop.abbr(-2_500_000), '-COP 2,5 M');
eq('T2 abbr under a million', cop.abbr(612_400.6), 'COP 612.401');
eq('T2 exact', cop.exact(-1_260_000.4), '-COP 1.260.000');
eq('T2 price', cop.price(2120), 'COP 2.120');
eq('T2 price rounds to the peso', cop.price(23311.5), 'COP 23.312');
eq('T2 axis millions', cop.axis(949_123_456), '949,1 M');
eq('T2 axis small', cop.axis(26500), '26.500');
for (const text of [cop.abbr(1e8), cop.exact(1e8), cop.price(2120), cop.axis(1e8)]) {
  eq(`T2 no dollar sign in ${text}`, text.includes('$'), false);
}

// T3 — nulos
for (const m of [bookMoney('USD'), cop]) {
  eq(`T3 [${m.currency}] null`, [m.abbr(null), m.exact(undefined), m.price(null)], ['—', '—', '—']);
  eq(`T3 [${m.currency}] NaN`, [m.abbr(NaN), m.exact(NaN), m.price(NaN)], ['—', '—', '—']);
}

// T4 — adaptResult
const base = {
  metrics: { total_return: 0, cagr: 0, sharpe: 0, sortino: 0, calmar: 0, max_drawdown: 0, n_trades: 0 },
  coverage_pct: 1,
  fill_convention: 'next_open_net_of_costs',
  initial_cash: 100_000_000,
  window_start: '2024-01-02',
  window_end: '2024-01-31',
  equity: [],
  trades: [],
} as unknown as BacktestResultOut;
eq('T4 pesos', adaptResult({ ...base, currency: 'COP' }).currency, 'COP');
eq('T4 absent → dollars', adaptResult(base).currency, 'USD');

console.log(`\n${pass} ok, ${fail} fail`);
if (fail) process.exit(1);
