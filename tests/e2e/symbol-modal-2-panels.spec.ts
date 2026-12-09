import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  SYMBOL_PANELS,
  rowFields,
  rowId,
  type PanelRow,
} from '../../src/components/symbol/symbolPanels';

/**
 * E2E portfolios-backend#370 — los ocho paneles de indicadores del modal de
 * ticker. API mockeada (mismo patrón que `symbol-modal-1-top.spec.ts`).
 *
 * El spec RECORRE el catálogo `symbolPanels.ts` (no una lista copiada a mano)
 * y además lo contrasta con `REQUIRED_FIELDS`, la lista de campos de la issue.
 * El snapshot sale de `fixtures/symbol-snapshot-panels.json` (fixture propio:
 * el de la HU2 no se toca), con todos los campos de los paneles poblados.
 *
 * Unidades: ver la cabecera de `symbolPanels.ts` y, en el backend,
 * `docs/indicators/table_fundamentals.md`, `table_trend.md`, `table_ade.md`,
 * `table_symbol_performance.md` y `table_earnings_surprises.md`.
 */

function readFixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf-8')) as T;
}

type Snapshot = Record<string, unknown>;

const SNAPSHOT = readFixture<Snapshot>('symbol-snapshot-panels.json');
const SCHEMA = readFixture<{ properties: Record<string, unknown> }>('symbol-snapshot.schema.json');
const SYMBOL_ID = SNAPSHOT.symbol_id as string;

const PANEL_TITLES = [
  'Tendencia ADE',
  'Runway y ciclo',
  'Trade y Profit Factor',
  'Noticias y eventos',
  'Técnicos',
  'Retornos y riesgo',
  'Valoración',
  'Crecimiento y rentabilidad',
];

/** Los campos que la issue #370 exige en los paneles. */
const REQUIRED_FIELDS = [
  // Tendencia ADE
  'rating', 'days_since_rating', 'smart_momentum', 'trend_strength', 'fss', 'retracement',
  'new_high_low',
  // Runway y ciclo
  'price_runway', 'time_runway', 'trend_runway', 'in_bull_cycle', 'days_in_cycle',
  'cycle_retracement_pct', 'off_high_52w_pct',
  // Trade y Profit Factor
  'in_trade', 'trade_dir', 'entry_price', 'entry_rating', 'pf_hist', 'pf_last_5', 'pf_weighted',
  'n_trades', 'pf_verdict',
  // Noticias y eventos
  'news_level', 'news_score', 'news_evidence', 'news_n_notes_30d', 'news_events_7d',
  'news_top_title', 'news_top_url', 'pending_deal', 'deal_status', 'deal_acquirer',
  'deal_payment_type', 'deal_price', 'deal_exchange_ratio', 'deal_announced_date',
  'last_eps_surprise_pct', 'last_earnings_date',
  // Técnicos
  'adx', 'adxr', 'aroon_oscillator', 'mfi_14', 'rvi', 'atr', 'atr_spike', 'vmc_z_score',
  'kama_er', 'slope_clenow_90d', 'slope_r2_90d', 'slope_logreg_90d', 'slope_tema_90d',
  // Retornos y riesgo
  'return_1w', 'return_1m', 'return_3m', 'return_6m', 'return_12m', 'return_ytd', 'sharpe_6m',
  'sharpe_12m', 'volatility_252d', 'implied_vol', 'liquidity_usd_m',
  // Valoración
  'market_cap', 'market_cap_category', 'pe_ratio', 'peg_ratio_trailing', 'peg_ratio_forward',
  'ps_ratio', 'pb_ratio', 'pcf_ratio', 'dividend_yield', 'eps_trailing',
  'free_cash_flow_per_share', 'free_cash_flow_yield_ttm',
  // Crecimiento y rentabilidad
  'revenue_growth_3m', 'revenue_growth_12m', 'earnings_growth_3m', 'earnings_growth_12m',
  'gross_margin', 'operating_margin', 'roe',
];

const ALL_ROWS: PanelRow[] = SYMBOL_PANELS.flatMap((panel) => [...panel.rows]);

const USER = {
  user_id: '22222222-2222-2222-2222-222222222222',
  email: 'e2e@test.local',
  username: 'e2euser',
  first_name: 'E2E',
  last_name: 'User',
  subscription_tier: 'free',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const SEARCH_RESULT = {
  symbol_id: SYMBOL_ID,
  ticker: 'NVDA',
  name: 'NVIDIA Corporation',
  exchange: 'NASDAQ',
  sector: 'Technology',
};

/** 60 barras diarias ascendentes; la última coincide con el fixture. */
function buildPrices() {
  const prices = [];
  const start = Date.UTC(2026, 9, 9);
  for (let i = 0; i < 59; i += 1) {
    const close = 120 + i * 0.4;
    prices.push({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      open: close - 0.5,
      high: close + 1,
      low: close - 1,
      close,
      volume: 40_000_000 + i * 1000,
    });
  }
  prices.push({
    date: '2026-12-07', open: 142.5, high: 144.8, low: 141.9, close: 143.9, volume: 48_200_000,
  });
  return prices;
}

async function seedAuth(page: Page): Promise<void> {
  await page.addInitScript(
    ([user, token]) => {
      localStorage.setItem('access_token', token as string);
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }),
      );
    },
    [USER, 'fake-e2e-token'],
  );
  await page.route('**/auth/me', (route) => route.fulfill({ json: USER }));
}

interface Handle {
  /** Lo que devuelve `/snapshot`; `null` → 500. */
  snapshot: Snapshot | null;
  /** Mientras no sea `null`, `/snapshot` espera a que se resuelva. */
  gate: Promise<void> | null;
}

function isApiCall(resourceType: string): boolean {
  return resourceType === 'xhr' || resourceType === 'fetch';
}

async function mockApi(page: Page, snapshot: Snapshot | null): Promise<Handle> {
  const handle: Handle = { snapshot, gate: null };

  await page.route('**/alerts**', (route) => {
    const req = route.request();
    if (!isApiCall(req.resourceType())) return route.fallback();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/alerts/fields')) return route.fulfill({ json: [] });
    if (path.endsWith('/events/unread-count')) return route.fulfill({ json: { count: 0 } });
    if (path.endsWith('/alerts/events')) {
      return route.fulfill({ json: { items: [], total: 0, limit: 10, offset: 0 } });
    }
    return route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } });
  });

  await page.route('**/symbols/**', async (route) => {
    const req = route.request();
    if (!isApiCall(req.resourceType())) return route.fallback();
    const url = new URL(req.url());
    if (url.pathname.endsWith('/symbols/search')) {
      return route.fulfill({ json: [SEARCH_RESULT] });
    }
    if (url.pathname.endsWith(`/symbols/${SYMBOL_ID}/snapshot`)) {
      if (handle.gate) await handle.gate;
      if (handle.snapshot === null) {
        return route.fulfill({ status: 500, json: { detail: 'boom' } });
      }
      return route.fulfill({ json: handle.snapshot });
    }
    if (url.pathname.endsWith(`/symbols/${SYMBOL_ID}/prices`)) {
      return route.fulfill({
        json: {
          symbol_id: SYMBOL_ID,
          ticker: 'NVDA',
          name: 'NVIDIA Corporation',
          exchange: 'NASDAQ',
          sector: 'Technology',
          period: url.searchParams.get('period') ?? '',
          prices: buildPrices(),
        },
      });
    }
    return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
  });

  return handle;
}

async function openFromSearch(page: Page): Promise<Locator> {
  await page.goto('/dashboard/alerts');
  await page.locator('.search-input').fill('NVDA');
  await page.locator('.search-result').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openWith(page: Page, overrides: Snapshot = {}): Promise<Locator> {
  await seedAuth(page);
  await mockApi(page, { ...SNAPSHOT, ...overrides });
  const dialog = await openFromSearch(page);
  await expect(dialog.getByTestId('symbol-indicator-panels')).toBeVisible();
  return dialog;
}

/** Etiqueta y valor de una fila, por el id del catálogo (`rowId`). */
function row(dialog: Locator, id: string) {
  const root = dialog.locator(`[data-testid="symbol-panel-row"][data-row="${id}"]`);
  return {
    root,
    label: root.getByTestId('row-label'),
    value: root.getByTestId('row-value'),
  };
}

/** El color computado de `el` es el del token CSS `--c-<token>`. */
async function expectTokenColor(el: Locator, token: 'pos' | 'neg' | 'text'): Promise<void> {
  const [actual, expected] = await el.evaluate((node, t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(--c-${t})`;
    document.body.appendChild(probe);
    const out = [getComputedStyle(node).color, getComputedStyle(probe).color];
    probe.remove();
    return out;
  }, token);
  expect(actual).toBe(expected);
}

test.use({ viewport: { width: 1440, height: 1100 } });

test('catálogo (O13): ocho paneles, sin ids repetidos y con todos los campos de la issue', () => {
  expect(SYMBOL_PANELS.map((p) => p.title)).toEqual(PANEL_TITLES);

  const ids = ALL_ROWS.map(rowId);
  expect(new Set(ids).size).toBe(ids.length);

  const used = new Set<string>(ALL_ROWS.flatMap(rowFields));
  expect(REQUIRED_FIELDS.filter((field) => !used.has(field))).toEqual([]);

  // Todo campo del catálogo existe en el contrato del backend…
  const known = new Set(Object.keys(SCHEMA.properties));
  expect([...used].filter((field) => !known.has(field))).toEqual([]);
  // …y el fixture del spec lo trae (así ninguna fila se prueba en vacío)
  expect([...used].filter((field) => !(field in SNAPSHOT))).toEqual([]);
  expect(Object.keys(SNAPSHOT).filter((key) => !known.has(key))).toEqual([]);
});

test('los ocho títulos y cada fila del catálogo con su etiqueta (O13)', async ({ page }) => {
  const dialog = await openWith(page);
  const panels = dialog.getByTestId('symbol-indicator-panels');

  await expect(panels.getByTestId('symbol-panel')).toHaveCount(8);
  await expect(panels.getByTestId('symbol-panel-title')).toHaveText(PANEL_TITLES);
  await expect(panels.getByTestId('symbol-panel-row')).toHaveCount(ALL_ROWS.length);

  for (const panel of SYMBOL_PANELS) {
    const card = panels.locator(`[data-testid="symbol-panel"][data-panel="${panel.id}"]`);
    await expect(card.getByTestId('symbol-panel-title')).toHaveText(panel.title);
    // Las filas del panel, en el orden del catálogo
    await expect(card.getByTestId('row-label')).toHaveText(panel.rows.map((r) => r.label));
    for (const r of panel.rows) {
      const cell = row(card, rowId(r));
      await expect(cell.label).toHaveText(r.label);
      await expect(cell.value).toBeVisible();
      await expect(cell.value).not.toHaveText('');
    }
  }

  // Con el fixture completo no queda ningún hueco, salvo el deal (que es «No»)
  await expect(panels).not.toContainText('NaN');
  await expect(panels).not.toContainText('undefined');
  await expect(panels).not.toContainText('—');

  // Cuatro columnas en escritorio
  const columns = await panels.evaluate(
    (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
  );
  expect(columns).toBe(4);

  if (process.env.SYMBOL_PANELS_SCREENSHOT) {
    await page.waitForTimeout(800); // animación del área de recharts
    // El cuerpo del modal tiene scroll interno: se captura el modal entero
    await page.setViewportSize({ width: 1440, height: 2400 });
    await dialog.screenshot({ path: process.env.SYMBOL_PANELS_SCREENSHOT });
  }
});

test('un texto exacto por formato y unidad (O14)', async ({ page }) => {
  const dialog = await openWith(page);
  const value = (id: string) => row(dialog, id).value;

  // PORCENTAJE DESDE FRACCIÓN — fundamentals.gross_margin = 0.37 (fracción) → ×100
  await expect(value('gross_margin')).toHaveText('37.00%');
  // fundamentals.dividend_yield = 0.0003 (fracción) → 0.03 %
  await expect(value('dividend_yield')).toHaveText('0.03%');
  // fundamentals.free_cash_flow_yield_ttm = 0.0217 (fracción)
  await expect(value('free_cash_flow_yield_ttm')).toHaveText('2.17%');
  // fundamentals.roe = 0.914 (fracción)
  await expect(value('roe')).toHaveText('91.40%');
  // trend.retracement = −0.21 (fracción, negativa) → −21 %
  await expect(value('retracement')).toHaveText('-21.00%');
  // earnings: last_eps_surprise_pct = 0.04 (fracción) → +4 %, con signo y en verde
  await expect(value('last_eps_surprise_pct')).toHaveText('+4.00%');
  await expectTokenColor(value('last_eps_surprise_pct'), 'pos');
  // fundamentals.revenue_growth_12m = 0.25 (fracción), con signo y en verde
  await expect(value('revenue_growth_12m')).toHaveText('+25.00%');
  await expectTokenColor(value('revenue_growth_12m'), 'pos');
  await expect(value('earnings_growth_12m')).toHaveText('+41.00%');

  // PORCENTAJE DIRECTO — symbol_performance.return_1m = −7.8 (ya en %) → no se multiplica
  await expect(value('return_1m')).toHaveText('-7.80%');
  await expectTokenColor(value('return_1m'), 'neg');
  // symbol_performance.return_12m = 61.5 (ya en %)
  await expect(value('return_12m')).toHaveText('+61.50%');
  await expectTokenColor(value('return_12m'), 'pos');
  // symbol_performance.volatility_252d = 53.6 (ya en %), sin signo ni color
  await expect(value('volatility_252d')).toHaveText('53.60%');
  await expectTokenColor(value('volatility_252d'), 'text');
  // technical: implied_vol = 38.8 (ya en %)
  await expect(value('implied_vol')).toHaveText('38.80%');
  // ade.cycle_retracement_pct = −2.8 y ade.off_high_52w_pct = −30.6 (ya en %)
  await expect(value('cycle_retracement_pct')).toHaveText('-2.80%');
  await expect(value('off_high_52w_pct')).toHaveText('-30.60%');

  // PUNTOS PORCENTUALES — derivado de dos fracciones: (0.41 − 0.25) × 100
  await expect(value('eps_minus_revenue_12m')).toHaveText('+16.0 pp');
  await expectTokenColor(value('eps_minus_revenue_12m'), 'pos');

  // MÚLTIPLO — fundamentals.pe_ratio = 32.5 (veces)
  await expect(value('pe_ratio')).toHaveText('32.50x');

  // MONEDA — trend.new_high_low = 152.89: un PRECIO en USD por acción, no un booleano
  await expect(row(dialog, 'new_high_low').label).toHaveText('Nivel de nuevo máx./mín.');
  await expect(value('new_high_low')).toHaveText('$152.89');
  // fundamentals.eps_trailing = 4.43 (USD por acción)
  await expect(value('eps_trailing')).toHaveText('$4.43');
  // fundamentals.market_cap = 3.5e12 (USD absolutos) + categoría `mega`
  await expect(value('market_cap')).toHaveText('$3.50T · Mega Cap');

  // ENTERO — ade.days_in_cycle = 87 (sesiones)
  await expect(value('days_in_cycle')).toHaveText('87');
  await expect(value('n_trades')).toHaveText('14');

  // DECIMAL SIN UNIDAD — ade.fss = 71.3 (0–100); runways 0–1
  await expect(value('fss')).toHaveText('71.30');
  await expect(value('trend_runway')).toHaveText('0.620');
  // symbol_performance.liquidity_usd_m = 6912.34 (millones de USD)
  await expect(value('liquidity_usd_m')).toHaveText('6,912.3');
  // ade.slope_logreg_90d = 0.0019 (pendiente log por sesión): 4 decimales
  await expect(value('slope_logreg_90d')).toHaveText('0.0019');

  // BOOLEANO — ade.in_bull_cycle = true, ade.atr_spike = false
  await expect(value('in_bull_cycle')).toHaveText('Sí');
  await expect(value('atr_spike')).toHaveText('No');

  // FECHA — last_earnings_date = "2026-11-19" (día calendario, sin zona)
  await expect(value('last_earnings_date')).toHaveText('Nov 19, 2026');

  // ENUMERACIONES — trade_dir = 1 → Long; pf_verdict y cycle_class de lista cerrada
  await expect(value('in_trade')).toHaveText('Long');
  await expect(value('pf_verdict')).toHaveText('Aprobado');
  await expect(value('cycle_class')).toHaveText('Mixta');

  // RATING y NOTICIAS — badges compartidos
  await expect(value('rating')).toHaveText('+2');
  await expect(value('entry_rating')).toHaveText('+3');
  await expect(value('news_level').getByTestId('news-level-badge')).toHaveAttribute(
    'data-news-level',
    'alcista',
  );
  await expect(value('news_score')).toHaveText('+42');
  await expectTokenColor(value('news_score'), 'pos');
  await expect(value('news_events_7d')).toHaveText('resultados · analistas');
});

test('null → «—», sin NaN ni ceros falsos; derivado sin uno de sus campos (O14)', async ({
  page,
}) => {
  const dialog = await openWith(page, {
    // Rating negativo: los tres Runway llegan `null` (no hay recorrido que medir)
    rating: -2,
    price_runway: null,
    time_runway: null,
    trend_runway: null,
    gross_margin: null, // fracción ausente
    return_1m: null, // porcentaje ausente
    pe_ratio: null, // múltiplo ausente
    new_high_low: null, // moneda ausente
    days_in_cycle: null, // entero ausente
    in_bull_cycle: null, // booleano ausente
    last_earnings_date: null, // fecha ausente
    pf_verdict: null, // enumeración ausente
    market_cap: null,
    market_cap_category: null,
    in_trade: null,
    trade_dir: null,
    news_events_7d: [],
    news_top_title: null,
    news_top_url: null,
    revenue_growth_12m: null, // al derivado le falta el sustraendo
    return_3m: '-0.0010', // redondea a cero: sin signo ni color
  });

  for (const id of [
    'price_runway', 'time_runway', 'trend_runway', 'gross_margin', 'return_1m', 'pe_ratio',
    'new_high_low', 'days_in_cycle', 'in_bull_cycle', 'last_earnings_date', 'pf_verdict',
    'market_cap', 'in_trade', 'news_events_7d', 'news_top_title', 'revenue_growth_12m',
    'eps_minus_revenue_12m',
  ]) {
    await expect(row(dialog, id).value).toHaveText('—');
  }
  await expect(row(dialog, 'rating').value).toHaveText('-2');
  await expect(row(dialog, 'return_3m').value).toHaveText('0.00%');
  await expectTokenColor(row(dialog, 'return_3m').value, 'text');
  // El otro operando del derivado sigue pintándose
  await expect(row(dialog, 'earnings_growth_12m').value).toHaveText('+41.00%');
  await expect(dialog.getByTestId('symbol-indicator-panels')).not.toContainText('NaN');
});

test('trade: Short, sin trade y valores de lista desconocidos (crudos)', async ({ page }) => {
  const dialog = await openWith(page, {
    in_trade: true,
    trade_dir: -1, // −1 = Short
    pf_verdict: 'algo_nuevo', // fuera del mapa → se muestra crudo
    cycle_class: 'no_trades',
    market_cap: '850000000.00', // 850 M USD
    market_cap_category: 'small',
    earnings_growth_12m: '-0.1000', // fracción negativa → rojo
    revenue_growth_12m: '0.0550',
  });
  await expect(row(dialog, 'in_trade').value).toHaveText('Short');
  await expect(row(dialog, 'pf_verdict').value).toHaveText('algo_nuevo');
  await expect(row(dialog, 'cycle_class').value).toHaveText('Sin trades');
  await expect(row(dialog, 'market_cap').value).toHaveText('$850.00M · Small Cap');
  await expect(row(dialog, 'earnings_growth_12m').value).toHaveText('-10.00%');
  await expectTokenColor(row(dialog, 'earnings_growth_12m').value, 'neg');
  // (−0.10 − 0.055) × 100 = −15.5 pp
  await expect(row(dialog, 'eps_minus_revenue_12m').value).toHaveText('-15.5 pp');
  await expectTokenColor(row(dialog, 'eps_minus_revenue_12m').value, 'neg');
});

test('fuera de trade: «No» (trade_dir = 0)', async ({ page }) => {
  const dialog = await openWith(page, { in_trade: false, trade_dir: 0 });
  await expect(row(dialog, 'in_trade').value).toHaveText('No');
});

test('deal pendiente → DealBadge; sin deal → «No»; nota principal enlazada (O16)', async ({
  page,
}) => {
  const dialog = await openWith(page, {
    pending_deal: true,
    deal_status: 'announced',
    deal_acquirer: 'Acme Corp',
    deal_payment_type: 'cash',
    deal_price: '150.0000',
    deal_exchange_ratio: null,
    deal_announced_date: '2026-11-30',
  });

  const deal = row(dialog, 'pending_deal');
  await expect(deal.label).toHaveText('Deal de M&A');
  const badge = deal.value.getByTestId('deal-badge');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('En adquisición');
  await expect(badge).toHaveAttribute('data-deal-status', 'announced');
  await expect(badge).toHaveAttribute('title', /Comprador: Acme Corp/);
  await expect(badge).toHaveAttribute('title', /Pago: efectivo/);
  await expect(badge).toHaveAttribute('title', /Precio ofrecido: \$150\.00/);
  await expect(badge).toHaveAttribute('title', /Anunciada: Nov 30, 2026/);

  // Nota principal: enlace a pestaña nueva, sin `window.opener`
  const link = row(dialog, 'news_top_title').value.getByRole('link');
  await expect(link).toHaveText('Nvidia supera las expectativas del trimestre');
  await expect(link).toHaveAttribute('href', 'https://example.com/nvda');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
});

test('sin deal pendiente la fila dice «No» y no hay badge (O16)', async ({ page }) => {
  const dialog = await openWith(page); // el fixture trae pending_deal = false
  const deal = row(dialog, 'pending_deal');
  await expect(deal.value).toHaveText('No');
  await expect(dialog.getByTestId('symbol-indicator-panels').getByTestId('deal-badge')).toHaveCount(0);
});

test('símbolo sin ningún deal (pending_deal null) también dice «No» (O16)', async ({ page }) => {
  const dialog = await openWith(page, { pending_deal: null });
  await expect(row(dialog, 'pending_deal').value).toHaveText('No');
});

test('cargando: esqueleto de ocho paneles; con el snapshot llegan las filas', async ({ page }) => {
  await seedAuth(page);
  const handle = await mockApi(page, SNAPSHOT);
  let release: () => void = () => {};
  handle.gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const dialog = await openFromSearch(page);
  const skeleton = dialog.getByTestId('symbol-panels-skeleton');
  await expect(skeleton).toBeVisible();
  await expect(skeleton.getByTestId('symbol-panel-skeleton')).toHaveCount(8);
  await expect(dialog.getByTestId('symbol-panel-row')).toHaveCount(0);

  handle.gate = null;
  release();
  await expect(dialog.getByTestId('symbol-indicator-panels')).toBeVisible();
  await expect(dialog.getByTestId('symbol-panels-skeleton')).toHaveCount(0);
  await expect(dialog.getByTestId('symbol-panel-row')).toHaveCount(ALL_ROWS.length);
});

test('snapshot 500: un solo aviso (el de la HU2), ningún panel', async ({ page }) => {
  await seedAuth(page);
  await mockApi(page, null);
  const dialog = await openFromSearch(page);

  await expect(dialog.getByTestId('symbol-snapshot-error')).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: 'Reintentar' })).toHaveCount(1);
  await expect(dialog.getByTestId('symbol-indicator-panels')).toHaveCount(0);
  await expect(dialog.getByTestId('symbol-panels-skeleton')).toHaveCount(0);
  await expect(dialog.getByTestId('symbol-panel')).toHaveCount(0);
});

test.describe('móvil (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('una columna y nada desborda horizontalmente (O17)', async ({ page }) => {
    // El peor caso de ancho: deal con badge y una nota de título largo
    const dialog = await openWith(page, {
      pending_deal: true,
      deal_status: 'announced',
      deal_acquirer: 'Acme Corp',
      news_top_title:
        'Nvidia supera las expectativas del trimestre y eleva su previsión de ingresos para el próximo año fiscal',
    });
    const panels = dialog.getByTestId('symbol-indicator-panels');
    await expect(panels.getByTestId('symbol-panel')).toHaveCount(8);

    const columns = await panels.evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
    );
    expect(columns).toBe(1);

    // Los ocho paneles apilados: misma x, cada uno debajo del anterior
    const boxes = await panels.getByTestId('symbol-panel').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top };
      }),
    );
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].left).toBe(boxes[0].left);
      expect(boxes[i].top).toBeGreaterThan(boxes[i - 1].top);
    }
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(390);
    }

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Tampoco desborda el cuerpo del modal ni ninguna fila
    const inner = await panels.evaluate((el) => {
      const rows = [...el.querySelectorAll('[data-testid="symbol-panel-row"]')];
      return rows.filter((r) => r.scrollWidth > r.clientWidth).length;
    });
    expect(inner).toBe(0);

    if (process.env.SYMBOL_PANELS_SCREENSHOT_390) {
      await page.waitForTimeout(800);
      await page.setViewportSize({ width: 390, height: 4200 });
      await dialog.screenshot({ path: process.env.SYMBOL_PANELS_SCREENSHOT_390 });
    }
  });
});
