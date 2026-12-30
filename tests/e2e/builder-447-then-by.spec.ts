import { test, expect, type Locator, type Page, type Route } from '@playwright/test';

/**
 * E2E issue #447 (HU4 de la épica #440) — filas «Then by» en el builder y
 * columnas de desempate en el selection trace. API simulada con `page.route`
 * contra el contrato de `docs/loops-history/ranking-cascade-epic-plan.md`
 * (repo backend): `selection.then_by` (0–3 `{field, order}`; ausente = vacío),
 * violaciones del linter en `selection.then_by[<i>]` (con sufijo opcional
 * `[news_history]` / `[market_history]`) y, en el trace, `then_by` +
 * `tiebreak_values` por fila (aditivos: una API anterior no los trae).
 *
 * Oráculo (docs/loops-history/issue-447/design.md):
 *  E1: añadir dos claves, guardar y comprobar `selection.then_by` en el POST;
 *  E2: una estrategia guardada con dos claves se abre con las dos filas; quitar
 *      una y guardar (PUT);
 *  E3: con tres filas no hay control para añadir otra;
 *  E4: cambiar «Rank by» al campo de una fila la elimina;
 *  E5: un error del linter en `selection.then_by[1]` (con y sin sufijo) aparece
 *      en la segunda fila;
 *  E6: una estrategia sin claves se guarda sin `then_by` (nueva y editada);
 *  E7: Colombia: las filas no ofrecen los campos sin historia colombiana;
 *  E8: el trace con `tiebreak_values` muestra columnas y encabezado; sin ellos
 *      se ve como antes;
 *  E9: el resumen de la lista dice «rank by rating, then sharpe_6m».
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

type ThenBy = { field: string; order: 'asc' | 'desc' }[];

const BASE_SPEC = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe: { country: ['US'] } as Record<string, unknown>,
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 10 } as Record<string, unknown>,
  weighting: { method: 'equal' },
  rebalance: { cadence: 'monthly' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2019-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
};

/** A stored strategy; without `thenBy` its spec has NO `then_by` key — the
 *  way the backend stores a strategy without tiebreak keys. */
function strategyRow(sid: string, name: string, thenBy?: ThenBy) {
  return {
    strategy_id: sid,
    name,
    description: null,
    latest_version: 1,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
    spec: {
      ...BASE_SPEC,
      selection: thenBy ? { ...BASE_SPEC.selection, then_by: thenBy } : BASE_SPEC.selection,
    },
    template_slug: null,
    template_version: null,
  };
}

const TWO_KEYS: ThenBy = [
  { field: 'sharpe_6m', order: 'desc' },
  { field: 'market_cap', order: 'asc' },
];
const TWO_ROW = strategyRow('sid-two', 'E2E 447 Two Keys', TWO_KEYS);
const PLAIN_ROW = strategyRow('sid-plain', 'E2E 447 No Keys');

/** Texto de `PITLintError` tal como llega en `GET /backtests/{id}` → `error`. */
const lintError = (location: string, field: string, reason: string) =>
  'internal error: spec is not point-in-time-safe for a backtest:\n' +
  `  - ${location}: '${field}' (source 'x') — ${reason}`;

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
  opts: {
    list?: Record<string, unknown>[];
    jobs?: Record<string, Record<string, unknown>>;
    trace?: Record<string, unknown>;
  } = {},
): Promise<{ calls: Recorded[] }> {
  const calls: Recorded[] = [];
  await page.route((url) => /^(\/api\/v1)?\/baskets(\/|$)/.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    return route.fulfill({ json: [] });
  });
  await page.route((url) => /^(\/api\/v1)?\/backtests\//.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '');
    if (path.endsWith('/selection-trace')) {
      return opts.trace
        ? route.fulfill({ json: opts.trace })
        : route.fulfill({ status: 500, json: { detail: 'no trace mocked' } });
    }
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
      const done = opts.jobs?.[`job-${sid}`]?.status === 'done';
      return route.fulfill({ json: { job_id: `job-${sid}`, status: done ? 'done' : 'queued', cached: false } });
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

async function openEdit(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: name }).locator('button[title="Edit"]').click();
  await expect(page.getByTestId('sb-form')).toBeVisible();
}

function savedSpecs(calls: Recorded[], method: 'POST' | 'PUT'): Record<string, unknown>[] {
  return calls
    .filter(
      (x) =>
        x.method === method &&
        (method === 'POST' ? x.path.endsWith('/strategies/') : /\/strategies\/[^/]+$/.test(x.path)),
    )
    .map((c) => c.body?.spec as Record<string, unknown>);
}

const selectionOf = (spec: Record<string, unknown>) => spec.selection as Record<string, unknown>;

async function saveAndGetSelection(
  page: Page,
  calls: Recorded[],
  method: 'POST' | 'PUT',
): Promise<Record<string, unknown>> {
  const before = savedSpecs(calls, method).length;
  await page.getByRole('button', { name: /Save & backtest/ }).click();
  await expect.poll(() => savedSpecs(calls, method).length).toBe(before + 1);
  return selectionOf(savedSpecs(calls, method)[before]);
}

const rows = (page: Page): Locator => page.locator('[data-testid^="sb-then-by-row-"]');
const field = (page: Page, i: number): Locator => page.getByTestId(`sb-then-by-field-${i}`);
const order = (page: Page, i: number): Locator => page.getByTestId(`sb-then-by-order-${i}`);
const addBtn = (page: Page): Locator => page.getByTestId('sb-then-by-add');
const optionValues = (select: Locator): Promise<string[]> =>
  select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

test.describe('Builder — claves «Then by» del ranking (#447)', () => {
  test('E1 — añadir dos claves y guardar: el POST lleva selection.then_by', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page);
    await openNew(page, 'E2E 447 E1');

    // A fresh form: no rows, the Add control and the fixed helper text.
    await expect(page.getByTestId('sb-then-by')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId('sb-then-by-hint')).toHaveText('Ties are finally broken by ticker (A→Z)');
    // Sharpe 6M is a ranking key, in «Rank by» too.
    await expect(page.getByTestId('sb-rank-by').locator('option[value="sharpe_6m"]')).toHaveText('Sharpe 6M');

    await addBtn(page).click();
    await expect(rows(page)).toHaveCount(1);
    // The options leave out the «Rank by» field (rating).
    expect(await optionValues(field(page, 0))).not.toContain('rating');
    await field(page, 0).selectOption('sharpe_6m');
    await expect(order(page, 0)).toHaveValue('desc');

    await addBtn(page).click();
    await expect(rows(page)).toHaveCount(2);
    // …and the fields of the other rows.
    const second = await optionValues(field(page, 1));
    expect(second).not.toContain('rating');
    expect(second).not.toContain('sharpe_6m');
    await field(page, 1).selectOption('market_cap');
    await order(page, 1).selectOption('asc');
    expect(await optionValues(field(page, 0))).not.toContain('market_cap');
    // The helper text stays under the last row.
    await expect(page.getByTestId('sb-then-by-hint')).toHaveText('Ties are finally broken by ticker (A→Z)');

    const selection = await saveAndGetSelection(page, calls, 'POST');
    expect(selection.then_by).toEqual(TWO_KEYS);
    expect(selection.sort_by).toBe('rating');
  });

  test('E2 — una estrategia guardada con dos claves se abre con las dos filas; quitar una', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [TWO_ROW] });
    await openEdit(page, 'E2E 447 Two Keys');

    await expect(rows(page)).toHaveCount(2);
    await expect(field(page, 0)).toHaveValue('sharpe_6m');
    await expect(order(page, 0)).toHaveValue('desc');
    await expect(field(page, 1)).toHaveValue('market_cap');
    await expect(order(page, 1)).toHaveValue('asc');

    // Saved untouched: the same two keys go back.
    expect((await saveAndGetSelection(page, calls, 'PUT')).then_by).toEqual(TWO_KEYS);

    // Back in the form: remove the first row — the second moves up.
    await openEdit(page, 'E2E 447 Two Keys');
    await page.getByTestId('sb-then-by-remove-0').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(field(page, 0)).toHaveValue('market_cap');
    await expect(order(page, 0)).toHaveValue('asc');
    expect((await saveAndGetSelection(page, calls, 'PUT')).then_by).toEqual([TWO_KEYS[1]]);

    // Removing the last one too: the key is not sent at all.
    await openEdit(page, 'E2E 447 Two Keys');
    await page.getByTestId('sb-then-by-remove-1').click();
    await page.getByTestId('sb-then-by-remove-0').click();
    await expect(rows(page)).toHaveCount(0);
    expect('then_by' in (await saveAndGetSelection(page, calls, 'PUT'))).toBe(false);
  });

  test('E3 — con tres filas no hay «Add»', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [TWO_ROW] });
    await openEdit(page, 'E2E 447 Two Keys');

    await expect(addBtn(page)).toBeVisible();
    await addBtn(page).click();
    await expect(rows(page)).toHaveCount(3);
    await expect(addBtn(page)).toHaveCount(0);
    await expect(page.getByTestId('sb-then-by-hint')).toBeVisible();
    await field(page, 2).selectOption('adx');

    const selection = await saveAndGetSelection(page, calls, 'PUT');
    expect(selection.then_by).toEqual([...TWO_KEYS, { field: 'adx', order: 'desc' }]);

    // Removing one brings it back.
    await openEdit(page, 'E2E 447 Two Keys');
    await addBtn(page).click();
    await expect(addBtn(page)).toHaveCount(0);
    await page.getByTestId('sb-then-by-remove-2').click();
    await expect(rows(page)).toHaveCount(2);
    await expect(addBtn(page)).toBeVisible();
  });

  test('E4 — cambiar «Rank by» al campo de una fila elimina esa fila', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [TWO_ROW] });
    await openEdit(page, 'E2E 447 Two Keys');
    await expect(rows(page)).toHaveCount(2);

    await page.getByTestId('sb-rank-by').selectOption('sharpe_6m');
    await expect(rows(page)).toHaveCount(1);
    await expect(field(page, 0)).toHaveValue('market_cap');
    // The old «Rank by» field is free again for a row; the new one is not.
    const opts = await optionValues(field(page, 0));
    expect(opts).toContain('rating');
    expect(opts).not.toContain('sharpe_6m');

    const selection = await saveAndGetSelection(page, calls, 'PUT');
    expect(selection.sort_by).toBe('sharpe_6m');
    expect(selection.then_by).toEqual([TWO_KEYS[1]]);
  });

  for (const [label, location] of [
    ['sin sufijo', 'selection.then_by[1]'],
    ['con sufijo [news_history]', 'selection.then_by[1][news_history]'],
    ['con sufijo [market_history]', 'selection.then_by[1][market_history]'],
  ] as const) {
    test(`E5 — un error del linter en ${location} (${label}) aparece en la segunda fila`, async ({ page }) => {
      await seedAuth(page);
      const { calls } = await mockApi(page, {
        list: [TWO_ROW],
        jobs: {
          'job-sid-two': {
            job_id: 'job-sid-two',
            status: 'error',
            error: lintError(location, 'market_cap', 'sin historia antes de 2015-01-01'),
            result: null,
          },
        },
      });
      await openEdit(page, 'E2E 447 Two Keys');
      await page.getByRole('button', { name: /Save & backtest/ }).click();
      await expect.poll(() => savedSpecs(calls, 'PUT').length).toBe(1);

      // Back in the form, the reason inside the SECOND row and nowhere else.
      const err = page.getByTestId('sb-lint-error-thenBy.1');
      await expect(err).toBeVisible();
      await expect(err).toContainText('Market Cap');
      await expect(err).toContainText('2015-01-01');
      await expect(page.getByTestId('sb-then-by-row-1').getByTestId('sb-lint-error-thenBy.1')).toBeVisible();
      await expect(page.getByTestId('sb-then-by-row-0').locator('[data-testid^="sb-lint-error-"]')).toHaveCount(0);
      await expect(page.getByTestId('sb-lint-error-sortBy')).toHaveCount(0);
      await expect(page.getByTestId('sb-lint-banner')).toBeVisible();
      await expect(rows(page)).toHaveCount(2);

      // Editing that row clears its error.
      await field(page, 1).selectOption('adx');
      await expect(page.getByTestId('sb-lint-error-thenBy.1')).toHaveCount(0);
    });
  }

  test('E6 — una estrategia sin claves se guarda sin then_by (nueva y editada)', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [PLAIN_ROW] });

    // Stored without the key: loads with no rows and saves the same selection
    // the builder sent before the feature — no `then_by` key at all.
    await openEdit(page, 'E2E 447 No Keys');
    await expect(rows(page)).toHaveCount(0);
    const put = await saveAndGetSelection(page, calls, 'PUT');
    expect(JSON.stringify(put)).toBe(
      JSON.stringify({ sort_by: 'rating', sort_order: 'desc', top_n: 10, per_sector: null }),
    );

    // A new strategy with a row added and removed again: same.
    await openNew(page, 'E2E 447 E6');
    await addBtn(page).click();
    await page.getByTestId('sb-then-by-remove-0').click();
    const post = await saveAndGetSelection(page, calls, 'POST');
    expect(JSON.stringify(post)).toBe(
      JSON.stringify({ sort_by: 'rating', sort_order: 'desc', top_n: 25, per_sector: null }),
    );
    expect(JSON.stringify(calls.filter((c) => c.body).map((c) => c.body))).not.toContain('then_by');
  });

  test('E7 — Colombia: las filas no ofrecen los campos sin historia colombiana', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await openNew(page, 'E2E 447 E7');
    await addBtn(page).click();
    expect(await optionValues(field(page, 0))).toEqual(expect.arrayContaining(['news_score', 'market_cap', 'sharpe_6m']));

    await page.getByTestId('sb-market-CO').check();
    await expect(page.getByTestId('sb-market-CO')).toBeChecked();
    const co = await optionValues(field(page, 0));
    expect(co).not.toContain('news_score');
    expect(co).not.toContain('market_cap');
    expect(co).toContain('sharpe_6m');

    // A row on a hidden field is one of the things the switch removes.
    await page.getByTestId('sb-market-US').check();
    await field(page, 0).selectOption('market_cap');
    await page.getByTestId('sb-market-CO').click();
    await expect(page.getByTestId('sb-market-dialog')).toBeVisible();
    await expect(page.getByTestId('sb-market-conflict')).toHaveText(['Then by: Market Cap']);
    await page.getByTestId('sb-market-confirm').click();
    await expect(rows(page)).toHaveCount(0);
  });

  test('E9 — el resumen de la lista dice «rank by rating, then sharpe_6m»', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, { list: [strategyRow('sid-one', 'E2E 447 One Key', [TWO_KEYS[0]]), PLAIN_ROW] });
    await page.goto('/dashboard/builder');
    await expect(page.locator('.sb-card', { hasText: 'E2E 447 One Key' }).locator('.sb-card-desc')).toHaveText(
      'Top 10 · rank by rating, then sharpe_6m · monthly',
    );
    await expect(page.locator('.sb-card', { hasText: 'E2E 447 No Keys' }).locator('.sb-card-desc')).toHaveText(
      'Top 10 · rank by rating · monthly',
    );
  });
});

// ------------------------------------------------------------------ trace --

const DONE_JOB = {
  job_id: 'job-sid-two',
  status: 'done',
  error: null,
  result: {
    metrics: {
      total_return: 0.12, cagr: 0.25, volatility: 0.18, sharpe: 1.4, sortino: 1.9,
      calmar: 2.1, max_drawdown: -0.08, alpha: 0.01, beta: 1.02, n_trades: 12,
      n_rebalances: 3, is_sharpe: 1.5, oos_sharpe: 1.2,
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

function traceRow(
  ticker: string,
  rank: number,
  score: number,
  exit: string | null,
  tiebreak?: Record<string, number | null>,
) {
  return {
    symbol_id: `sym-${ticker}`,
    ticker,
    name: `${ticker} Inc.`,
    sector: 'Technology',
    score,
    rank,
    exit_stage: exit,
    reason: exit ? 'top_n_cut' : null,
    weight_pct: exit ? null : 50,
    ...(tiebreak ? { tiebreak_values: tiebreak } : {}),
  };
}

const TRACE_STAGES = [
  { key: 'universe', count: 3, dropped_from_prev: 10, applies: true },
  { key: 'selection_rules', count: 3, dropped_from_prev: 0, applies: false },
  { key: 'ranking', count: 2, dropped_from_prev: 1, applies: true },
  { key: 'weighting', count: 2, dropped_from_prev: 0, applies: false },
  { key: 'execution', count: 2, dropped_from_prev: 0, applies: true },
];

/** The trace of an API older than the tiebreak keys: no `then_by`, no
 *  `tiebreak_values`. */
const OLD_TRACE = {
  as_of: '2026-12-01',
  sort_by: 'rating',
  candidates_count: 13,
  total: 3,
  truncated: false,
  stages: TRACE_STAGES,
  rows: [traceRow('AAA', 1, 3, null), traceRow('BBB', 2, 3, null), traceRow('CCC', 3, 3, 'ranking')],
};

const NEW_TRACE = {
  ...OLD_TRACE,
  then_by: TWO_KEYS,
  rows: [
    traceRow('AAA', 1, 3, null, { sharpe_6m: 1.8349, market_cap: 2500000000 }),
    traceRow('BBB', 2, 3, null, { sharpe_6m: 1.2, market_cap: null }),
    traceRow('CCC', 3, 3, 'ranking', { sharpe_6m: null, market_cap: 900000000 }),
  ],
};

async function openTrace(page: Page, trace: Record<string, unknown>): Promise<void> {
  await seedAuth(page);
  await mockApi(page, { list: [TWO_ROW], jobs: { 'job-sid-two': DONE_JOB }, trace });
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: 'E2E 447 Two Keys' }).locator('button[title="Backtest"]').click();
  await expect(page.getByTestId('sb-results')).toBeVisible();
  await page.getByTestId('sb-tab-selection').click();
  await expect(page.getByTestId('sb-selection-trace')).toBeVisible();
}

const headers = (page: Page) => page.locator('table.tbl thead th');
const cells = (page: Page, ticker: string) =>
  page.locator('table.tbl tbody tr', { hasText: ticker }).locator('td');

test.describe('Builder — columnas de desempate en el selection trace (#447)', () => {
  test('E8a — el trace con tiebreak_values muestra una columna por clave y el encabezado del ranking', async ({ page }) => {
    await openTrace(page, NEW_TRACE);

    await expect(page.getByTestId('sb-trace-ranking-keys')).toHaveText('Rating, then Sharpe 6M, then Market Cap');
    await expect(headers(page)).toHaveText([
      'Ticker', 'Name', 'Sector', 'Rating', 'Sharpe 6M', 'Market Cap', 'Rank', 'Weight', 'Status', 'Reason',
    ]);
    await expect(page.getByTestId('sb-trace-tiebreak-col-sharpe_6m')).toHaveText('Sharpe 6M');
    await expect(page.getByTestId('sb-trace-tiebreak-col-market_cap')).toHaveText('Market Cap');

    // Values formatted like the score column; a missing one is the em dash.
    await expect(cells(page, 'AAA')).toHaveText([
      'AAA', 'AAA Inc.', 'Technology', '3', '1.83', '2500000000', '1', '50.00%', 'In portfolio', '—',
    ]);
    await expect(cells(page, 'BBB').nth(4)).toHaveText('1.20');
    await expect(cells(page, 'BBB').nth(5)).toHaveText('—');

    // The columns stay on every stage of the funnel.
    await page.getByTestId('sb-stage-universe').click();
    await expect(cells(page, 'CCC').nth(4)).toHaveText('—');
    await expect(cells(page, 'CCC').nth(5)).toHaveText('900000000');
  });

  test('E8b — sin then_by ni tiebreak_values (API anterior) el trace se ve como antes', async ({ page }) => {
    await openTrace(page, OLD_TRACE);

    await expect(headers(page)).toHaveText([
      'Ticker', 'Name', 'Sector', 'Rating', 'Rank', 'Weight', 'Status', 'Reason',
    ]);
    await expect(cells(page, 'AAA')).toHaveText([
      'AAA', 'AAA Inc.', 'Technology', '3', '1', '50.00%', 'In portfolio', '—',
    ]);
    await expect(page.getByTestId('sb-trace-ranking-keys')).toHaveCount(0);
    await expect(page.locator('[data-testid^="sb-trace-tiebreak-"]')).toHaveCount(0);
    // The tie warning keeps its wording.
    await expect(page.getByTestId('sb-selection-ties')).toContainText('order within the tie is arbitrary');
    await expect(page.locator('table.tbl tbody tr')).toHaveCount(2);
  });

  test('E8c — then_by sin tiebreak_values en las filas: columnas con el guion, sin romperse', async ({ page }) => {
    await openTrace(page, { ...OLD_TRACE, then_by: [TWO_KEYS[0]] });

    await expect(page.getByTestId('sb-trace-ranking-keys')).toHaveText('Rating, then Sharpe 6M');
    await expect(headers(page)).toHaveText([
      'Ticker', 'Name', 'Sector', 'Rating', 'Sharpe 6M', 'Rank', 'Weight', 'Status', 'Reason',
    ]);
    await expect(cells(page, 'AAA').nth(4)).toHaveText('—');
  });
});
