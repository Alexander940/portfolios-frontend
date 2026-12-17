import { readFileSync } from 'node:fs';

import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * E2E issue #388 (HU6 de la épica #382) — crear y editar comparaciones en el
 * formulario, también dentro de grupos OR. API simulada con `page.route`
 * (mismo arnés que builder-386-or-integrity.spec.ts); toda petición que no sea
 * del servidor de Vite y no esté simulada se aborta y hace fallar el test:
 * nunca se llama a producción.
 *
 *   E1  `Revenue growth 3M > Revenue growth 12M` → la misma cláusula en
 *       resolve-universe, en POST /strategies y en el backtest de esa estrategia;
 *   E2  `P/E ratio < 10` → right_value 10; `Revenue growth 3M ≥ 15` → 0.15;
 *   E3  abrir una estrategia con comparaciones, cambiar el operador y guardar;
 *       borrar y guardar;
 *   E4  en un OR: creada dentro del grupo y agrupando reglas sueltas;
 *   E5  `Return 3M` no ofrece `Revenue growth 3M`; `ADX` ofrece `ADXR`;
 *       `Market cap` no está en el catálogo local; `Rating` solo número;
 *   E6  catálogo con 500 → solo número, con explicación;
 *   E7  un 422 del backend se ve junto a la sección;
 *   E8  `selection_filters` y `hold_filters` (con «Copy from universe» y la
 *       marca de diferencias);
 *   E9  viewer en solo lectura;
 *   E10 flujo completo con teclado y nombres accesibles.
 */

const CATALOG = JSON.parse(
  readFileSync(new URL('./fixtures/comparison-fields.json', import.meta.url), 'utf-8'),
) as Record<string, unknown>;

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

const RESOLVE_UNIVERSE = {
  as_of: '2026-08-26',
  alpha_window: '12m',
  alpha_metric: 'return',
  alpha_pit_safe: true,
  base_method: 'universe_marketcap',
  total_market_cap: 0,
  eligible_count: 0,
  coverage_pct: 1,
  sectors: [],
};

const BASE_SPEC = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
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

const DONE_RESULT = {
  job_id: 'j1',
  status: 'done',
  error: null,
  result: {
    metrics: {
      total_return: 0.12, cagr: 0.25, volatility: 0.18, sharpe: 1.4, sortino: 1.9,
      calmar: 2.1, max_drawdown: -0.08, alpha: 0.01, beta: 1.02, n_trades: 42,
      n_rebalances: 6, is_sharpe: 1.5, oos_sharpe: 1.2,
      low_sample_trades: false, low_sample_universe: false,
    },
    coverage_pct: 0.98,
    fill_convention: 'next_open_net_of_costs',
    initial_cash: 100000,
    window_start: '2024-01-02',
    window_end: '2024-06-28',
    equity: [
      { date: '2024-01-02', total_value: 100000, cash: 0, invested: 100000, benchmark_value: 100, daily_return: 0, drawdown: 0 },
      { date: '2024-06-28', total_value: 112000, cash: 0, invested: 112000, benchmark_value: 108, daily_return: 0.001, drawdown: -0.01 },
    ],
    trades: [],
  },
};

interface RecordedCall {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

interface MockOpts {
  rows?: Record<string, unknown>[];
  /** Shared-with-me rows (viewer, E9). */
  shared?: Record<string, unknown>[];
  /** `GET /strategies/comparison-fields`: the catalog, or a 500 (E6). */
  catalog?: 'ok' | 'fail';
  /** Answer the first `POST /strategies/` with this instead (E7). */
  createError?: { status: number; json: unknown };
}

interface Mock {
  calls: RecordedCall[];
  /** Requests that were neither the Vite dev server nor simulated. */
  unmocked: string[];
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
}

async function mockApi(page: Page, opts: MockOpts = {}): Promise<Mock> {
  const calls: RecordedCall[] = [];
  const unmocked: string[] = [];
  const rows = opts.rows ?? [];
  let createError = opts.createError ?? null;

  // Catch-all FIRST (lowest precedence): anything not from the dev server and
  // not simulated below is aborted and recorded — never reaches a real API.
  await page.route(
    (url) =>
      url.protocol.startsWith('http') &&
      (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port === '8000'),
    (route) => {
      // Web fonts and the like are just dropped; an API call is a test failure.
      const u = new URL(route.request().url());
      if (u.hostname.includes('portfolios') || u.port === '8000') {
        unmocked.push(`${route.request().method()} ${route.request().url()}`);
      }
      return route.abort();
    },
  );
  await page.route('**/auth/me', (route) => route.fulfill({ json: USER }));
  await page.route('**/alerts/events/**', (route) => route.fulfill({ json: { count: 0 } }));
  await page.route('**/screener/options**', (route) =>
    route.fulfill({ json: { sectors: ['Technology', 'Energy'], exchanges: ['NASDAQ', 'NYSE'], countries: ['US'] } }),
  );
  await page.route('**/templates/**', (route) => route.fulfill({ json: [] }));
  await page.route('**/templates/', (route) => route.fulfill({ json: [] }));
  await page.route('**/backtests/*', (route) => route.fulfill({ json: DONE_RESULT }));
  await page.route('**/strategies/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    if (url.pathname.endsWith('/comparison-fields')) {
      if (opts.catalog === 'fail') await route.fulfill({ status: 500, json: { detail: 'boom' } });
      else await route.fulfill({ json: CATALOG });
      return;
    }
    calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith('/resolve-universe')) {
      await route.fulfill({ json: RESOLVE_UNIVERSE });
      return;
    }
    if (url.pathname.endsWith('/shared-with-me')) {
      const shared = opts.shared ?? [];
      await route.fulfill({ json: { items: shared, total: shared.length, limit: 50, offset: 0 } });
      return;
    }
    if (/\/shares$/.test(url.pathname)) {
      await route.fulfill({ json: { items: [], total: 0 } });
      return;
    }
    if (method === 'POST' && url.pathname.endsWith('/backtest')) {
      await route.fulfill({ json: { job_id: 'j1', status: 'done', cached: false } });
      return;
    }
    if (method === 'PUT') {
      await route.fulfill({
        json: {
          strategy_id: url.pathname.split('/').filter(Boolean).pop(),
          version: 2,
          content_hash: 'beef'.repeat(16),
          spec_changed: true,
        },
      });
      return;
    }
    if (method === 'POST') {
      if (createError) {
        const err = createError;
        createError = null;
        await route.fulfill({ status: err.status, json: err.json });
        return;
      }
      await route.fulfill({
        status: 201,
        json: { strategy_id: 'new-1', version: 1, content_hash: 'dead'.repeat(16) },
      });
      return;
    }
    const detail = url.pathname.match(/\/strategies\/([^/]+)$/);
    if (detail && method === 'GET') {
      const row = [...rows, ...(opts.shared ?? [])].find((r) => r.strategy_id === detail[1]);
      if (row) {
        await route.fulfill({
          json: {
            ...row,
            version: 1,
            content_hash: 'beef'.repeat(16),
            permission: row.permission ?? 'owner',
            owner_email: row.owner_email ?? USER.email,
          },
        });
        return;
      }
    }
    await route.fulfill({ json: rows });
  });
  return { calls, unmocked };
}

function strategyRow(sid: string, name: string, specPatch: Record<string, unknown>) {
  const { universe, ...rest } = specPatch as { universe?: Record<string, unknown> };
  return {
    strategy_id: sid,
    name,
    description: null,
    latest_version: 1,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-08-02T00:00:00Z',
    spec: { ...BASE_SPEC, universe: { country: ['US'], ...(universe ?? {}) }, ...rest },
    template_slug: null,
    template_version: null,
  };
}

// ---- locators ----------------------------------------------------------------

const additionalRulesBox = (page: Page): Locator =>
  page.locator('.sb-field').filter({ has: page.locator('.sb-field-label', { hasText: /^\s*Additional rules/ }) });
const selectionBox = (page: Page): Locator =>
  page.locator('.sb-section').filter({ has: page.locator('.sb-section-title', { hasText: /^\s*Selection rules/ }) });
const holdPanel = (page: Page): Locator => page.getByTestId('sb-hold-filters');
const dialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Comparison' });

async function openNew(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.getByRole('button', { name: 'New strategy' }).first().click();
  await page.getByPlaceholder('Strategy name').fill(name);
}

async function openEdit(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: name }).locator('button[title="Edit"]').click();
}

async function expandHold(page: Page): Promise<void> {
  const toggle = page.getByTestId('sb-hold-filters-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

type Right = { field: string } | { value: string };

/** Fill the open comparison modal and apply it. */
async function fillComparison(page: Page, left: string, op: string, right: Right): Promise<void> {
  const d = dialog(page);
  await expect(d).toBeVisible();
  await d.getByLabel('Field', { exact: true }).selectOption({ label: left });
  await d.getByRole('radio', { name: op, exact: true }).check();
  if ('field' in right) {
    await d.getByRole('radio', { name: 'Another field' }).check();
    await d.getByLabel('Field to compare with').selectOption({ label: right.field });
  } else {
    await d.getByRole('radio', { name: 'Number' }).check();
    await d.getByLabel('Value').fill(right.value);
  }
  await d.getByRole('button', { name: 'Apply' }).click();
  await expect(d).toHaveCount(0);
}

async function addComparison(page: Page, box: Locator, left: string, op: string, right: Right): Promise<void> {
  await box.getByRole('button', { name: 'Comparison', exact: true }).click();
  await fillComparison(page, left, op, right);
}

async function postedSpec(m: Mock): Promise<Record<string, unknown>> {
  await expect
    .poll(() => m.calls.filter((c) => c.method === 'POST' && /\/strategies\/?$/.test(c.path)).length)
    .toBeGreaterThan(0);
  const created = m.calls.filter((c) => c.method === 'POST' && /\/strategies\/?$/.test(c.path)).pop();
  return created?.body?.spec as Record<string, unknown>;
}

async function saveAndPut(page: Page, m: Mock): Promise<Record<string, unknown>> {
  await page.getByRole('button', { name: 'Save & backtest' }).click();
  await expect(page.getByTestId('sb-results')).toBeVisible();
  const put = m.calls.filter((c) => c.method === 'PUT').pop();
  expect(put).toBeTruthy();
  return put?.body?.spec as Record<string, unknown>;
}

const OP = { gt: 'Greater than', gte: 'Greater than or equal to', lt: 'Less than', lte: 'Less than or equal to' };

test.afterEach(async ({ page }, info) => {
  const unmocked = (page as unknown as { __unmocked?: string[] }).__unmocked;
  if (unmocked && info.status === 'passed') expect(unmocked).toEqual([]);
});

async function setup(page: Page, opts: MockOpts = {}): Promise<Mock> {
  await seedAuth(page);
  const m = await mockApi(page, opts);
  (page as unknown as { __unmocked?: string[] }).__unmocked = m.unmocked;
  return m;
}

test.describe('Builder — comparaciones en el formulario (#388)', () => {
  test('E1: Revenue growth 3M > Revenue growth 12M viaja igual a resolve-universe, al guardado y al backtest', async ({ page }) => {
    const m = await setup(page);
    await openNew(page, 'E2E 388 E1');
    const box = additionalRulesBox(page);
    await addComparison(page, box, 'Revenue growth 3M', OP.gt, { field: 'Revenue growth 12M' });

    const chip = box.getByTestId('sb-comparison');
    await expect(chip).toHaveCount(1);
    await expect(chip).toContainText('Revenue growth 3M > Revenue growth 12M');

    const clause = [{ left: 'revenue_growth_3m', op: 'gt', right_field: 'revenue_growth_12m' }];
    await expect
      .poll(() =>
        m.calls.some(
          (c) =>
            c.path.endsWith('/resolve-universe') &&
            JSON.stringify((c.body?.universe as Record<string, unknown>)?.comparisons) === JSON.stringify(clause),
        ),
      )
      .toBe(true);

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual(clause);
    await expect(page.getByTestId('sb-results')).toBeVisible();
    // El backtest corre la estrategia recién creada con esa spec.
    expect(m.calls.some((c) => c.method === 'POST' && c.path.endsWith('/strategies/new-1/backtest'))).toBe(true);
  });

  test('E2: P/E ratio < 10 → right_value 10; Revenue growth 3M ≥ 15 → 0.15', async ({ page }) => {
    const m = await setup(page);
    await openNew(page, 'E2E 388 E2');
    const box = additionalRulesBox(page);
    await addComparison(page, box, 'P/E ratio', OP.lt, { value: '10' });
    await addComparison(page, box, 'Revenue growth 3M', OP.gte, { value: '15' });
    await expect(box.getByTestId('sb-comparison').nth(0)).toContainText('P/E ratio < 10');
    await expect(box.getByTestId('sb-comparison').nth(1)).toContainText('Revenue growth 3M ≥ 15 %');

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual([
      { left: 'pe_ratio', op: 'lt', right_value: 10 },
      { left: 'revenue_growth_3m', op: 'gte', right_value: 0.15 },
    ]);
  });

  test('E3: abrir con comparaciones, cambiar el operador y guardar; borrar y guardar', async ({ page }) => {
    const stored = [
      { left: 'revenue_growth_3m', op: 'gt', right_field: 'revenue_growth_12m' },
      { left: 'gross_margin', op: 'gte', right_value: '0.3' },
    ];
    const m = await setup(page, { rows: [strategyRow('sid-e3', 'E2E 388 E3', { universe: { comparisons: stored } })] });
    await openEdit(page, 'E2E 388 E3');
    const box = additionalRulesBox(page);
    await expect(box.getByTestId('sb-comparison')).toHaveCount(2);
    await expect(box.getByTestId('sb-comparison').nth(1)).toContainText('Gross margin ≥ 30 %');

    await box.getByRole('button', { name: /^Edit comparison Revenue growth 3M > Revenue growth 12M/ }).click();
    const d = dialog(page);
    await expect(d.getByLabel('Field', { exact: true })).toHaveValue('revenue_growth_3m');
    await expect(d.getByRole('radio', { name: OP.gt, exact: true })).toBeChecked();
    await expect(d.getByRole('radio', { name: 'Another field' })).toBeChecked();
    await expect(d.getByLabel('Field to compare with')).toHaveValue('revenue_growth_12m');
    await d.getByRole('radio', { name: OP.lte, exact: true }).check();
    await expect(d.getByTestId('sb-cmp-preview')).toHaveText('Revenue growth 3M ≤ Revenue growth 12M');
    await d.getByRole('button', { name: 'Apply' }).click();

    let spec = await saveAndPut(page, m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual([
      { left: 'revenue_growth_3m', op: 'lte', right_field: 'revenue_growth_12m' },
      { left: 'gross_margin', op: 'gte', right_value: 0.3 },
    ]);

    // Borrar las dos y guardar: la clave desaparece.
    await page.getByRole('button', { name: /Edit/ }).first().click();
    await expect(additionalRulesBox(page).getByTestId('sb-comparison')).toHaveCount(2);
    const box2 = additionalRulesBox(page);
    await box2.getByRole('button', { name: 'Remove comparison Gross margin ≥ 30 %' }).click();
    await box2.getByRole('button', { name: 'Remove comparison Revenue growth 3M ≤ Revenue growth 12M' }).click();
    await expect(box2.getByTestId('sb-comparison')).toHaveCount(0);
    spec = await saveAndPut(page, m);
    expect('comparisons' in (spec.universe as Record<string, unknown>)).toBe(false);
  });

  test('E4: comparación en un OR — creada dentro del grupo y agrupando reglas sueltas', async ({ page }) => {
    const m = await setup(page);
    await openNew(page, 'E2E 388 E4');
    const box = additionalRulesBox(page);

    // Camino 1: dentro de un grupo nuevo (los huecos del borrador ofrecen «Comparison…»).
    await box.getByTestId('sb-or-new').click();
    await box.getByTestId('sb-or-draft-slot-0').selectOption({ label: 'Comparison…' });
    await fillComparison(page, 'Return 3M', OP.gt, { field: 'Return 12M' });
    await box.getByTestId('sb-or-draft-slot-1').selectOption({ label: 'Rating' });
    await page.getByRole('dialog').getByLabel('Minimum').fill('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click();
    const group = box.locator('.sb-or-group');
    await expect(group).toHaveCount(1);
    await expect(group.getByTestId('sb-or-comparison')).toContainText('Return 3M > Return 12M');
    // y el «+ OR…» de un grupo ya hecho también: P/E ratio < 10 como tercera alternativa.
    await group.getByLabel('Add alternative to OR group').selectOption({ label: 'Comparison…' });
    await fillComparison(page, 'P/E ratio', OP.lt, { value: '10' });
    await expect(group.getByTestId('sb-or-comparison')).toHaveCount(2);

    // Camino 2: dos comparaciones sueltas sobre el MISMO campo, agrupadas.
    await addComparison(page, box, 'Gross margin', OP.gt, { value: '40' });
    await addComparison(page, box, 'Gross margin', OP.lt, { value: '10' });
    await box.getByRole('checkbox', { name: 'Select Gross margin > 40 % to combine with OR' }).check();
    await box.getByRole('checkbox', { name: 'Select Gross margin < 10 % to combine with OR' }).check();
    await box.getByRole('button', { name: 'Group 2 as OR' }).click();
    await expect(box.locator('.sb-or-group')).toHaveCount(2);
    await expect(box.getByTestId('sb-comparison')).toHaveCount(0);

    // Editar una alternativa comparación dentro del grupo.
    await box.locator('.sb-or-group').nth(1).getByRole('button', { name: /^Edit comparison Gross margin < 10/ }).click();
    await dialog(page).getByLabel('Value').fill('5');
    await dialog(page).getByRole('button', { name: 'Apply' }).click();

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).any_of).toEqual([
      {
        options: [
          { comparisons: [{ left: 'return_3m', op: 'gt', right_field: 'return_12m' }] },
          { rating: { min: 2 } },
          { comparisons: [{ left: 'pe_ratio', op: 'lt', right_value: 10 }] },
        ],
      },
      {
        options: [
          { comparisons: [{ left: 'gross_margin', op: 'gt', right_value: 0.4 }] },
          { comparisons: [{ left: 'gross_margin', op: 'lt', right_value: 0.05 }] },
        ],
      },
    ]);
    expect('comparisons' in (spec.universe as Record<string, unknown>)).toBe(false);
  });

  test('E5: solo se ofrecen los campos del mismo grupo; sin grupo, solo número', async ({ page }) => {
    await setup(page);
    await openNew(page, 'E2E 388 E5');
    await additionalRulesBox(page).getByRole('button', { name: 'Comparison', exact: true }).click();
    const d = dialog(page);
    const left = d.getByLabel('Field', { exact: true });
    const right = d.getByLabel('Field to compare with');
    const anotherField = d.getByRole('radio', { name: 'Another field' });

    // Market cap: el backend lo lista (solo número) pero el formulario no lo ofrece.
    await expect(left.locator('option', { hasText: /^Market cap$/ })).toHaveCount(0);

    await left.selectOption({ label: 'Return 3M' });
    await anotherField.check();
    const rightOpts = await right.locator('option').allTextContents();
    expect(rightOpts).toContain('Return 12M');
    expect(rightOpts).not.toContain('Revenue growth 3M');
    expect(rightOpts).not.toContain('Return 3M');

    await left.selectOption({ label: 'ADX' });
    // ADX no está en el grupo de Return: el campo derecho se limpió.
    await expect(right).toHaveValue('');
    expect(await right.locator('option').allTextContents()).toContain('ADXR');
    await right.selectOption({ label: 'ADXR' });
    await expect(d.getByRole('button', { name: 'Apply' })).toBeEnabled();

    // ADXR → ADX conserva el derecho si sigue en el grupo: elegir ADXR a la izquierda
    // deja ADXR fuera (no contra sí mismo) → se limpia.
    await left.selectOption({ label: 'ADXR' });
    await expect(right).toHaveValue('');
    await expect(d.getByRole('button', { name: 'Apply' })).toBeDisabled();

    await left.selectOption({ label: 'Rating' });
    await expect(anotherField).toBeDisabled();
    await expect(d.getByRole('radio', { name: 'Number' })).toBeChecked();
    await expect(d.getByText('This field can only be compared with a number')).toBeVisible();
    await expect(d.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await d.getByLabel('Value').fill('1');
    await expect(d.getByRole('button', { name: 'Apply' })).toBeEnabled();

    // Mantener el derecho al cambiar a un campo del mismo grupo.
    await left.selectOption({ label: 'Return 1M' });
    await anotherField.check();
    await right.selectOption({ label: 'Return 6M' });
    await left.selectOption({ label: 'Return 3M' });
    await expect(right).toHaveValue('return_6m');
  });

  test('E6: catálogo con 500 → se compara contra número y se explica el resto', async ({ page }) => {
    const m = await setup(page, { catalog: 'fail' });
    await openNew(page, 'E2E 388 E6');
    const box = additionalRulesBox(page);
    await box.getByRole('button', { name: 'Comparison', exact: true }).click();
    const d = dialog(page);
    await d.getByLabel('Field', { exact: true }).selectOption({ label: 'P/E ratio' });
    await expect(d.getByRole('radio', { name: 'Another field' })).toBeDisabled();
    await expect(d.getByTestId('sb-cmp-field-why')).toContainText(/couldn.t be loaded/i);
    await d.getByRole('radio', { name: OP.lt, exact: true }).check();
    await d.getByLabel('Value').fill('10');
    await d.getByRole('button', { name: 'Apply' }).click();
    await expect(box.getByTestId('sb-comparison')).toContainText('P/E ratio < 10');

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual([{ left: 'pe_ratio', op: 'lt', right_value: 10 }]);
  });

  test('E7: un 422 del backend se ve junto a la sección', async ({ page }) => {
    const msg = "Value error, comparación: 'news_score' necesita NEWS_INDICATOR_HISTORY_FROM";
    const m = await setup(page, {
      createError: {
        status: 422,
        json: { detail: [{ type: 'value_error', loc: ['body', 'spec', 'selection_filters', 'comparisons', 0], msg, input: {} }] },
      },
    });
    await openNew(page, 'E2E 388 E7');
    const sel = selectionBox(page);
    await addComparison(page, sel, 'News score', OP.gt, { value: '20' });
    await page.getByRole('button', { name: 'Save & backtest' }).click();

    // Vuelve al formulario con lo que había y el mensaje en «Selection rules».
    const err = sel.getByTestId('sb-server-error');
    await expect(err).toBeVisible();
    await expect(err).toContainText("comparación: 'news_score' necesita NEWS_INDICATOR_HISTORY_FROM");
    await expect(sel.getByTestId('sb-comparison')).toContainText('News score > 20');
    await expect(additionalRulesBox(page).getByTestId('sb-server-error')).toHaveCount(0);
    await expect(page.getByTestId('sb-results')).toHaveCount(0);

    // Reintentar (el mock ya acepta): crea la estrategia.
    await page.getByRole('button', { name: 'Save & backtest' }).click();
    await expect(page.getByTestId('sb-results')).toBeVisible();
    const creates = m.calls.filter((c) => c.method === 'POST' && /\/strategies\/?$/.test(c.path));
    expect(creates).toHaveLength(2);
    expect((creates[1].body?.spec as Record<string, unknown>).selection_filters).toEqual({
      comparisons: [{ left: 'news_score', op: 'gt', right_value: 20 }],
    });
  });

  test('E7b: un basket que ya no existe se explica en texto, sin el código interno', async ({ page }) => {
    await setup(page, {
      createError: {
        status: 422,
        json: { detail: { code: 'basket_not_found', basket_id: '33333333-3333-3333-3333-333333333333' } },
      },
    });
    await openNew(page, 'E2E 388 E7b');
    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const err = page.getByTestId('sb-server-error');
    await expect(err).toHaveCount(1);
    await expect(err).toContainText('basket no longer exists');
    await expect(err).not.toContainText('basket_not_found');
  });

  test('E8: selection_filters y hold_filters, con «Copy from universe» y la marca de diferencias', async ({ page }) => {
    const m = await setup(page);
    await openNew(page, 'E2E 388 E8');
    await addComparison(page, additionalRulesBox(page), 'Return 3M', OP.gt, { field: 'Return 12M' });
    await addComparison(page, selectionBox(page), 'Sharpe 6M', OP.gte, { field: 'Sharpe 12M' });

    await expandHold(page);
    const hold = holdPanel(page);
    await hold.getByTestId('sb-hold-copy-universe').click();
    await expect(hold.getByTestId('sb-comparison')).toContainText('Return 3M > Return 12M');
    await expect(hold.getByTestId('sb-comparison')).toHaveAttribute('data-differs', 'false');
    // Editar la copia no toca la del universo (ids nuevos) y se marca como distinta.
    await hold.getByRole('button', { name: /^Edit comparison Return 3M > Return 12M/ }).click();
    await dialog(page).getByRole('radio', { name: OP.gte, exact: true }).check();
    await dialog(page).getByRole('button', { name: 'Apply' }).click();
    await expect(hold.getByTestId('sb-comparison')).toHaveAttribute('data-differs', 'true');
    await expect(additionalRulesBox(page).getByTestId('sb-comparison')).toContainText('Return 3M > Return 12M');
    await addComparison(page, hold, 'Close', OP.gt, { field: 'Open' });

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual([
      { left: 'return_3m', op: 'gt', right_field: 'return_12m' },
    ]);
    expect(spec.selection_filters).toEqual({ comparisons: [{ left: 'sharpe_6m', op: 'gte', right_field: 'sharpe_12m' }] });
    // «Copy from universe» trae también el país (comportamiento de #310).
    expect(spec.hold_filters).toEqual({
      country: ['US'],
      comparisons: [
        { left: 'return_3m', op: 'gte', right_field: 'return_12m' },
        { left: 'close', op: 'gt', right_field: 'open' },
      ],
    });
  });

  test('E9: viewer ve las comparaciones sin poder editarlas', async ({ page }) => {
    const SID = '33333333-3333-3333-3333-333333333333';
    const row = {
      ...strategyRow(SID, 'E2E 388 E9', {
        universe: {
          comparisons: [{ left: 'return_3m', op: 'gt', right_field: 'return_12m' }],
          any_of: [{ options: [{ comparisons: [{ left: 'pe_ratio', op: 'lt', right_value: '10' }] }, { rating: { min: 2 } }] }],
        },
      }),
      permission: 'viewer',
      owner_email: 'luis@example.com',
    };
    const m = await setup(page, { shared: [row] });
    await page.goto('/dashboard/builder');
    await page.getByRole('region', { name: 'Shared with me' }).locator('.sb-card', { hasText: 'E2E 388 E9' }).click();
    await expect(page.getByTestId('sb-readonly-banner')).toBeVisible();
    const box = additionalRulesBox(page);
    await expect(box.getByTestId('sb-comparison')).toContainText('Return 3M > Return 12M');
    await expect(box.getByTestId('sb-or-comparison')).toContainText('P/E ratio < 10');
    for (const b of await box.getByRole('button').all()) await expect(b).toBeDisabled();
    await expect(box.getByRole('button', { name: 'Comparison', exact: true })).toBeDisabled();
    await box.getByTestId('sb-comparison').click({ force: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(m.calls.filter((c) => c.method === 'PUT' || (c.method === 'POST' && /\/strategies\/?$/.test(c.path)))).toEqual([]);
  });

  test('E10: el flujo completo con teclado y todos los controles con nombre accesible', async ({ page }) => {
    const m = await setup(page);
    await openNew(page, 'E2E 388 E10');
    const box = additionalRulesBox(page);
    const opener = box.getByRole('button', { name: 'Comparison', exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    const d = dialog(page);
    await expect(d).toBeVisible();
    // Foco inicial en «Field».
    await expect(d.getByLabel('Field', { exact: true })).toBeFocused();

    // Escape cierra y devuelve el foco al botón que lo abrió.
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await expect(opener).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(d.getByLabel('Field', { exact: true })).toBeFocused();
    // Todos los controles del modal tienen nombre accesible.
    const unnamed = await d.evaluate((root) => {
      const els = Array.from(root.querySelectorAll<HTMLElement>('input, select, button, [role="radio"], [role="radiogroup"]'));
      return els
        .filter((el) => {
          const label =
            el.getAttribute('aria-label') ||
            (el.getAttribute('aria-labelledby') ?? '')
              .split(' ')
              .map((id) => document.getElementById(id)?.textContent ?? '')
              .join('')
              .trim() ||
            ((el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim() ||
            (el.tagName === 'BUTTON' ? (el.textContent ?? '').trim() : '');
          return !label;
        })
        .map((el) => el.outerHTML.slice(0, 80));
    });
    expect(unnamed).toEqual([]);
    await expect(d.getByRole('radiogroup', { name: 'Condition' })).toBeVisible();
    await expect(d.getByRole('radiogroup', { name: 'Compare with' })).toBeVisible();

    // Elegir el campo con teclado.
    await d.getByLabel('Field', { exact: true }).selectOption('return_3m');
    // Operadores: Tab entra al grupo, las flechas lo recorren.
    await page.keyboard.press('Tab');
    await expect(d.getByRole('radio', { name: OP.gt, exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(d.getByRole('radio', { name: OP.gte, exact: true })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(d.getByRole('radio', { name: OP.lt, exact: true })).toBeChecked();
    // «Compare with»: Tab y flecha hasta «Another field».
    await page.keyboard.press('Tab');
    await expect(d.getByRole('radio', { name: 'Number' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(d.getByRole('radio', { name: 'Another field' })).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(d.getByLabel('Field to compare with')).toBeFocused();
    await d.getByLabel('Field to compare with').selectOption('return_12m');
    await expect(d.getByTestId('sb-cmp-preview')).toHaveText('Return 3M < Return 12M');
    // Tab hasta Apply y Enter.
    for (let i = 0; i < 5; i += 1) {
      if (await d.getByRole('button', { name: 'Apply' }).evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(d.getByRole('button', { name: 'Apply' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(d).toHaveCount(0);
    await expect(opener).toBeFocused();

    // Reabrir desde el chip con teclado y borrar con su botón.
    const chip = box.getByRole('button', { name: /^Edit comparison Return 3M < Return 12M/ });
    await chip.focus();
    await page.keyboard.press('Enter');
    await expect(d).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chip).toBeFocused();

    await page.getByRole('button', { name: 'Save & backtest' }).click();
    const spec = await postedSpec(m);
    expect((spec.universe as Record<string, unknown>).comparisons).toEqual([
      { left: 'return_3m', op: 'lt', right_field: 'return_12m' },
    ]);
  });
});
