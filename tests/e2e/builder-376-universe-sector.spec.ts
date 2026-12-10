import { test, expect, type Locator, type Page, type Route } from '@playwright/test';

/**
 * E2E issue #376 — el filtro de sector dentro de «Investment universe»
 * (sección 2 → «Additional rules»): añadir, editar, borrar, en grupo OR, con
 * universo «Basket», «Copy from universe» en las condiciones de permanencia y
 * la lista de respaldo cuando `GET /screener/options` falla.
 *
 * Harness: el de `builder-296-basket-universe.spec.ts` (auth sembrada,
 * `page.route` contra los contratos del backend, captura del spec guardado).
 * Los nombres de sector son los 11 de FMP (`FMP_SECTORS` del backend).
 *
 * Oráculos (docs/loops-history/issue-376/design.md, repo backend):
 *  E1 añadir Technology + Energy → chip, resolve-universe y POST con `sector`;
 *  E2 sin tocar el sector → spec byte-idéntico al snapshot de b4196b6;
 *  E3 cargar `universe.sector` → la fila aparece; re-guardar lo conserva;
 *  E4 borrar la fila → el spec no lleva `sector`;
 *  E5 grupo OR «Sector = Technology» | «P/E max 10» → `any_of[0].options`;
 *  E6 «Basket» + sector → `{ basket_id, sector }` sin `country`;
 *  E7 «Copy from universe» → fila de sector en hold y `hold_filters.sector`;
 *  E8 `screener/options` 500 → el selector ofrece la lista de respaldo.
 */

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

/** Los 11 sectores de FMP (backend `app/services/sector_taxonomy.py::FMP_SECTORS`). */
const FMP_SECTORS = [
  'Basic Materials',
  'Communication Services',
  'Consumer Cyclical',
  'Consumer Defensive',
  'Energy',
  'Financial Services',
  'Healthcare',
  'Industrials',
  'Real Estate',
  'Technology',
  'Utilities',
];

const SP500_ID = '5b500000-0000-4000-8000-000000000500';
const SP500_ITEM = {
  basket_id: SP500_ID,
  slug: 'sp500',
  kind: 'index',
  name: 'S&P 500',
  description: 'S&P 500 constituents (FMP)',
  is_system: true,
  member_count: 503,
  weights_as_of: '2026-10-22',
  updated_at: '2026-10-22T06:00:00Z',
};

/** Snapshot del spec de una estrategia NUEVA guardada sin tocar nada (solo el
 *  nombre, que no va en el spec). Grabado contra el front `b4196b6` (antes de
 *  #375): E2 pasa en esa línea base y debe seguir pasando. */
const DEFAULT_SNAPSHOT =
  '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},' +
  '"universe":{"country":["US"]},' +
  '"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},' +
  '"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},' +
  '"weighting":{"method":"equal"},' +
  '"rebalance":{"cadence":"monthly","min_trade_pct":0.005},' +
  '"costs":{"commission_bps":5,"slippage_bps":8},' +
  '"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}';

const BASE_SPEC = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe: { country: ['US'] } as Record<string, unknown>,
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
  weighting: { method: 'equal' } as Record<string, unknown>,
  rebalance: { cadence: 'monthly' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
};

const SECTOR_SID = 'sid-sector';
const SECTOR_NAME = 'E2E Sector Strategy';
const SECTOR_ROW = {
  strategy_id: SECTOR_SID,
  name: SECTOR_NAME,
  description: null,
  latest_version: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-02T00:00:00Z',
  spec: { ...BASE_SPEC, universe: { country: ['US'], sector: ['Technology', 'Healthcare'] } },
  template_slug: null,
  template_version: null,
};

/** Filas de la tabla de Weighting: si el universo trae `sector`, solo esos
 *  sectores (como haría el backend); si no, una mezcla amplia. */
const ALL_ROWS: Record<string, { n: number; w: number; a: number | null }> = {
  Technology: { n: 92, w: 31.4, a: 4.2 },
  'Financial Services': { n: 71, w: 13.1, a: 1.1 },
  Healthcare: { n: 64, w: 11.8, a: -2.3 },
  'Consumer Cyclical': { n: 58, w: 10.4, a: 0.6 },
  'Communication Services': { n: 24, w: 9.1, a: 3.0 },
  Industrials: { n: 77, w: 8.6, a: 0.9 },
  Energy: { n: 22, w: 3.5, a: -4.1 },
};

function resolveBody(universe: Record<string, unknown>) {
  const wanted = Array.isArray(universe.sector) ? (universe.sector as string[]) : Object.keys(ALL_ROWS);
  const rows = wanted.filter((s) => ALL_ROWS[s]);
  const total = rows.reduce((t, s) => t + ALL_ROWS[s].w, 0) || 1;
  return {
    as_of: '2026-10-22',
    eligible_count: rows.reduce((t, s) => t + ALL_ROWS[s].n, 0),
    coverage_pct: 0.97,
    sectors: rows.map((s) => ({
      sector: s,
      member_count: ALL_ROWS[s].n,
      alpha_coverage: ALL_ROWS[s].n,
      base_weight_pct: Math.round((ALL_ROWS[s].w / total) * 1000) / 10,
      alpha_vs_spy: ALL_ROWS[s].a,
    })),
  };
}

interface Recorded {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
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
  await page.route('**/alerts/events/**', (route) => route.fulfill({ json: { count: 0 } }));
  await page.route('**/templates/**', (route) => route.fulfill({ json: [] }));
  await page.route('**/templates/', (route) => route.fulfill({ json: [] }));
}

function preflight(route: Route) {
  return route.fulfill({
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': '*',
    },
  });
}

interface MockOpts {
  list?: Record<string, unknown>[];
  /** `GET /screener/options` answers 500 (E8). */
  options500?: boolean;
}

async function mockApi(page: Page, opts: MockOpts = {}): Promise<{ calls: Recorded[] }> {
  const calls: Recorded[] = [];

  // Matchers por pathname: un glob `**/screener/**` o `**/baskets/**`
  // interceptaría los módulos de Vite de src/features/screener|baskets.
  await page.route((url) => /^(\/api\/v1)?\/screener\/options$/.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    if (opts.options500) return route.fulfill({ status: 500, json: { detail: 'boom' } });
    return route.fulfill({ json: { countries: ['US'], exchanges: ['NASDAQ', 'NYSE'], sectors: FMP_SECTORS } });
  });

  await page.route((url) => /^(\/api\/v1)?\/baskets(\/|$)/.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    return route.fulfill({ json: [SP500_ITEM] });
  });

  await page.route('**/strategies/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return preflight(route);
    const url = new URL(req.url());
    const body = method === 'POST' || method === 'PUT' ? (req.postDataJSON() as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith('/resolve-universe')) {
      return route.fulfill({ json: resolveBody((body?.universe ?? {}) as Record<string, unknown>) });
    }
    if (method === 'POST' && url.pathname.endsWith('/backtest')) {
      const sid = url.pathname.split('/').slice(-2)[0];
      return route.fulfill({ json: { job_id: `job-${sid}`, status: 'queued', cached: false } });
    }
    if (method === 'POST') {
      return route.fulfill({ status: 201, json: { strategy_id: 'new-1', version: 1, name: 'x' } });
    }
    if (method === 'PUT') {
      const sid = url.pathname.split('/').filter(Boolean).pop();
      return route.fulfill({ json: { strategy_id: sid, version: 2, name: 'x' } });
    }
    // GET /strategies/:id → la fila de la lista con ese id (detalle).
    const sid = url.pathname.replace(/\/$/, '').split('/').pop();
    const row = (opts.list ?? []).find((r) => r.strategy_id === sid);
    if (row) return route.fulfill({ json: row });
    return route.fulfill({ json: opts.list ?? [] });
  });

  await page.route((url) => /^(\/api\/v1)?\/backtests\//.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    const job = new URL(route.request().url()).pathname.split('/').filter(Boolean).pop();
    return route.fulfill({ json: { job_id: job, status: 'running', error: null, result: null } });
  });

  return { calls };
}

async function openNew(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.getByRole('button', { name: 'New strategy' }).first().click();
  await page.getByPlaceholder('Strategy name').fill(name);
}

async function openEdit(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: name }).locator('button[title="Edit"]').click();
}

/** El campo «Additional rules» de la sección 2 (Investment universe). Por la
 *  etiqueta (regex sensible a mayúsculas): `hasText` a secas también casa con
 *  «Universe source», cuyo tooltip dice «additional rules». */
const universeRules = (page: Page): Locator =>
  page.locator('.sb-field').filter({ has: page.locator('.sb-field-label', { hasText: /^\s*Additional rules/ }) });
const holdPanel = (page: Page): Locator => page.getByTestId('sb-hold-filters');

/** Marca los valores en el modal multiselect abierto y aplica. */
async function pickValues(page: Page, values: string[]): Promise<void> {
  const dialog = page.getByRole('dialog');
  for (const v of values) await dialog.getByRole('checkbox', { name: v, exact: true }).check();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);
}

/** «+ Add a filter…» → Sector → valores → Apply, dentro de `box`. */
async function addSector(page: Page, box: Locator, values: string[]): Promise<void> {
  await box.locator('.sb-fund-add select').first().selectOption({ label: 'Sector' }, { timeout: 5000 });
  await pickValues(page, values);
}

async function saveAndBacktest(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Save & backtest/ }).click();
}

function savedSpec(calls: Recorded[], method: 'POST' | 'PUT'): Record<string, unknown> | undefined {
  const c = calls.find(
    (x) =>
      x.method === method &&
      (method === 'POST' ? x.path.endsWith('/strategies/') : /\/strategies\/[^/]+$/.test(x.path)),
  );
  return c?.body?.spec as Record<string, unknown> | undefined;
}

const resolvedUniverses = (calls: Recorded[]) =>
  calls
    .filter((c) => c.path.endsWith('/resolve-universe'))
    .map((c) => (c.body?.universe ?? {}) as Record<string, unknown>);

test.describe('Builder — sector como regla del universo (#376)', () => {
  test('E1 — añadir Technology + Energy: chip, resolve-universe y POST llevan universe.sector', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 Sector');
    // La vista previa ya resolvió el universo sin sector.
    await expect.poll(() => resolvedUniverses(calls).length).toBeGreaterThan(0);
    const before = resolvedUniverses(calls).length;
    expect(resolvedUniverses(calls).every((u) => !('sector' in u))).toBe(true);

    const box = universeRules(page);
    await addSector(page, box, ['Technology', 'Energy']);
    const chip = box.locator('[data-filter-key="sector"]');
    await expect(chip).toContainText('Sector');
    await expect(chip).toContainText('Technology, Energy');

    // Cambiar la regla cambia la clave de la petición → nueva resolve-universe.
    await expect
      .poll(() => resolvedUniverses(calls).slice(before).some((u) => Array.isArray(u.sector)))
      .toBe(true);
    const last = resolvedUniverses(calls).filter((u) => Array.isArray(u.sector)).pop()!;
    expect(last.sector).toEqual(['Technology', 'Energy']);
    expect(last.country).toEqual(['US']);
    // La tabla de Weighting muestra el universo filtrado.
    const table = page.locator('.sb-sw-table');
    await expect(table).toContainText('Technology');
    await expect(table).toContainText('Energy');
    await expect(table).not.toContainText('Healthcare');

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    const universe = savedSpec(calls, 'POST')!.universe as Record<string, unknown>;
    expect(universe).toEqual({ country: ['US'], sector: ['Technology', 'Energy'] });
  });

  test('E2 — sin tocar el sector: el spec guardado es byte-idéntico al snapshot de b4196b6', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 Default');
    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    expect(JSON.stringify(savedSpec(calls, 'POST'))).toBe(DEFAULT_SNAPSHOT);
  });

  test('E3 — cargar universe.sector: la fila aparece con los dos y re-guardar los conserva', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [SECTOR_ROW] });
    await openEdit(page, SECTOR_NAME);
    const chip = universeRules(page).locator('[data-filter-key="sector"]');
    await expect(chip).toContainText('Technology, Healthcare');
    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const universe = savedSpec(calls, 'PUT')!.universe as Record<string, unknown>;
    expect(universe.sector).toEqual(['Technology', 'Healthcare']);
    expect(universe.country).toEqual(['US']);
  });

  test('E3b — editar la fila cargada (añadir Energy) actualiza el valor en su sitio', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [SECTOR_ROW] });
    await openEdit(page, SECTOR_NAME);
    const box = universeRules(page);
    await box.locator('[data-filter-key="sector"]').getByRole('button', { name: /Sector:/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('checkbox', { name: 'Technology', exact: true })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: 'Healthcare', exact: true })).toBeChecked();
    await pickValues(page, ['Energy']);
    await expect(box.locator('[data-filter-key="sector"]')).toContainText('Technology, Healthcare, Energy');
    await expect(box.locator('[data-filter-key="sector"]')).toHaveCount(1);
    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const universe = savedSpec(calls, 'PUT')!.universe as Record<string, unknown>;
    expect(universe.sector).toEqual(['Technology', 'Healthcare', 'Energy']);
  });

  test('E4 — borrar la fila de sector: el spec guardado no lleva sector', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [SECTOR_ROW] });
    await openEdit(page, SECTOR_NAME);
    const box = universeRules(page);
    await expect(box.locator('[data-filter-key="sector"]')).toBeVisible();
    await box.getByRole('button', { name: 'Remove Sector filter' }).click();
    await expect(box.locator('[data-filter-key="sector"]')).toHaveCount(0);
    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const universe = savedSpec(calls, 'PUT')!.universe as Record<string, unknown>;
    expect('sector' in universe).toBe(false);
    expect(universe).toEqual({ country: ['US'] });
  });

  test('E5 — grupo OR «Sector = Technology» | «P/E max 10» → universe.any_of[0].options', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 OR');
    const box = universeRules(page);
    await box.getByTestId('sb-or-new').click();
    await expect(box.getByTestId('sb-or-draft')).toBeVisible();

    await box.getByTestId('sb-or-draft-slot-0').selectOption({ label: 'Sector' });
    await pickValues(page, ['Technology']);
    await box.getByTestId('sb-or-draft-slot-1').selectOption({ label: 'P/E ratio' });
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Maximum').fill('10');
    await dialog.getByRole('button', { name: 'Apply' }).click();

    const group = box.getByTestId('sb-or-group');
    await expect(group).toBeVisible();
    await expect(group).toContainText('Sector: Technology');
    await expect(group).toContainText('P/E ratio');
    await expect(box.getByTestId('sb-or-draft')).toHaveCount(0);

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    const universe = savedSpec(calls, 'POST')!.universe as Record<string, unknown>;
    expect('sector' in universe).toBe(false);
    const anyOf = universe.any_of as { options: Record<string, unknown>[] }[];
    expect(anyOf).toHaveLength(1);
    expect(anyOf[0].options).toEqual([{ sector: ['Technology'] }, { pe_ratio: { max: 10 } }]);
  });

  test('E6 — «Basket» + sector: universe = { basket_id, sector } sin country', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 Basket');
    await page.getByTestId('sb-universe-source-basket').check();
    const select = page.getByTestId('sb-basket-select');
    await expect(select.locator(`option[value="${SP500_ID}"]`)).toHaveCount(1);
    await select.selectOption(SP500_ID);
    // El subtítulo de la sección 2 con basket nombra el sector.
    await expect(page.locator('.sb-section', { hasText: 'Investment universe' }).first()).toContainText(
      'Basket, sector, exclusions, additional rules',
    );

    await addSector(page, universeRules(page), ['Technology']);
    await expect
      .poll(() => resolvedUniverses(calls).some((u) => u.basket_id === SP500_ID && Array.isArray(u.sector)))
      .toBe(true);

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    const universe = savedSpec(calls, 'POST')!.universe as Record<string, unknown>;
    expect(universe).toEqual({ basket_id: SP500_ID, sector: ['Technology'] });
  });

  test('E7 — «Copy from universe» lleva la fila de sector a Hold conditions y a hold_filters', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 Hold');
    await addSector(page, universeRules(page), ['Technology', 'Energy']);

    const toggle = page.getByTestId('sb-hold-filters-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await page.getByTestId('sb-hold-copy-universe').click();
    const row = holdPanel(page).locator('[data-filter-key="sector"]');
    await expect(row).toContainText('Technology, Energy');
    await expect(row).toHaveAttribute('data-differs', 'false');

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    const spec = savedSpec(calls, 'POST')!;
    const hold = spec.hold_filters as Record<string, unknown>;
    expect(hold.sector).toEqual(['Technology', 'Energy']);
    expect((spec.universe as Record<string, unknown>).sector).toEqual(['Technology', 'Energy']);
  });

  test('E8 — screener/options con 500: el selector de sector ofrece la lista de respaldo (FMP)', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, { options500: true });
    await openNew(page, 'E2E 376 Fallback');
    await universeRules(page).locator('.sb-fund-add select').first().selectOption({ label: 'Sector' });
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('checkbox')).toHaveCount(FMP_SECTORS.length);
    for (const s of FMP_SECTORS) {
      await expect(dialog.getByRole('checkbox', { name: s, exact: true })).toBeVisible();
    }
    // Los nombres GICS no existen en la base: no deben ofrecerse.
    await expect(dialog.getByRole('checkbox', { name: 'Financials', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('checkbox', { name: 'Consumer Discretionary', exact: true })).toHaveCount(0);
    await pickValues(page, ['Financial Services']);
    await expect(universeRules(page).locator('[data-filter-key="sector"]')).toContainText('Financial Services');
  });
});

// Capturas para la verificación visual del orquestador. Solo con PW_SHOTS=1
// (escriben fuera del repo, en el scratchpad de la sesión).
test.describe('Builder — capturas #376', () => {
  test.skip(!process.env.PW_SHOTS, 'solo con PW_SHOTS=1');
  const dir = process.env.PW_SHOTS_DIR ?? '/tmp/claude-1000/s/465459409320/scratchpad';

  test('capturas: sección Investment universe y tabla de Weighting filtradas', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 376 Visual');
    await addSector(page, universeRules(page), ['Technology', 'Energy', 'Healthcare']);
    await expect
      .poll(() => resolvedUniverses(calls).some((u) => Array.isArray(u.sector)))
      .toBe(true);

    const universeSection = page.locator('.sb-section', { hasText: 'Investment universe' }).first();
    await universeSection.scrollIntoViewIfNeeded();
    await universeSection.screenshot({ path: `${dir}/376-visual-universe.png` });

    const table = page.locator('.sb-sw-table');
    await expect(table).toContainText('Energy');
    await expect(table).not.toContainText('Financial Services');
    // Solo la capa 2 (tabla de sectores): la sección entera queda tapada en
    // parte por la cabecera fija de la app.
    const layer2 = page.locator('.sb-layer').filter({ has: table }).first();
    await layer2.scrollIntoViewIfNeeded();
    await layer2.screenshot({ path: `${dir}/376-visual-weighting.png` });
  });
});
