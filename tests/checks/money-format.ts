/**
 * Verificación ejecutable del formateador de dinero por moneda
 * (portfolios-backend#408, HU7 de la épica #409).
 *
 *     npx vite-node tests/checks/money-format.ts
 *
 * `formatMoney(value, currency)` es el único punto que decide cómo se pinta un
 * importe según su moneda. Lo que se protege aquí:
 *
 *   - T1: pesos sin decimales, separador de miles «.» y el código: `COP 26.500`;
 *   - T2: dólares EXACTAMENTE como el formateador de hoy (`fmtMoney` y el
 *     `$${fmtNumber(x, 2)}` de la tabla de posiciones);
 *   - T3: moneda ausente (`undefined`, `null`, cadena vacía) → dólares;
 *   - T4: valor nulo / no numérico → el guion «—» que usa hoy la tabla;
 *   - T1b: la tasa en estilo colombiano: `TRM 3.445,69`;
 *   - T1c: `symbolFormat.fmtPrice` con moneda delega en `formatMoney`, y sin
 *     moneda (o en dólares) sigue dando su texto de siempre;
 *   - T1d: el motivo `unsupported_currency` tiene un texto legible y un motivo
 *     desconocido no rompe (devuelve el propio código).
 */
import { fmtMoney, fmtNumber, formatMoney, formatFxRate, isUsd } from '../../src/lib/format';
import { fmtPrice } from '../../src/components/symbol/symbolFormat';
import { skipReasonLabel } from '../../src/lib/skipReasons';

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

// T1 — pesos
eq('T1 formatMoney(26500, COP) → COP 26.500', formatMoney(26500, 'COP'), 'COP 26.500');
eq('T1 string decimal de la API → COP 26.500', formatMoney('26500.0000', 'COP'), 'COP 26.500');
eq('T1 redondea al peso: 26499.6 → COP 26.500', formatMoney(26499.6, 'COP'), 'COP 26.500');
eq('T1 millones → COP 1.234.567', formatMoney(1234567, 'COP'), 'COP 1.234.567');
eq('T1 menos de mil → COP 950', formatMoney(950, 'COP'), 'COP 950');
eq('T1 negativo → -COP 26.500', formatMoney(-26500, 'COP'), '-COP 26.500');
eq('T1 minúsculas normalizadas → COP', formatMoney(26500, 'cop'), 'COP 26.500');

// T2 — dólares idénticos al formateador de hoy
eq('T2 formatMoney(7.6908, USD) === fmtMoney(7.6908)', formatMoney(7.6908, 'USD'), fmtMoney(7.6908));
eq('T2 === `$${fmtNumber(7.6908, 2)}` (tabla de posiciones)', formatMoney(7.6908, 'USD'), `$${fmtNumber(7.6908, 2)}`);
eq('T2 texto literal en en-US', formatMoney(7.6908, 'USD'), '$7.69');
eq('T2 miles en dólares', formatMoney(12345.678, 'USD'), fmtMoney(12345.678));
eq('T2 negativo en dólares', formatMoney(-3.1, 'USD'), fmtMoney(-3.1));
eq('T2 decimales explícitos', formatMoney(1234.5, 'USD', 0), fmtMoney(1234.5, 0));
eq('T2 string decimal en dólares', formatMoney('143.9000', 'USD'), fmtMoney('143.9000'));

// T3 — moneda ausente → dólares
eq('T3 undefined → dólares', formatMoney(7.6908, undefined), fmtMoney(7.6908));
eq('T3 null → dólares', formatMoney(7.6908, null), fmtMoney(7.6908));
eq('T3 cadena vacía → dólares', formatMoney(7.6908, ''), fmtMoney(7.6908));
eq('T3 sin segundo argumento → dólares', formatMoney(7.6908), fmtMoney(7.6908));
eq('T3 isUsd(undefined/null/"USD"/"usd")', [isUsd(undefined), isUsd(null), isUsd('USD'), isUsd('usd')], [true, true, true, true]);
eq('T3 isUsd(COP) es false', isUsd('COP'), false);

// T4 — nulos → guion
eq('T4 null en pesos → —', formatMoney(null, 'COP'), '—');
eq('T4 undefined en dólares → —', formatMoney(undefined, 'USD'), '—');
eq('T4 no numérico → —', formatMoney('abc', 'COP'), '—');
eq('T4 cadena vacía → —', formatMoney('', 'COP'), '—');
eq('T4 mismo guion que la tabla (fmtNumber(null))', formatMoney(null, 'COP'), fmtNumber(null));

// T1b — tasa
eq('T1b formatFxRate(3445.69, COP) → TRM 3.445,69', formatFxRate(3445.69, 'COP'), 'TRM 3.445,69');
eq('T1b string decimal → TRM 3.445,69', formatFxRate('3445.690000', 'COP'), 'TRM 3.445,69');
eq('T1b tasa nula → null', formatFxRate(null, 'COP'), null);

// T1c — el modal del símbolo delega
eq('T1c fmtPrice(26500, 2, COP) → COP 26.500', fmtPrice(26500, 2, 'COP'), 'COP 26.500');
eq('T1c fmtPrice sin moneda → $143.90 (igual que hoy)', fmtPrice('143.9000'), '$143.90');
eq('T1c fmtPrice en USD → $143.90', fmtPrice('143.9000', 2, 'USD'), '$143.90');
eq('T1c fmtPrice nulo con moneda → —', fmtPrice(null, 2, 'COP'), '—');

// T1d — motivos de exclusión
eq(
  'T1d unsupported_currency tiene texto legible',
  skipReasonLabel('unsupported_currency'),
  'currency not enabled for portfolios',
);
eq('T1d motivo conocido igual que hoy', skipReasonLabel('no_price'), 'no current price data');
eq('T1d motivo desconocido → el código, sin romper', skipReasonLabel('brand_new_reason'), 'brand_new_reason');

console.log(`\n${pass} ok, ${fail} fail`);
if (fail > 0) process.exit(1);
