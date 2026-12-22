import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * E2E portfolios-backend#408 (HU7 de la épica #409) — moneda, precio local y
 * TRM en posiciones, screener y modal del símbolo. API mockeada por rutas.
 *
 *  - T5: una posición `.CL` muestra `COP`, el precio en pesos y la TRM en el
 *    tooltip; valor, costo y P&L siguen en dólares.
 *  - T6: la posición en dólares de la misma tabla pinta el texto de siempre.
 *  - T7: el screener y el modal muestran el código de moneda del `.CL`; la
 *    capitalización sigue en dólares.
 *  - T8: una respuesta sin `currency` / `price_local` / `fx_rate` carga y pinta
 *    como antes (backend sin desplegar).
 *  - El motivo nuevo `unsupported_currency` del rebalanceo se lee en texto, y
 *    un motivo desconocido no rompe el modal.
 */

function readFixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf-8')) as T;
}

type Json = Record<string, unknown>;

const PORTFOLIO_ID = '40800000-0000-0000-0000-000000000408';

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

const PORTFOLIO = {
  portfolio_id: PORTFOLIO_ID,
  user_id: USER.user_id,
  name: 'Colombia + US',
  description: null,
  portfolio_type: 'model',
  currency: 'USD',
  initial_cash: 100000,
  is_default: false,
  is_public: false,
  weighting_method: 'equal',
  screener_filters: null,
  last_rebalance_date: null,
  analysis_start_date: null,
  created_at: '2026-01-02T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  is_owner: true,
  permission: 'owner',
  owner_email: USER.email,
};

/** Posición en dólares: su texto es la línea base (T6). */
const USD_POSITION: Json = {
  position_id: 'p-usd',
  symbol_id: 's-aapl',
  ticker: 'AAPL',
  name: 'Apple Inc.',
  sector: 'Technology',
  country: 'US',
  quantity: 10,
  average_cost: '180.5000',
  weight_pct: 40,
  entry_date: '2026-01-02',
  entry_rating: 2,
  current_price: '195.2500',
  current_value: '1952.50',
  unrealized_pnl: 147.5,
  unrealized_pnl_pct: 8.17,
  current_rating: 2,
  rating_changed: false,
  deal: null,
  currency: 'USD',
  price_local: null,
  fx_rate: null,
};

/** Posición en pesos: precio local 2.650 COP con TRM 3.445,69 (≈ 0,7691 USD). */
const COP_POSITION: Json = {
  position_id: 'p-cop',
  symbol_id: 's-ecopetrol',
  ticker: 'ECOPETROL.CL',
  name: 'Ecopetrol S.A.',
  sector: 'Energy',
  country: 'CO',
  quantity: 1000,
  average_cost: '0.7200',
  weight_pct: 60,
  entry_date: '2026-01-02',
  entry_rating: 1,
  current_price: '0.7691',
  current_value: '769.10',
  unrealized_pnl: 49.1,
  unrealized_pnl_pct: 6.82,
  current_rating: 1,
  rating_changed: false,
  deal: null,
  currency: 'COP',
  price_local: '2650.0000',
  fx_rate: '3445.690000',
};

/** Las dos posiciones tal como las mandaría un backend sin #406 (T8). */
function withoutCurrencyFields(p: Json): Json {
  const copy = { ...p };
  delete copy.currency;
  delete copy.price_local;
  delete copy.fx_rate;
  return copy;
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
  // SOLO /alerts/events/**: **/alerts/** interceptaría los módulos de Vite.
  await page.route('**/alerts/events/**', (route) => route.fulfill({ json: { count: 0 } }));
}

function isApiCall(resourceType: string): boolean {
  return resourceType === 'xhr' || resourceType === 'fetch';
}

async function mockPortfolioApi(page: Page, positions: Json[]): Promise<void> {
  await page.route('**/portfolios/**', async (route) => {
    const req = route.request();
    if (!isApiCall(req.resourceType())) return route.fallback();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/positions')) {
      return route.fulfill({
        json: { items: positions, total: positions.length, limit: 25, offset: 0 },
      });
    }
    if (path.endsWith('/performance/curve')) {
      return route.fulfill({
        json: {
          portfolio_id: PORTFOLIO_ID, benchmark: 'SPY', return_basis: 'total_return',
          base_mode: 'index_100', base: 100, benchmark_available: false,
          start_date: null, end_date: null, points: [],
        },
      });
    }
    if (path.includes('/events')) {
      return route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } });
    }
    if (path.endsWith(`/portfolios/${PORTFOLIO_ID}`)) {
      return route.fulfill({ json: PORTFOLIO });
    }
    if (path.endsWith('/portfolios/')) {
      return route.fulfill({ json: { items: [PORTFOLIO], total: 1, limit: 100, offset: 0 } });
    }
    return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
  });
}

async function openHoldings(page: Page): Promise<Locator> {
  await page.goto(`/dashboard/analysis/${PORTFOLIO_ID}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Holdings' }).click();
  const table = page.locator('table.tbl');
  await expect(table).toBeVisible({ timeout: 60_000 });
  return table;
}

/** Texto de cada celda de la fila del ticker. */
async function rowCells(table: Locator, ticker: string): Promise<string[]> {
  const row = table.locator('tbody tr', { hasText: ticker });
  await expect(row).toHaveCount(1);
  return (await row.locator('td').allInnerTexts()).map((t) => t.trim());
}

/** Texto de la fila en dólares en `f584ea6` (línea base, medida a mano). */
const USD_ROW_BASELINE = [
  'AAPL',
  'Apple Inc.',
  'Technology',
  '40.00%',
  '10.00',
  '$180.50',
  '$195.25',
  '$1,952.50',
  '+$147.50',
  '+8.17%',
];

test.describe('Moneda en posiciones, screener y modal (#408)', () => {
  test.describe.configure({ timeout: 120_000 });
  test.use({ viewport: { width: 1600, height: 1000 } });

  test.beforeEach(async ({ page }) => {
    await seedAuth(page);
  });

  test('T5: la posición .CL muestra COP, el precio en pesos y la TRM en el tooltip', async ({
    page,
  }) => {
    await mockPortfolioApi(page, [USD_POSITION, COP_POSITION]);
    const table = await openHoldings(page);

    const row = table.locator('tbody tr', { hasText: 'ECOPETROL.CL' });
    const price = row.getByTestId('position-price-local');
    await expect(price).toHaveText('COP 2.650');
    const tooltip = await price.getAttribute('title');
    expect(tooltip).toContain('TRM 3.445,69');

    // Valor, costo y P&L siguen en dólares.
    const cells = await rowCells(table, 'ECOPETROL.CL');
    expect(cells[5]).toBe('$0.72');
    expect(cells[7]).toBe('$769.10');
    expect(cells[8]).toBe('+$49.10');

    // Captura para la revisión del PR: SHOTS_DIR=<carpeta> npx playwright test …
    const shot = process.env.SHOTS_DIR;
    if (shot) await table.screenshot({ path: `${shot}/positions-cl.png` });
  });

  test('T6: la posición en dólares conserva el texto de la línea base', async ({ page }) => {
    await mockPortfolioApi(page, [USD_POSITION, COP_POSITION]);
    const table = await openHoldings(page);

    const cells = await rowCells(table, 'AAPL');
    expect(cells.slice(0, USD_ROW_BASELINE.length)).toEqual(USD_ROW_BASELINE);
    const row = table.locator('tbody tr', { hasText: 'AAPL' });
    await expect(row.getByTestId('position-price-local')).toHaveCount(0);
    await expect(row.locator('[title*="TRM"]')).toHaveCount(0);
  });

  test('T8: sin los campos nuevos la página carga y pinta como antes', async ({ page }) => {
    await mockPortfolioApi(page, [
      withoutCurrencyFields(USD_POSITION),
      withoutCurrencyFields(COP_POSITION),
    ]);
    const table = await openHoldings(page);

    const usd = await rowCells(table, 'AAPL');
    expect(usd.slice(0, USD_ROW_BASELINE.length)).toEqual(USD_ROW_BASELINE);
    // Sin `currency`, la posición .CL se trata como dólar: precio en dólares.
    const cl = await rowCells(table, 'ECOPETROL.CL');
    expect(cl[6]).toBe('$0.77');
    await expect(table.getByTestId('position-price-local')).toHaveCount(0);
    await expect(table).not.toContainText(/COP \d/);
    await expect(table.locator('[title*="TRM"]')).toHaveCount(0);
  });

  test('T7: el screener marca la fila .CL con COP y su precio en pesos', async ({ page }) => {
    const stock = (o: Json): Json => ({
      symbol_id: 'sc-x', ticker: 'XXX', name: 'X Corp', country: 'US', exchange: 'NASDAQ',
      sector: 'Technology', rating: 2, return_1m: 1, return_3m: 2, return_12m: 3,
      pe_ratio: 20, dividend_yield: null, liquidity_usd_m: 10, pending_deal: null,
      open: '195.0000', high: '196.0000', low: '194.0000', close: '195.2500', volume: 1000000,
      currency: 'USD',
      ...o,
    });
    const results = [
      stock({ symbol_id: 'sc-aapl', ticker: 'AAPL', name: 'Apple Inc.' }),
      stock({
        symbol_id: 'sc-ecop', ticker: 'ECOPETROL.CL', name: 'Ecopetrol S.A.', country: 'CO',
        exchange: 'BVC', sector: 'Energy', currency: 'COP',
        open: '2600.0000', high: '2680.0000', low: '2590.0000', close: '2650.0000',
      }),
    ];
    await page.route('**/screener/options*', (route) =>
      route.fulfill({ json: { countries: ['US', 'CO'], exchanges: ['NASDAQ', 'BVC'], sectors: ['Energy'] } }),
    );
    await page.route('**/screener/presets/**', (route) =>
      route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } }),
    );
    await page.route('**/screener/', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      return route.fulfill({ json: { results, total_count: 2, limit: 50, offset: 0 } });
    });

    await page.goto('/dashboard/screening', { waitUntil: 'domcontentloaded' });
    const clRow = page.locator('tbody tr', { hasText: 'ECOPETROL.CL' });
    await expect(clRow).toBeVisible({ timeout: 60_000 });
    // Vista por defecto (sin columnas de precio): la marca de moneda va en el ticker.
    await expect(clRow.getByTestId('currency-badge')).toHaveText('COP');
    const usdRow = page.locator('tbody tr', { hasText: 'AAPL' });
    await expect(usdRow.getByTestId('currency-badge')).toHaveCount(0);
    // Liquidez (USD) intacta en las dos filas.
    await expect(clRow).toContainText('10.0M');

    await page.getByRole('button', { name: 'Prices', exact: true }).click();
    await expect(clRow).toContainText('COP 2.650');
    await expect(clRow).toContainText('COP 2.600');
    // La fila en dólares sigue con el número de siempre.
    await expect(usdRow).toContainText('195.25');
    await expect(usdRow).not.toContainText('USD');
    await expect(usdRow).not.toContainText('$');
  });

  test('moneda del reporte: en el screener, EPS / FCF de un .CL van sin «$» ni «COP»; la fila USD igual', async ({
    page,
  }) => {
    const stock = (o: Json): Json => ({
      symbol_id: 'sc-x', ticker: 'XXX', name: 'X Corp', country: 'US', exchange: 'NASDAQ',
      sector: 'Technology', rating: 2, pe_ratio: 20, currency: 'USD',
      eps_trailing: '6.4200', free_cash_flow_per_share: '7.1000', free_cash_flow_ttm: '108000000000.00',
      ...o,
    });
    const results = [
      stock({ symbol_id: 'sc-aapl', ticker: 'AAPL', name: 'Apple Inc.' }),
      // BHI.CL: cotiza en pesos pero reporta en dólares — la moneda del reporte
      // no viene en la API, así que las cifras van sin símbolo.
      stock({
        symbol_id: 'sc-bhi', ticker: 'BHI.CL', name: 'BHI S.A.', country: 'CO', exchange: 'BVC',
        sector: 'Financials', currency: 'COP',
        eps_trailing: '0.3100', free_cash_flow_per_share: '0.2500', free_cash_flow_ttm: '1250000000.00',
      }),
    ];
    await page.route('**/screener/options*', (route) =>
      route.fulfill({ json: { countries: ['US', 'CO'], exchanges: ['NASDAQ', 'BVC'], sectors: ['Financials'] } }),
    );
    await page.route('**/screener/presets/**', (route) =>
      route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } }),
    );
    await page.route('**/screener/', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      return route.fulfill({ json: { results, total_count: 2, limit: 50, offset: 0 } });
    });

    await page.goto('/dashboard/screening', { waitUntil: 'domcontentloaded' });
    const clRow = page.locator('tbody tr', { hasText: 'BHI.CL' });
    await expect(clRow).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Fundamentals', exact: true }).click();

    const headers = (await page.locator('table thead th').allInnerTexts()).map((t) => t.trim());
    // Las cabeceras van en mayúsculas por CSS: se comparan sin distinguir.
    const col = (label: string) => headers.findIndex((h) => h.toUpperCase() === label.toUpperCase());
    const cell = async (row: Locator, label: string) =>
      (await row.locator('td').nth(col(label)).innerText()).trim();

    expect(await cell(clRow, 'EPS')).toBe('0.31');
    expect(await cell(clRow, 'FCF / Share')).toBe('0.25');
    expect(await cell(clRow, 'FCF (TTM)')).toBe('1.25B');

    const usdRow = page.locator('tbody tr', { hasText: 'AAPL' });
    expect(await cell(usdRow, 'EPS')).toBe('6.42');
    expect(await cell(usdRow, 'FCF / Share')).toBe('7.10');
    expect(await cell(usdRow, 'FCF (TTM)')).toBe('$108.00B');
  });

  test('moneda del reporte: en el modal, EPS y FCF por acción de un .CL van sin «$» ni «COP»', async ({
    page,
  }) => {
    const base = readFixture<Json>('symbol-snapshot-panels.json');
    const symbolId = base.symbol_id as string;
    const snapshot: Json = {
      ...base, ticker: 'BHI.CL', name: 'BHI S.A.', exchange: 'BVC', country: 'CO',
      currency: 'COP', close: '450.0000', prev_close: '445.0000',
      eps_trailing: '0.3100', free_cash_flow_per_share: '0.2500',
    };
    await page.route('**/symbols/**', (route) => {
      const req = route.request();
      if (!isApiCall(req.resourceType())) return route.fallback();
      const url = new URL(req.url());
      if (url.pathname.endsWith('/symbols/search')) {
        return route.fulfill({
          json: [{ symbol_id: symbolId, ticker: 'BHI.CL', name: 'BHI S.A.', exchange: 'BVC', sector: 'Financials' }],
        });
      }
      if (url.pathname.endsWith(`/symbols/${symbolId}/snapshot`)) return route.fulfill({ json: snapshot });
      if (url.pathname.endsWith(`/symbols/${symbolId}/prices`)) {
        return route.fulfill({
          json: {
            symbol_id: symbolId, ticker: 'BHI.CL', name: 'BHI S.A.', exchange: 'BVC', sector: 'Financials',
            period: url.searchParams.get('period') ?? '',
            prices: [{ date: '2026-12-18', open: 445, high: 452, low: 440, close: 450, volume: 1000 }],
          },
        });
      }
      return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
    });
    await page.route('**/alerts**', (route) => {
      const req = route.request();
      if (!isApiCall(req.resourceType())) return route.fallback();
      const path = new URL(req.url()).pathname;
      if (path.endsWith('/events/unread-count')) return route.fulfill({ json: { count: 0 } });
      if (path.endsWith('/alerts/fields')) return route.fulfill({ json: [] });
      return route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } });
    });

    await page.goto('/dashboard/alerts');
    await page.locator('.search-input').fill('BHI');
    await page.locator('.search-result').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('symbol-indicator-panels')).toBeVisible();
    const value = (id: string) =>
      dialog.locator(`[data-testid="symbol-panel-row"][data-row="${id}"]`).getByTestId('row-value');
    await expect(dialog.getByTestId('symbol-price')).toHaveText('COP 450');
    await expect(value('eps_trailing')).toHaveText('0.31');
    await expect(value('free_cash_flow_per_share')).toHaveText('0.25');
  });

  test('T7: el modal del símbolo .CL pinta el precio en pesos y la capitalización en dólares', async ({
    page,
  }) => {
    const base = readFixture<Json>('symbol-snapshot-panels.json');
    const symbolId = base.symbol_id as string;
    const snapshot: Json = {
      ...base,
      ticker: 'ECOPETROL.CL',
      name: 'Ecopetrol S.A.',
      exchange: 'BVC',
      sector: 'Energy',
      country: 'CO',
      currency: 'COP',
      close: '2650.0000',
      prev_close: '2600.0000',
      entry_price: '2400.0000',
      market_cap: '25000000000.00',
      market_cap_category: 'large',
    };
    await page.route('**/symbols/**', (route) => {
      const req = route.request();
      if (!isApiCall(req.resourceType())) return route.fallback();
      const url = new URL(req.url());
      if (url.pathname.endsWith('/symbols/search')) {
        return route.fulfill({
          json: [{ symbol_id: symbolId, ticker: 'ECOPETROL.CL', name: 'Ecopetrol S.A.', exchange: 'BVC', sector: 'Energy' }],
        });
      }
      if (url.pathname.endsWith(`/symbols/${symbolId}/snapshot`)) {
        return route.fulfill({ json: snapshot });
      }
      if (url.pathname.endsWith(`/symbols/${symbolId}/prices`)) {
        return route.fulfill({
          json: {
            symbol_id: symbolId, ticker: 'ECOPETROL.CL', name: 'Ecopetrol S.A.', exchange: 'BVC',
            sector: 'Energy', period: url.searchParams.get('period') ?? '',
            prices: [
              { date: '2026-12-17', open: 2580, high: 2620, low: 2570, close: 2600, volume: 1000000 },
              { date: '2026-12-18', open: 2600, high: 2680, low: 2590, close: 2650, volume: 1200000 },
            ],
          },
        });
      }
      return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
    });
    await page.route('**/alerts**', (route) => {
      const req = route.request();
      if (!isApiCall(req.resourceType())) return route.fallback();
      const path = new URL(req.url()).pathname;
      if (path.endsWith('/events/unread-count')) return route.fulfill({ json: { count: 0 } });
      if (path.endsWith('/alerts/fields')) return route.fulfill({ json: [] });
      return route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } });
    });

    await page.goto('/dashboard/alerts');
    await page.locator('.search-input').fill('ECOPETROL');
    await page.locator('.search-result').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await expect(dialog.getByTestId('symbol-price')).toHaveText('COP 2.650');
    await expect(dialog.getByTestId('symbol-chart-stats')).toContainText('COP 2.600');
    await expect(dialog.getByTestId('symbol-indicator-panels')).toBeVisible();
    const value = (id: string) =>
      dialog.locator(`[data-testid="symbol-panel-row"][data-row="${id}"]`).getByTestId('row-value');
    await expect(value('entry_price')).toHaveText('COP 2.400');
    // Capitalización siempre en dólares.
    await expect(value('market_cap')).toHaveText(/^\$25\.00B/);

    const shot = process.env.SHOTS_DIR;
    if (shot) await dialog.screenshot({ path: `${shot}/symbol-modal-cl.png` });
  });

  test('rebalanceo: el motivo unsupported_currency se lee en texto y uno desconocido no rompe', async ({
    page,
  }) => {
    const preview = {
      portfolio_id: PORTFOLIO_ID,
      as_of: '2026-12-18',
      weighting_method: 'equal',
      total_value: '100000.00',
      cash_before: '100000.00',
      cash_after: '99230.90',
      turnover_pct: '1.00',
      pre_state: { totals: { total_value: 100000, cash: 100000, invested: 0 }, holdings: [], sector_breakdown: [] },
      diff: [
        {
          symbol_id: 'sym-ECOP', ticker: 'ECOPETROL.CL', action: 'entry',
          quantity_before: 0, quantity_after: 1000, delta: 1000,
          price: '0.7691', amount: '769.10', rating: 1,
          currency: 'COP', price_local: '2650.0000', fx_rate: '3445.690000',
        },
        {
          symbol_id: 'sym-AAPL', ticker: 'AAPL', action: 'entry',
          quantity_before: 0, quantity_after: 1, delta: 1,
          price: '195.25', amount: '195.25', rating: 2,
          currency: 'USD', price_local: null, fx_rate: null,
        },
      ],
      orders: [],
      diff_summary: {
        exits: 0, entries: 2, increases: 0, reductions: 0, unchanged: 0,
        turnover_pct: 1, skipped: [], warnings: [],
      },
      spec_used: { version: 2, filters: {}, ranking: null },
      skipped: [
        { ticker: 'PFBCOLOM.CL', reason: 'unsupported_currency' },
        { ticker: 'NEWCO', reason: 'some_future_reason' },
      ],
      warnings: [],
    };
    await page.route('**/screener/options*', (route) =>
      route.fulfill({ json: { countries: ['US'], exchanges: ['NASDAQ'], sectors: ['Technology'] } }),
    );
    await page.route('**/screener/presets/**', (route) =>
      route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } }),
    );
    await page.route('**/screener/', (route) =>
      route.fulfill({
        json: {
          results: [{ symbol_id: 'sym-AAPL', ticker: 'AAPL', name: 'Apple Inc.', country: 'US', exchange: 'NASDAQ', sector: 'Technology', rating: 2 }],
          total_count: 1, limit: 50, offset: 0,
        },
      }),
    );
    await page.route('**/portfolios/**', async (route) => {
      const req = route.request();
      if (!isApiCall(req.resourceType())) return route.fallback();
      const path = new URL(req.url()).pathname;
      if (path.endsWith('/rebalance/preview') && req.method() === 'POST') {
        return route.fulfill({ json: preview });
      }
      if (path.endsWith('/shared-with-me')) {
        return route.fulfill({ json: { items: [], total: 0, limit: 100, offset: 0 } });
      }
      if (path.endsWith(`/portfolios/${PORTFOLIO_ID}`)) return route.fulfill({ json: PORTFOLIO });
      if (path.endsWith('/portfolios/')) {
        return route.fulfill({ json: { items: [PORTFOLIO], total: 1, limit: 100, offset: 0 } });
      }
      return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
    });

    await page.goto('/dashboard/screening');
    const openBtn = page.getByRole('button', { name: 'Rebalance Portfolio' });
    await expect(openBtn).toBeEnabled({ timeout: 60_000 });
    await openBtn.click();
    await page.locator('#rebalance-target').selectOption(PORTFOLIO_ID);
    await page.getByRole('button', { name: 'Preview Rebalance' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('2 stocks were skipped')).toBeVisible();
    await expect(dialog.getByText('PFBCOLOM.CL')).toBeVisible();
    await expect(dialog.locator('li', { hasText: 'PFBCOLOM.CL' })).toContainText(
      'currency not enabled for portfolios',
    );
    await expect(dialog.locator('li', { hasText: 'NEWCO' })).toContainText('some_future_reason');

    // La fila .CL del diff muestra el precio local y la TRM; el importe en dólares.
    const clRow = dialog.locator('tbody tr', { hasText: 'ECOPETROL.CL' });
    const price = clRow.getByTestId('position-price-local');
    await expect(price).toHaveText('COP 2.650');
    expect(await price.getAttribute('title')).toContain('TRM 3.445,69');
    await expect(clRow).toContainText('$769.10');
    const usdRow = dialog.locator('tbody tr', { hasText: 'AAPL' });
    await expect(usdRow).toContainText('$195.25');
    await expect(usdRow.getByTestId('position-price-local')).toHaveCount(0);
  });
});
