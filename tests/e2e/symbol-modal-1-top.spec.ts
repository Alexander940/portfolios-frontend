import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * E2E portfolios-backend#369 — parte superior del modal de ticker: cabecera con
 * precio y cambio del día, gráfico compacto y las seis tarjetas clave.
 *
 * API mockeada. El snapshot sale de `fixtures/symbol-snapshot.json`, cuyas
 * claves se contrastan con `fixtures/symbol-snapshot.schema.json` (copia del
 * JSON Schema de `SymbolSnapshotResponse` del backend): una clave que el front
 * espera y el backend no envía hace fallar el último test.
 */

function readFixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf-8')) as T;
}

type Snapshot = Record<string, unknown>;

const SNAPSHOT = readFixture<Snapshot>('symbol-snapshot.json');
const SCHEMA = readFixture<{ properties: Record<string, unknown>; required: string[] }>(
  'symbol-snapshot.schema.json',
);

const SYMBOL_ID = SNAPSHOT.symbol_id as string;

/** Los campos que alimentan las seis tarjetas, todos en `null`. */
const NULL_INDICATORS: Snapshot = {
  rating: null,
  days_since_rating: null,
  smart_momentum: null,
  trend_strength: null,
  price_runway: null,
  time_runway: null,
  trend_runway: null,
  n_trades: null,
  pf_hist: null,
  news_score: null,
  news_level: null,
  news_evidence: null,
  news_n_notes_30d: null,
  news_events_7d: [],
  news_top_news_id: null,
  news_date: null,
  news_top_title: null,
  news_top_url: null,
};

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

const BELL_EVENT = {
  event_id: 'ev1', alert_id: 'a1', symbol_id: SYMBOL_ID, ticker: 'NVDA',
  data_date: '2026-12-07', field: 'retracement', operator: 'gt',
  threshold: '0.15', observed_value: '0.178',
  title: 'NVDA: Retroceso del ciclo 17.8% superó tu umbral de 15%',
  read_at: null, created_at: '2026-12-08T06:00:00Z',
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
  /** Lo que devuelve `/snapshot`; `null` → 500. Mutable entre peticiones. */
  snapshot: Snapshot | null;
  snapshotCalls: number;
  priceCalls: number;
  pricePeriods: string[];
}

function isApiCall(resourceType: string): boolean {
  return resourceType === 'xhr' || resourceType === 'fetch';
}

async function mockApi(page: Page, snapshot: Snapshot | null): Promise<Handle> {
  const handle: Handle = { snapshot, snapshotCalls: 0, priceCalls: 0, pricePeriods: [] };

  await page.route('**/alerts**', (route) => {
    const req = route.request();
    if (!isApiCall(req.resourceType())) return route.fallback();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/alerts/fields')) return route.fulfill({ json: [] });
    if (path.endsWith('/events/unread-count')) return route.fulfill({ json: { count: 1 } });
    if (path.endsWith('/events/mark-read')) return route.fulfill({ json: { marked: 1 } });
    if (path.endsWith('/alerts/events')) {
      return route.fulfill({ json: { items: [BELL_EVENT], total: 1, limit: 10, offset: 0 } });
    }
    return route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } });
  });

  await page.route('**/symbols/**', (route) => {
    const req = route.request();
    if (!isApiCall(req.resourceType())) return route.fallback();
    const url = new URL(req.url());
    if (url.pathname.endsWith('/symbols/search')) {
      return route.fulfill({ json: [SEARCH_RESULT] });
    }
    if (url.pathname.endsWith(`/symbols/${SYMBOL_ID}/snapshot`)) {
      handle.snapshotCalls += 1;
      if (handle.snapshot === null) {
        return route.fulfill({ status: 500, json: { detail: 'boom' } });
      }
      return route.fulfill({ json: handle.snapshot });
    }
    if (url.pathname.endsWith(`/symbols/${SYMBOL_ID}/prices`)) {
      handle.priceCalls += 1;
      const period = url.searchParams.get('period') ?? '';
      handle.pricePeriods.push(period);
      return route.fulfill({
        json: {
          symbol_id: SYMBOL_ID,
          ticker: 'NVDA',
          name: 'NVIDIA Corporation',
          exchange: 'NASDAQ',
          sector: 'Technology',
          period,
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

/** Valor y nota de una tarjeta clave. */
function tile(dialog: Locator, key: string) {
  const root = dialog.getByTestId(`symbol-tile-${key}`);
  return {
    root,
    label: root.getByTestId('tile-label'),
    value: root.getByTestId('tile-value'),
    note: root.getByTestId('tile-note'),
  };
}

const TILE_KEYS = [
  'rating',
  'smart-momentum',
  'trend-strength',
  'trend-runway',
  'profit-factor',
  'news',
] as const;

/** El color computado de `el` es el del token CSS `--c-<token>`. */
async function expectTokenColor(el: Locator, token: 'pos' | 'neg'): Promise<void> {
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

test.use({ viewport: { width: 1440, height: 900 } });

test('snapshot completo: cabecera, cambio del día y las seis tarjetas', async ({ page }) => {
  await seedAuth(page);
  await mockApi(page, SNAPSHOT);
  const dialog = await openFromSearch(page);

  // Cabecera
  const header = dialog.getByTestId('symbol-header');
  await expect(header.getByTestId('symbol-ticker')).toHaveText('NVDA');
  await expect(header.getByTestId('symbol-name')).toHaveText('NVIDIA Corporation');
  await expect(header.getByTestId('symbol-exchange')).toHaveText('NASDAQ');
  await expect(header.getByTestId('symbol-sector')).toHaveText('Technology');
  await expect(header.getByTestId('symbol-price')).toHaveText('$143.90');

  // Cambio del día: 143.90 − 142.06 = +1.84 (+1.30 %), en verde
  const dayChange = header.getByTestId('symbol-day-change');
  await expect(dayChange).toHaveText('+1.84 (+1.30%) hoy');
  await expect(dayChange).toHaveAttribute('data-direction', 'up');
  await expectTokenColor(dayChange, 'pos');

  // Gráfico compacto con sus seis periodos y la fila de la última barra
  const chart = dialog.getByTestId('symbol-price-chart');
  await expect(chart.locator('.recharts-area')).toBeVisible();
  for (const label of ['1M', '3M', '6M', '1Y', '5Y', 'Max']) {
    await expect(chart.getByRole('button', { name: label, exact: true })).toBeVisible();
  }
  await expect(chart.getByTestId('symbol-period-change')).toHaveText('+23.90 (+19.92%)');
  const stats = chart.getByTestId('symbol-chart-stats');
  await expect(stats).toContainText('Apertura$142.50');
  await expect(stats).toContainText('Máximo$144.80');
  await expect(stats).toContainText('Mínimo$141.90');
  await expect(stats).toContainText('Volumen48.2M');

  // Las seis tarjetas, con el texto exacto
  await expect(dialog.getByTestId('symbol-key-tiles').getByTestId('tile-label')).toHaveText([
    'Rating',
    'Smart Momentum',
    'Trend Strength',
    'Trend Runway',
    'Profit Factor',
    'Noticias',
  ]);

  const rating = tile(dialog, 'rating');
  await expect(rating.value).toHaveText('+2');
  await expect(rating.note).toHaveText('hace 12 días');

  const sm = tile(dialog, 'smart-momentum');
  await expect(sm.value).toHaveText('73.42');

  const ts = tile(dialog, 'trend-strength');
  await expect(ts.value).toHaveText('64.10');

  const runway = tile(dialog, 'trend-runway');
  await expect(runway.value).toHaveText('0.620');
  await expect(runway.note).toHaveText('Price 0.55 · Time 0.69');

  const pf = tile(dialog, 'profit-factor');
  await expect(pf.value).toHaveText('2.31');
  await expect(pf.note).toHaveText('14 trades');

  const news = tile(dialog, 'news');
  await expect(news.value.getByTestId('news-level-badge')).toHaveAttribute(
    'data-news-level',
    'alcista',
  );
  await expect(news.value.getByTestId('news-level-badge')).toContainText('Alcista +42');
  await expect(news.note).toHaveText('9 notas');

  await expect(dialog).not.toContainText('NaN');

  if (process.env.SYMBOL_MODAL_SCREENSHOT) {
    await page.waitForTimeout(800); // animación del área de recharts
    await page.screenshot({ path: process.env.SYMBOL_MODAL_SCREENSHOT });
  }
});

test('indicadores en null: seis «—», sin NaN ni ceros falsos, noticias «Sin cobertura»', async ({
  page,
}) => {
  await seedAuth(page);
  // Además de los indicadores, un día en rojo: 143.90 vs 145.00
  await mockApi(page, { ...SNAPSHOT, ...NULL_INDICATORS, prev_close: '145.0000' });
  const dialog = await openFromSearch(page);

  const tiles = dialog.getByTestId('symbol-key-tiles');
  await expect(tiles.getByTestId('tile-label')).toHaveCount(6);

  for (const key of ['rating', 'smart-momentum', 'trend-strength', 'trend-runway', 'profit-factor']) {
    const t = tile(dialog, key);
    await expect(t.value).toHaveText('—');
    await expect(t.note).toHaveText('');
  }
  const news = tile(dialog, 'news');
  await expect(news.value.getByTestId('news-level-badge')).toHaveAttribute(
    'data-news-level',
    'sin_cobertura',
  );
  await expect(news.value).toHaveText('Sin cobertura');
  await expect(news.note).toHaveText('—');

  // Exactamente seis rayas en las tarjetas y ningún número (ni NaN ni 0 falso)
  const tilesText = (await tiles.innerText()).replace(/\s+/g, ' ');
  expect(tilesText.match(/—/g)).toHaveLength(6);
  expect(tilesText).not.toMatch(/\d/);
  await expect(dialog).not.toContainText('NaN');

  // El precio y el cambio del día siguen saliendo del snapshot, ahora en rojo
  const dayChange = dialog.getByTestId('symbol-day-change');
  await expect(dialog.getByTestId('symbol-price')).toHaveText('$143.90');
  await expect(dayChange).toHaveText('-1.10 (-0.76%) hoy');
  await expect(dayChange).toHaveAttribute('data-direction', 'down');
  await expectTokenColor(dayChange, 'neg');
});

test('sin prev_close el cambio del día es «—»', async ({ page }) => {
  await seedAuth(page);
  await mockApi(page, { ...SNAPSHOT, prev_close: null });
  const dialog = await openFromSearch(page);

  await expect(dialog.getByTestId('symbol-price')).toHaveText('$143.90');
  await expect(dialog.getByTestId('symbol-day-change')).toHaveText('—');
  await expect(dialog.getByTestId('symbol-day-change')).toHaveAttribute('data-direction', 'none');
});

test('snapshot 500: el gráfico sigue y «Reintentar» vuelve a pedir', async ({ page }) => {
  await seedAuth(page);
  const handle = await mockApi(page, null);
  const dialog = await openFromSearch(page);

  // El gráfico funciona sin snapshot
  const chart = dialog.getByTestId('symbol-price-chart');
  await expect(chart.locator('.recharts-area')).toBeVisible();
  await expect(chart.getByTestId('symbol-chart-stats')).toContainText('Apertura$142.50');

  // Las tarjetas dan paso al aviso
  const notice = dialog.getByTestId('symbol-snapshot-error');
  await expect(notice).toBeVisible();
  await expect(dialog.getByTestId('symbol-key-tiles')).toHaveCount(0);
  // La cabecera cae al cierre de la última barra del gráfico; sin cambio del día
  await expect(dialog.getByTestId('symbol-name')).toHaveText('NVIDIA Corporation');
  await expect(dialog.getByTestId('symbol-price')).toHaveText('$143.90');
  await expect(dialog.getByTestId('symbol-day-change')).toHaveText('—');

  const before = handle.snapshotCalls;
  expect(before).toBeGreaterThanOrEqual(1);
  const pricesBefore = handle.priceCalls;

  handle.snapshot = SNAPSHOT; // la segunda petición responde bien
  await notice.getByRole('button', { name: 'Reintentar' }).click();

  await expect.poll(() => handle.snapshotCalls).toBe(before + 1);
  await expect(tile(dialog, 'rating').value).toHaveText('+2');
  await expect(dialog.getByTestId('symbol-day-change')).toHaveText('+1.84 (+1.30%) hoy');
  await expect(dialog.getByTestId('symbol-snapshot-error')).toHaveCount(0);
  // Reintentar el snapshot no repide los precios
  expect(handle.priceCalls).toBe(pricesBefore);
});

test('cambiar de periodo repide precios y no el snapshot', async ({ page }) => {
  await seedAuth(page);
  const handle = await mockApi(page, SNAPSHOT);
  const dialog = await openFromSearch(page);

  await expect(tile(dialog, 'rating').value).toHaveText('+2');
  const chart = dialog.getByTestId('symbol-price-chart');
  await expect(chart.locator('.recharts-area')).toBeVisible();
  await page.waitForLoadState('networkidle');

  // Al abrir se pidieron las dos cosas, con el periodo por defecto
  const snapshotsBefore = handle.snapshotCalls;
  const pricesBefore = handle.priceCalls;
  expect(snapshotsBefore).toBeGreaterThanOrEqual(1);
  expect(pricesBefore).toBeGreaterThanOrEqual(1);
  expect(new Set(handle.pricePeriods)).toEqual(new Set(['1y']));

  await chart.getByRole('button', { name: '3M', exact: true }).click();

  await expect.poll(() => handle.priceCalls).toBe(pricesBefore + 1);
  expect(handle.pricePeriods.at(-1)).toBe('3m');
  await expect(chart.locator('.recharts-area')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(handle.priceCalls).toBe(pricesBefore + 1);
  expect(handle.snapshotCalls).toBe(snapshotsBefore);
  // Las tarjetas no parpadean a esqueleto ni se vacían
  await expect(tile(dialog, 'rating').value).toHaveText('+2');
});

test('desde la campana (solo symbol_id y ticker) nombre, exchange y sector salen del snapshot', async ({
  page,
}) => {
  await seedAuth(page);
  await mockApi(page, SNAPSHOT);
  await page.goto('/dashboard/alerts');

  await page.getByTestId('bell-button').click();
  await page.getByTestId('bell-item').first().click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('symbol-ticker')).toHaveText('NVDA');
  await expect(dialog.getByTestId('symbol-name')).toHaveText('NVIDIA Corporation');
  await expect(dialog.getByTestId('symbol-exchange')).toHaveText('NASDAQ');
  await expect(dialog.getByTestId('symbol-sector')).toHaveText('Technology');
  await expect(dialog.getByTestId('symbol-price')).toHaveText('$143.90');
  for (const key of TILE_KEYS) {
    await expect(tile(dialog, key).root).toBeVisible();
  }
});

test('contrato (O11): las claves del fixture existen en SymbolSnapshotResponse', () => {
  const known = new Set(Object.keys(SCHEMA.properties));
  expect(known.size).toBeGreaterThan(100);

  const unknown = [...Object.keys(SNAPSHOT), ...Object.keys(NULL_INDICATORS)].filter(
    (key) => !known.has(key),
  );
  expect(unknown).toEqual([]);

  // Y el fixture es una respuesta válida: trae los campos obligatorios
  for (const key of SCHEMA.required) {
    expect(Object.keys(SNAPSHOT)).toContain(key);
  }
});
