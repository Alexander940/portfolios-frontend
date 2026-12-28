import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * E2E issue #428 (HU7 de la épica #421) — selector de mercado en el builder.
 * API simulada con `page.route` contra el contrato del backend en
 * `feat/co-builder` (`app/schemas/strategy.py` `spec_market` /
 * `BENCHMARK_MARKET`; `app/services/pit_linter.py` `_lint_market_history`).
 *
 * Oráculo (docs/loops-history/issue-428/design.md):
 *  E1: elegir Colombia oculta tamaño de compañía y noticias y cambia el
 *      benchmark mostrado;
 *  E2: el POST de guardado lleva `country: ['CO']` e `ICOLCAP.CL`;
 *  E3: cambiar a Colombia con un tamaño de compañía elegido abre el diálogo;
 *      cancelar no cambia nada (y confirmar lo quita);
 *  E4: un error del linter por campo sin historia (`[market_history]`) se ve
 *      junto al campo;
 *  E5: una estrategia colombiana guardada se abre con Colombia seleccionada.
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

const BASE_SPEC = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe: { country: ['US'] } as Record<string, unknown>,
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 10 },
  weighting: { method: 'equal' },
  rebalance: { cadence: 'monthly' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2019-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
};

function strategyRow(sid: string, name: string, universe: Record<string, unknown>, benchmark = 'SPY') {
  return {
    strategy_id: sid,
    name,
    description: null,
    latest_version: 1,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
    spec: { ...BASE_SPEC, general: { ...BASE_SPEC.general, benchmark }, universe },
    template_slug: null,
    template_version: null,
  };
}

const CO_ROW = strategyRow('sid-co', 'E2E Colombia Strategy', { country: ['CO'], adx: { min: 20 } }, 'ICOLCAP.CL');
const BVC_ROW = strategyRow('sid-bvc', 'E2E BVC Strategy', { exchange: ['BVC'] }, 'ICOLCAP.CL');
const US_ROW = strategyRow('sid-us', 'E2E US Strategy', { country: ['US'] });

/** Texto de `PITLintError` tal como llega en `GET /backtests/{id}` → `error`
 *  (el job captura la excepción: prefijo `internal error: `). */
const HISTORY_ERROR =
  'internal error: spec is not point-in-time-safe for a backtest:\n' +
  "  - universe.adx[market_history]: 'adx' (source 'ti') — 'adx' en universe.adx: el mercado " +
  'colombiano (CO) tiene historia de indicadores técnicos (technical_indicators) desde 2023-12-26 ' +
  '(CO_TI_HISTORY_FROM) y la ventana del backtest empieza el 2019-01-02: ese tramo correría sin dato. ' +
  'Empezá la ventana el 2023-12-26 o después, o quitá el campo';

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

async function mockApi(
  page: Page,
  opts: { list?: Record<string, unknown>[]; jobs?: Record<string, Record<string, unknown>> } = {},
): Promise<{ calls: Recorded[] }> {
  const calls: Recorded[] = [];
  await page.route((url) => /^(\/api\/v1)?\/baskets(\/|$)/.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    return route.fulfill({ json: [] });
  });
  await page.route((url) => /^(\/api\/v1)?\/backtests\//.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '');
    const job = path.match(/^\/backtests\/([^/]+)/)?.[1] ?? '';
    const st = opts.jobs?.[job] ?? { job_id: job, status: 'running', error: null, result: null };
    return route.fulfill({ json: st });
  });
  await page.route('**/strategies/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return preflight(route);
    const url = new URL(req.url());
    const body = method === 'POST' || method === 'PUT' ? (req.postDataJSON() as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith('/resolve-universe')) {
      return route.fulfill({
        json: { as_of: '2026-12-22', eligible_count: 0, coverage_pct: 1, sectors: [] },
      });
    }
    if (url.pathname.endsWith('/comparison-fields')) {
      return route.fulfill({ json: { operators: [], groups: [], number_only: [] } });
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
    return route.fulfill({ json: opts.list ?? [] });
  });
  return { calls };
}

async function openNew(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.getByRole('button', { name: 'New strategy' }).first().click();
  await page.getByPlaceholder('Strategy name').fill(name);
}

async function openHold(page: Page): Promise<void> {
  const toggle = page.getByTestId('sb-hold-filters-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

function savedSpec(calls: Recorded[], method: 'POST' | 'PUT'): Record<string, unknown> | undefined {
  const c = calls.find(
    (x) =>
      x.method === method &&
      (method === 'POST' ? x.path.endsWith('/strategies/') : /\/strategies\/[^/]+$/.test(x.path)),
  );
  return c?.body?.spec as Record<string, unknown> | undefined;
}

const newsOptions = (page: Page) => page.locator('.sb-fund-add select option', { hasText: 'News level' });

test.describe('Builder — mercado EE. UU. / Colombia (#428)', () => {
  test('E1 — Colombia oculta tamaño de compañía y noticias y cambia el benchmark', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await openNew(page, 'E2E 428 E1');
    await openHold(page);

    await expect(page.getByTestId('sb-market-US')).toBeChecked();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('SPY');
    await expect(page.getByTestId('sb-company-size')).toBeVisible();
    await expect(newsOptions(page)).toHaveCount(3); // universe, selection, hold
    await expect(page.locator('.sb-fund-add select option', { hasText: 'Company size' })).toHaveCount(1); // hold
    await expect(page.getByTestId('sb-country-locked').locator('select')).toHaveValue('US');

    await page.getByTestId('sb-market-CO').check();
    await expect(page.getByTestId('sb-market-dialog')).toHaveCount(0); // nothing to remove → no dialog
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('ICOLCAP.CL');
    await expect(page.getByTestId('sb-benchmark-select').locator('option:checked')).toHaveText(/COLCAP/);
    await expect(page.getByTestId('sb-company-size')).toHaveCount(0);
    await expect(newsOptions(page)).toHaveCount(0);
    await expect(page.locator('.sb-fund-add select option', { hasText: 'Company size' })).toHaveCount(0);
    await expect(page.getByTestId('sb-country-locked').locator('select')).toHaveValue('CO');
    // «Rank by» without the fields that have no Colombian history.
    const rankBy = page.locator('.sb-field', { hasText: 'Rank by' }).locator('select');
    await expect(rankBy.locator('option[value="news_score"]')).toHaveCount(0);
    await expect(rankBy.locator('option[value="market_cap"]')).toHaveCount(0);

    // Back to the US: everything is offered again.
    await page.getByTestId('sb-market-US').check();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('SPY');
    await expect(page.getByTestId('sb-company-size')).toBeVisible();
    await expect(newsOptions(page)).toHaveCount(3);
  });

  test('E2 — el POST de guardado lleva country CO e ICOLCAP.CL', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 428 E2');
    await expect(page.getByTestId('sb-currency')).toHaveValue('USD');
    await page.getByTestId('sb-market-CO').check();
    // The book of a Colombian strategy is simulated in pesos…
    await expect(page.getByTestId('sb-currency')).toHaveValue('COP');
    await page.getByRole('button', { name: /Save & backtest/ }).click();
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    const spec = savedSpec(calls, 'POST')!;
    // …over BVC shares only (`country` alone would let in the New York ADRs).
    expect(spec.universe).toEqual({ country: ['CO'], exchange: ['BVC'] });
    expect((spec.general as Record<string, unknown>).benchmark).toBe('ICOLCAP.CL');
    expect((spec.general as Record<string, unknown>).currency).toBe('COP');
  });

  test('E3 — Colombia con un tamaño de compañía elegido pide confirmar; cancelar no cambia nada', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 428 E3');
    await page.locator('.sb-size-pill', { hasText: 'Large' }).click();
    await expect(page.locator('.sb-size-pill.active', { hasText: 'Large' })).toHaveCount(1);

    // `click`, not `check`: the radio stays off until the switch is confirmed.
    await page.getByTestId('sb-market-CO').click();
    const dialog = page.getByTestId('sb-market-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('sb-market-conflict')).toHaveText(['Company size: Large']);

    await page.getByTestId('sb-market-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('sb-market-US')).toBeChecked();
    await expect(page.getByTestId('sb-market-CO')).not.toBeChecked();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('SPY');
    await expect(page.locator('.sb-size-pill.active', { hasText: 'Large' })).toHaveCount(1);

    // Confirming removes the size and switches.
    await page.getByTestId('sb-market-CO').click();
    await page.getByTestId('sb-market-confirm').click();
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();
    await expect(page.getByTestId('sb-company-size')).toHaveCount(0);
    await page.getByRole('button', { name: /Save & backtest/ }).click();
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    expect(savedSpec(calls, 'POST')!.universe).toEqual({ country: ['CO'], exchange: ['BVC'] });
  });

  test('E4 — un error del linter sin historia se ve junto al campo', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, {
      list: [CO_ROW],
      jobs: { 'job-sid-co': { job_id: 'job-sid-co', status: 'error', error: HISTORY_ERROR, result: null } },
    });
    await page.goto('/dashboard/builder');
    await page.locator('.sb-card', { hasText: 'E2E Colombia Strategy' }).locator('button[title="Edit"]').click();
    await page.getByRole('button', { name: /Save & backtest/ }).click();
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();

    // Back in the form (same strategy), the reason next to Additional rules.
    const err = page.getByTestId('sb-lint-error-additionalRules');
    await expect(err).toBeVisible();
    await expect(err).toContainText('ADX');
    await expect(err).toContainText('2023-12-26');
    const rules = page.locator('.sb-field', { hasText: 'Additional rules' }).last();
    await expect(rules.getByTestId('sb-lint-error-additionalRules')).toBeVisible();
    await expect(rules.locator('[data-filter-key="adx"]')).toBeVisible();
    await expect(page.getByTestId('sb-lint-banner')).toContainText('Colombian');
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();

    // The re-run updates the SAME strategy (a second PUT, never a POST).
    await page.getByRole('button', { name: /Save & backtest/ }).click();
    await expect.poll(() => calls.filter((c) => c.method === 'PUT').length).toBe(2);
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/strategies/'))).toBe(false);
  });

  test('E5 — una estrategia colombiana guardada se abre con Colombia seleccionada', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [CO_ROW, BVC_ROW, US_ROW] });
    await page.goto('/dashboard/builder');

    await page.locator('.sb-card', { hasText: 'E2E Colombia Strategy' }).locator('button[title="Edit"]').click();
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('ICOLCAP.CL');
    await expect(page.getByTestId('sb-company-size')).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.locator('.sb-card', { hasText: 'E2E BVC Strategy' }).locator('button[title="Edit"]').click();
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();
    // The BVC exchange comes from the market picker: it is not a rule of the form.
    await expect(page.locator('[data-filter-key="exchange"]')).toHaveCount(0);
    await expect(page.getByTestId('sb-currency')).toHaveValue('COP');

    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.locator('.sb-card', { hasText: 'E2E US Strategy' }).locator('button[title="Edit"]').click();
    await expect(page.getByTestId('sb-market-US')).toBeChecked();
    await expect(page.getByTestId('sb-benchmark-select')).toHaveValue('SPY');
    // Re-saving the US strategy unchanged sends the same universe and benchmark.
    await page.getByRole('button', { name: /Save & backtest/ }).click();
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const spec = savedSpec(calls, 'PUT')!;
    expect(spec.universe).toEqual({ country: ['US'] });
    expect((spec.general as Record<string, unknown>).benchmark).toBe('SPY');
  });
});
