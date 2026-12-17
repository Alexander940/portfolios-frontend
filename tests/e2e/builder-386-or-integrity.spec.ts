import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * E2E issue #386 (HU4 de la épica #382) — el formulario conserva las
 * alternativas OR completas. API simulada con `page.route` (mismo harness que
 * builder-or-filters.spec.ts); nunca se llama a producción.
 *
 *   E1 editar `Rating` en `(P/E ≤ 10 Y Rating ≥ 2) OR Sector` → el modal abre
 *      con 2 y el guardado lleva el P/E intacto;
 *   E2 quitar el rating → queda `P/E OR Sector`;
 *   E3 una alternativa con tamaño de empresa (no se ofrece en el universo) se
 *      ve en solo lectura y llega al guardado;
 *   E4 desagrupar (o disolver quitando la otra alternativa) con una entrada de
 *      solo lectura → aviso y sin cambios.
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

/** Mocks the builder API. `GET /strategies/` answers with `rows`; PUT/POST are
 *  recorded so a test can assert on the spec that was actually sent. */
async function mockApi(page: Page, rows: Record<string, unknown>[]): Promise<RecordedCall[]> {
  const calls: RecordedCall[] = [];

  await page.route('**/templates/**', (route) => route.fulfill({ json: [] }));
  await page.route('**/templates/', (route) => route.fulfill({ json: [] }));
  await page.route('**/backtests/*', (route) => route.fulfill({ json: DONE_RESULT }));
  await page.route('**/strategies/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/resolve-universe')) {
      await route.fulfill({ json: RESOLVE_UNIVERSE });
      return;
    }
    if (method === 'POST' && url.pathname.endsWith('/backtest')) {
      calls.push({ method, path: url.pathname, body: null });
      await route.fulfill({ json: { job_id: 'j1', status: 'done', cached: false } });
      return;
    }
    if (method === 'PUT') {
      calls.push({ method, path: url.pathname, body: route.request().postDataJSON() });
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
      calls.push({ method, path: url.pathname, body: route.request().postDataJSON() });
      await route.fulfill({
        status: 201,
        json: { strategy_id: 'new-1', version: 1, content_hash: 'dead'.repeat(16) },
      });
      return;
    }
    await route.fulfill({ json: rows });
  });

  return calls;
}

function strategyRow(sid: string, name: string, universe: Record<string, unknown>) {
  return {
    strategy_id: sid,
    name,
    description: null,
    latest_version: 1,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-08-02T00:00:00Z',
    spec: { ...BASE_SPEC, universe: { country: ['US'], ...universe } },
    template_slug: null,
    template_version: null,
  };
}


const additionalRulesBox = (page: Page): Locator =>
  page.locator('.sb-field').filter({ has: page.locator('.sb-field-label', { hasText: /^\s*Additional rules/ }) });

async function openEdit(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: name }).locator('button[title="Edit"]').click();
}

async function saveAndGetUniverse(page: Page, calls: RecordedCall[]): Promise<Record<string, unknown>> {
  await page.getByRole('button', { name: 'Save & backtest' }).click();
  await expect(page.getByTestId('sb-results')).toBeVisible();
  const put = calls.find((c) => c.method === 'PUT');
  expect(put).toBeTruthy();
  return (put?.body?.spec as { universe: Record<string, unknown> }).universe;
}

const MULTI_FIELD = [
  { options: [{ pe_ratio: { max: 10 }, rating: { min: 2 } }, { sector: ['Technology'] }] },
];
const WITH_SIZE = [
  { options: [{ market_cap_category: ['mega'], pe_ratio: { max: 10 } }, { rating: { min: 2 } }] },
];

test.describe('Builder — alternativas OR completas (#386)', () => {
  test('E1: editar Rating en (P/E Y Rating) OR Sector abre con 2 y conserva el P/E', async ({ page }) => {
    await seedAuth(page);
    const calls = await mockApi(page, [strategyRow('sid-e1', 'E2E 386 E1', { any_of: MULTI_FIELD })]);
    await openEdit(page, 'E2E 386 E1');

    const groupBox = additionalRulesBox(page).locator('.sb-or-group');
    await expect(groupBox).toHaveCount(1);
    await groupBox.getByRole('button', { name: /(^|& ?)Rating:/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Minimum')).toHaveValue('2');
    await dialog.getByLabel('Minimum').fill('3');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(dialog).toHaveCount(0);

    await expect(groupBox.getByRole('button', { name: /(^|& ?)P\/E ratio:/ })).toBeVisible();
    const universe = await saveAndGetUniverse(page, calls);
    expect(universe.any_of).toEqual([
      { options: [{ pe_ratio: { max: 10 }, rating: { min: 3 } }, { sector: ['Technology'] }] },
    ]);
  });

  test('E2: quitar el rating deja P/E OR Sector', async ({ page }) => {
    await seedAuth(page);
    const calls = await mockApi(page, [strategyRow('sid-e2', 'E2E 386 E2', { any_of: MULTI_FIELD })]);
    await openEdit(page, 'E2E 386 E2');

    const groupBox = additionalRulesBox(page).locator('.sb-or-group');
    await groupBox.getByRole('button', { name: /(^|& ?)Rating:/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove filter' }).click();

    await expect(groupBox).toHaveCount(1);
    await expect(groupBox.getByRole('button', { name: /(^|& ?)Rating:/ })).toHaveCount(0);
    await expect(groupBox.getByRole('button', { name: /(^|& ?)P\/E ratio:/ })).toBeVisible();
    const universe = await saveAndGetUniverse(page, calls);
    expect(universe.any_of).toEqual([{ options: [{ pe_ratio: { max: 10 } }, { sector: ['Technology'] }] }]);
  });

  test('E3: el tamaño de empresa dentro de una alternativa se ve en solo lectura y se guarda', async ({ page }) => {
    await seedAuth(page);
    const calls = await mockApi(page, [strategyRow('sid-e3', 'E2E 386 E3', { any_of: WITH_SIZE })]);
    await openEdit(page, 'E2E 386 E3');

    const groupBox = additionalRulesBox(page).locator('.sb-or-group');
    await expect(groupBox).toHaveCount(1);
    const opaque = groupBox.getByTestId('sb-or-opaque');
    await expect(opaque).toHaveCount(1);
    await expect(opaque).toContainText('Company size');
    await expect(opaque).toContainText('mega');
    await expect(opaque).toContainText('read-only');
    // Sin botón de edición: es un span, no un botón.
    await expect(groupBox.getByRole('button', { name: /Company size/ })).toHaveCount(0);
    await expect(groupBox.getByTestId('sb-or-opaque-hint')).toBeVisible();
    await expect(groupBox.getByRole('button', { name: /(^|& ?)P\/E ratio:/ })).toBeVisible();

    const universe = await saveAndGetUniverse(page, calls);
    expect(universe.any_of).toEqual(WITH_SIZE);
  });

  test('E4: desagrupar con una entrada de solo lectura avisa y no cambia nada', async ({ page }) => {
    await seedAuth(page);
    const calls = await mockApi(page, [strategyRow('sid-e4', 'E2E 386 E4', { any_of: WITH_SIZE })]);
    await openEdit(page, 'E2E 386 E4');

    const box = additionalRulesBox(page);
    const groupBox = box.locator('.sb-or-group');
    await groupBox.getByRole('button', { name: 'Ungroup' }).click();
    await expect(groupBox.getByTestId('sb-or-notice')).toBeVisible();
    await expect(groupBox.getByTestId('sb-or-notice')).toContainText("Can't ungroup");
    await expect(box.locator('.sb-or-group')).toHaveCount(1);

    // Quitar la OTRA alternativa también disolvería el grupo: mismo bloqueo.
    await groupBox.locator('.sb-or-alt', { hasText: 'Rating' }).getByRole('button', { name: 'Remove alternative' }).click();
    await expect(box.locator('.sb-or-group')).toHaveCount(1);
    await expect(groupBox.getByTestId('sb-or-notice')).toBeVisible();
    await expect(groupBox.getByRole('button', { name: /(^|& ?)Rating:/ })).toBeVisible();

    const universe = await saveAndGetUniverse(page, calls);
    expect(universe.any_of).toEqual(WITH_SIZE);
  });

  test('E5: un Decimal serializado como texto se muestra legible y se guarda idéntico', async ({ page }) => {
    // El backend serializa los Decimal como texto: {"min": "1000000000", "max": null}.
    const DECIMAL_TEXT = [
      {
        options: [
          { market_cap: { min: '1000000000', max: null }, pe_ratio: { max: 10 } },
          { listing_date: { min: '2020-01-01', max: '2024-06-30' } },
        ],
      },
    ];
    await seedAuth(page);
    const calls = await mockApi(page, [strategyRow('sid-e5', 'E2E 386 E5', { any_of: DECIMAL_TEXT })]);
    await openEdit(page, 'E2E 386 E5');

    const groupBox = additionalRulesBox(page).locator('.sb-or-group');
    const cap = groupBox.locator('[data-opaque-key="market_cap"]');
    await expect(cap).toContainText('≥ 1000000000');
    const capText = (await cap.textContent()) ?? '';
    expect(capText).not.toMatch(/[{}"]/);
    const dates = groupBox.locator('[data-opaque-key="listing_date"]');
    await expect(dates).toContainText('2020-01-01 – 2024-06-30');
    expect((await dates.textContent()) ?? '').not.toMatch(/[{}"]/);

    const universe = await saveAndGetUniverse(page, calls);
    expect(JSON.stringify(universe.any_of)).toBe(JSON.stringify(DECIMAL_TEXT));
  });
});
