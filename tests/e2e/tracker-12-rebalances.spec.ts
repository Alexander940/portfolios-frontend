import { test, expect, type Page } from '@playwright/test';

/**
 * E2E for portfolios-backend#362 — sección «Rebalanceos» del tracker: el mismo
 * índice y el mismo detalle que la pestaña del builder (portfolios-backend#278),
 * alimentados por `/strategies/{id}/tracker/rebalances*` (portfolios-backend#360).
 */

const STRATEGY_ID = '33333333-3333-3333-3333-333333333333';
const PORTFOLIO_ID = '66666666-6666-6666-6666-666666666666';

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

const TRACKER = {
  tracker_id: '44444444-4444-4444-4444-444444444444',
  strategy_id: STRATEGY_ID,
  strategy_version_id: '55555555-5555-5555-5555-555555555555',
  portfolio_id: PORTFOLIO_ID,
  status: 'active',
  initial_cash: '100000.00',
  started_at: '2026-05-01',
  last_rebalance_date: '2026-07-01',
  next_rebalance_date: '2026-08-03',
  last_evaluated_date: '2026-07-08',
  force_rebalance: false,
  notifications_enabled: true,
  last_error: null,
  created_at: '2026-05-01T00:00:00Z',
};

function row(seq: number, over: Record<string, unknown>) {
  return {
    seq,
    decision_date: '2026-05-01',
    fill_date: '2026-04-30',
    period_end: '2026-05-29',
    skipped: false,
    period_return: 0.02,
    bench_return: 0.01,
    excess: 0.01,
    max_drawdown: -0.03,
    turnover_pct: 0.25,
    costs: 30,
    n_entries: 2,
    n_exits: 1,
    n_adjust: 3,
    n_stops: 0,
    cash_after: 1200,
    value_after: 101000,
    n_positions_before: 20,
    n_positions_after: 21,
    realized_pnl: 150,
    realized_pnl_rebalance: 150,
    realized_pnl_off_calendar: 0,
    skip_reason: null,
    reason: 'cadence',
    period_open: false,
    reconstructed: false,
    ...over,
  };
}

const ITEMS = [
  row(0, {
    reason: 'initial_materialization',
    reconstructed: true,
    n_exits: 0,
    n_adjust: 0,
    n_entries: 20,
    n_positions_before: 0,
    n_positions_after: 20,
    realized_pnl: 0,
    realized_pnl_rebalance: 0,
  }),
  row(1, {
    decision_date: '2026-06-01',
    fill_date: '2026-05-29',
    period_end: '2026-06-30',
    skipped: true,
    skip_reason: 'within_band',
    turnover_pct: 0,
    costs: 0,
    n_entries: 0,
    n_exits: 0,
    n_adjust: 0,
    period_return: -0.015,
    excess: -0.025,
    realized_pnl: 0,
    realized_pnl_rebalance: 0,
  }),
  row(2, {
    decision_date: '2026-07-01',
    fill_date: '2026-06-30',
    period_end: '2026-07-08',
    period_open: true,
    n_stops: 1,
    period_return: 0.004,
    excess: -0.002,
    realized_pnl: -850,
    realized_pnl_rebalance: 150,
    realized_pnl_off_calendar: -1000,
  }),
];

const INDEX = {
  items: ITEMS,
  total: 3,
  summary: {
    n_executed: 2,
    n_skipped: 1,
    pct_periods_beating_bench: 1 / 3,
    median_turnover_pct: 0.25,
    total_costs: 75,
    best: { seq: 0, decision_date: '2026-05-01', period_return: 0.02 },
    worst: { seq: 1, decision_date: '2026-06-01', period_return: -0.015 },
    total_realized_pnl: -700,
    total_realized_pnl_rebalance: 300,
    total_realized_pnl_off_calendar: -1000,
  },
};

const DETAIL_2 = {
  seq: 2,
  decision_date: '2026-07-01',
  fill_date: '2026-06-30',
  period_end: '2026-07-08',
  skipped: false,
  skip_reason: null,
  reason: 'cadence',
  period_open: true,
  reconstructed: false,
  metrics: {
    period_return: 0.004,
    bench_return: 0.006,
    excess: -0.002,
    max_drawdown: -0.01,
    turnover_pct: 0.25,
    costs: 30,
    n_entries: 1,
    n_exits: 1,
    n_adjust: 0,
    n_stops: 1,
    realized_pnl: -850,
    realized_pnl_rebalance: 150,
    realized_pnl_off_calendar: -1000,
    cash_before: 900,
    cash_after: 1200,
    value_before: 101030,
    value_after: 101000,
    n_positions_before: 2,
    n_positions_after: 2,
    best_contrib: { symbol_id: 'sym-nvda', contribution: 0.004 },
    worst_contrib: { symbol_id: 'sym-msft', contribution: -0.001 },
  },
  positions_before: [
    {
      symbol_id: 'sym-msft', ticker: 'MSFT', shares: 100, price: 500, value: 50000, weight: 0.495,
      entry_date: '2026-05-01', days_held: 60, cost_basis: 480, unrealized_pnl_pct: 0.0417,
      destino: 'mantiene',
    },
    {
      symbol_id: 'sym-intc', ticker: 'INTC', shares: 2000, price: 25, value: 50000, weight: 0.495,
      entry_date: '2026-05-01', days_held: 60, cost_basis: 24.9, unrealized_pnl_pct: 0.004,
      destino: 'sale',
    },
  ],
  positions_after: [
    {
      symbol_id: 'sym-msft', ticker: 'MSFT', shares: 100, price: 500, value: 50000, weight: 0.495,
      target_weight: 0.5, cost_basis: 480, cambio: 'igual', period_return: -0.002, contribution: -0.001,
      exit_date: null, exit_reason: null,
    },
    {
      symbol_id: 'sym-nvda', ticker: 'NVDA', shares: 250, price: 199.2, value: 49800, weight: 0.493,
      target_weight: 0.5, cost_basis: 199.2, cambio: 'nueva', period_return: 0.008, contribution: 0.004,
      exit_date: null, exit_reason: null,
    },
  ],
  trades: [
    {
      symbol_id: 'sym-intc', ticker: 'INTC', date: '2026-06-30', side: 'sell', shares: 2000, price: 25,
      value: 50000, cost: 15, reason: 'left_filters', detail: 'rating >= 1', kind: 'salida',
    },
    {
      symbol_id: 'sym-nvda', ticker: 'NVDA', date: '2026-06-30', side: 'buy', shares: 250, price: 199.2,
      value: 49800, cost: 15, reason: null, detail: null, kind: 'entrada',
    },
  ],
  stops: [
    {
      symbol_id: 'sym-amd', ticker: 'AMD', date: '2026-06-12', side: 'sell', shares: 100, price: 90,
      value: 9000, cost: 3, reason: 'stop_loss', detail: null, kind: null,
    },
  ],
  off_calendar_exits: [
    {
      symbol_id: 'sym-amd', ticker: 'AMD', date: '2026-06-12', reason: 'stop_loss', shares: 100,
      price: 90, cost_basis: 100, value: 9000, cost: 3, pnl: -1000, pnl_pct: -0.1,
    },
  ],
  off_calendar_exits_after: [],
};

interface Calls {
  index: number;
  detail: number[];
  csv: string[];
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

async function mockApi(page: Page, index: unknown = INDEX): Promise<Calls> {
  const calls: Calls = { index: 0, detail: [], csv: [] };
  await page.route('**/portfolios/*/positions*', (route) =>
    route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } }),
  );
  await page.route('**/portfolios/*/performance/curve*', (route) =>
    route.fulfill({
      json: {
        portfolio_id: PORTFOLIO_ID, benchmark: 'SPY', return_basis: 'total_return',
        base_mode: 'index_100', base: 100, benchmark_available: false,
        start_date: null, end_date: null, points: [],
      },
    }),
  );
  await page.route('**/strategies/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/tracker/rebalances')) {
      calls.index += 1;
      await route.fulfill({ json: index });
      return;
    }
    if (path.endsWith('/tracker/rebalances.csv') || path.endsWith('/tracker/trades.csv')) {
      calls.csv.push(path.split('/').pop() as string);
      await route.fulfill({ contentType: 'text/csv', body: 'seq\n0\n' });
      return;
    }
    const m = path.match(/\/tracker\/rebalances\/(\d+)$/);
    if (m) {
      calls.detail.push(Number(m[1]));
      await route.fulfill({ json: { ...DETAIL_2, seq: Number(m[1]) } });
      return;
    }
    if (path.endsWith('/tracker/events')) {
      await route.fulfill({ json: { events: [], total: 0, limit: 10, offset: 0 } });
      return;
    }
    if (path.endsWith('/tracker') && route.request().method() === 'GET') {
      await route.fulfill({ json: TRACKER });
      return;
    }
    if (path.endsWith('/tracker/drift')) {
      await route.fulfill({ json: { entries: [], exits: [], weight_drift: [], warnings: [] } });
      return;
    }
    if (path.endsWith('/holdings')) {
      await route.fulfill({ json: { data_as_of: '2026-07-08', warnings: [], holdings: [] } });
      return;
    }
    await route.fulfill({ status: 404, json: { detail: 'Not mocked' } });
  });
  return calls;
}

const DETAIL_URL = `/dashboard/strategy/${STRATEGY_ID}`;

const SHOT_DIR = process.env.SHOT_DIR;
/** Capturas para el PR (sólo con SHOT_DIR), por elemento. */
async function shot(page: Page, name: string, testId: string): Promise<void> {
  if (!SHOT_DIR) return;
  const el = page.getByTestId(testId);
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: `${SHOT_DIR}/${name}.png` });
}

test.describe('Rebalanceos del tracker (portfolios-backend#362)', () => {
  test('índice: tarjetas, tira, tabla, fila saltada con motivo y período en curso', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await seedAuth(page);
    const calls = await mockApi(page);
    await page.goto(DETAIL_URL);

    const section = page.getByTestId('tracker-rebalances');
    await expect(section).toBeVisible();
    await expect(section).toContainText('Rebalanceos');
    // va antes del historial de eventos
    const order = await page.evaluate(() => {
      const a = document.querySelector('[data-testid="tracker-rebalances"]');
      const b = document.querySelector('[data-testid="events-journal"]');
      return a && b ? !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
    });
    expect(order).toBe(true);

    const index = section.getByTestId('sb-rb-index');
    await expect(index).toContainText('3 rebalanceos');
    await expect(index.getByTestId('sb-rb-summary')).toBeVisible();
    await expect(index.getByTestId('sb-rb-bar')).toHaveCount(3);
    const rows = index.getByTestId('sb-rb-row');
    await expect(rows).toHaveCount(3);

    // fila 1: materialización inicial reconstruida
    await expect(rows.nth(0)).toContainText('2026-05-01');
    await expect(rows.nth(0).getByTestId('sb-rb-reconstructed')).toBeVisible();
    await expect(rows.nth(0)).toContainText('+2.0%');
    // fila 2: saltada, con su motivo en español (no el código)
    await expect(rows.nth(1)).toContainText('saltado: Ningún peso se salió de la banda');
    await expect(rows.nth(1)).not.toContainText('within_band');
    await expect(rows.nth(1).getByTestId('sb-rb-reconstructed')).toHaveCount(0);
    // fila 3: período en curso, con su stop y su P&L realizado
    await expect(rows.nth(2).getByTestId('sb-rb-open')).toContainText('en curso');
    await expect(rows.nth(0).getByTestId('sb-rb-open')).toHaveCount(0);
    await expect(rows.nth(2).getByTestId('sb-rb-realized')).toContainText('850');

    // el texto es el del tracker (cierre), no el del backtest (apertura siguiente)
    await expect(index).toContainText('al último cierre');
    await expect(index).not.toContainText('apertura siguiente');
    await expect(page.getByTestId('sb-rb-stale')).toHaveCount(0);

    // (en dev, StrictMode monta dos veces: una o dos llamadas, nunca más)
    expect(calls.index).toBeGreaterThanOrEqual(1);
    expect(calls.index).toBeLessThanOrEqual(2);
    await shot(page, 'tracker-rebalanceos-indice', 'tracker-rebalances');
    expect(pageErrors).toEqual([]);
  });

  test('detalle: libros al cierre, fill de salida con motivo y detalle, stop con su P&L', async ({
    page,
  }) => {
    await seedAuth(page);
    const calls = await mockApi(page);
    await page.goto(DETAIL_URL);
    const section = page.getByTestId('tracker-rebalances');
    await section.getByTestId('sb-rb-row').nth(2).getByTestId('sb-rb-date').click();

    const detail = section.getByTestId('sb-rb-detail');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('sb-rb-detail-title')).toContainText('Rebalanceo 3 de 3');
    await expect(detail.getByTestId('sb-rb-detail-dates')).toContainText(
      'llenado al cierre del 2026-06-30',
    );
    await expect(detail).toContainText('período en curso');
    await expect(detail).not.toContainText('apertura');

    const before = detail.getByTestId('sb-rb-before');
    await expect(before).toContainText('Antes · al cierre');
    await expect(before).toContainText('INTC');
    await expect(before).toContainText('sale');
    const after = detail.getByTestId('sb-rb-after');
    await expect(after).toContainText('Después · al mismo cierre');
    await expect(after).toContainText('NVDA');
    await expect(after).toContainText('nueva');

    // fills: el motivo de la salida legible y su detalle
    const fills = detail.getByTestId('sb-fills-table');
    await expect(fills).toContainText('Dejó de cumplir los filtros');
    await expect(fills).toContainText('rating >= 1');
    await expect(fills).not.toContainText('left_filters');
    await expect(fills.getByTestId('sb-fill-kind').first()).toHaveText(/salida|entrada/);

    // salidas fuera de calendario: una fila con su P&L y el total
    const stops = detail.getByTestId('sb-rb-stops');
    await expect(stops.getByTestId('sb-rb-exit-row')).toHaveCount(1);
    await expect(stops).toContainText('AMD');
    await expect(stops).toContainText('Stop loss');
    await expect(stops.getByTestId('sb-rb-stops-table-total')).toContainText('1,000');
    await expect(detail.getByTestId('sb-rb-pnl-split')).toContainText('fuera de calendario');

    expect([...new Set(calls.detail)]).toEqual([2]);

    await shot(page, 'tracker-rebalanceos-detalle', 'tracker-rebalances');

    // CSV: pide la ruta del tracker
    await detail.getByRole('button', { name: /Exportar trade log completo/ }).click();
    await expect.poll(() => calls.csv).toEqual(['trades.csv']);

    // volver al índice
    await detail.getByRole('button', { name: /Volver al índice/ }).click();
    await expect(section.getByTestId('sb-rb-index')).toBeVisible();
    await section.getByRole('button', { name: 'Exportar CSV (rebalanceos)' }).click();
    await expect.poll(() => calls.csv).toEqual(['trades.csv', 'rebalances.csv']);
  });

  test('detalle de una fila saltada: motivo en el encabezado', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await page.route('**/tracker/rebalances/1', (route) =>
      route.fulfill({
        json: {
          ...DETAIL_2, seq: 1, decision_date: '2026-06-01', fill_date: '2026-05-29',
          period_end: '2026-06-30', skipped: true, skip_reason: 'within_band', period_open: false,
          trades: [], stops: [], off_calendar_exits: [],
        },
      }),
    );
    await page.goto(DETAIL_URL);
    const section = page.getByTestId('tracker-rebalances');
    await section.getByTestId('sb-rb-row').nth(1).getByTestId('sb-rb-date').click();
    await expect(section.getByTestId('sb-rb-detail-dates')).toContainText(
      'saltado: Ningún peso se salió de la banda',
    );
  });

  test('a 390 px el índice y el detalle no desbordan la página', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedAuth(page);
    await mockApi(page);
    await page.goto(DETAIL_URL);
    const section = page.getByTestId('tracker-rebalances');
    await expect(section.getByTestId('sb-rb-row')).toHaveCount(3);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    await shot(page, 'tracker-rebalanceos-indice-390', 'tracker-rebalances');
    await section.getByTestId('sb-rb-row').nth(2).getByTestId('sb-rb-date').click();
    await expect(section.getByTestId('sb-rb-exit-row')).toHaveCount(1);
    expect(await overflow()).toBeLessThanOrEqual(1);
    await shot(page, 'tracker-rebalanceos-detalle-390', 'tracker-rebalances');
  });

  test('tracker sin rebalanceos: estado vacío, sin «Volver a correr»', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, {
      items: [],
      total: 0,
      summary: {
        n_executed: 0, n_skipped: 0, pct_periods_beating_bench: null, median_turnover_pct: null,
        total_costs: 0, best: null, worst: null, total_realized_pnl: null,
        total_realized_pnl_rebalance: null, total_realized_pnl_off_calendar: null,
      },
    });
    await page.goto(DETAIL_URL);
    const section = page.getByTestId('tracker-rebalances');
    await expect(section.getByTestId('tracker-rebalances-empty')).toContainText(
      'Este tracker todavía no tiene rebalanceos',
    );
    await expect(section.getByRole('button', { name: /Volver a correr/ })).toHaveCount(0);
    await expect(section.getByTestId('sb-rb-table')).toHaveCount(0);
  });
});
