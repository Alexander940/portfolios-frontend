import { test, expect, type Page } from '@playwright/test';

/**
 * E2E for issue #11 — event journal: server-side filters, pagination,
 * expandable payload detail (defensive against missing fields).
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
  started_at: '2026-01-02',
  last_rebalance_date: '2026-07-01',
  next_rebalance_date: '2026-07-15',
  last_evaluated_date: '2026-07-08',
  force_rebalance: false,
  notifications_enabled: true,
  last_error: null,
  created_at: '2026-01-02T00:00:00Z',
};

function ev(
  id: string,
  type: string,
  ticker: string | null,
  payload: Record<string, unknown>,
  date = '2026-07-01',
) {
  return {
    event_id: id,
    event_date: date,
    event_type: type,
    symbol_id: ticker ? `sym-${ticker}` : null,
    ticker,
    symbol_name: ticker ? `${ticker} Corp.` : null,
    payload,
    created_at: `${date}T14:30:00Z`,
  };
}

// Motivos que emite el backend (contrastados con `_exit_reasons`,
// `apply_stop_losses` y los caminos de skip de `rebalance_portfolio`).
const SKIP_TEXT: Record<string, string> = {
  empty_universe: 'El universo resolvió vacío',
  low_coverage: 'Cobertura de datos insuficiente',
  non_positive_value: 'Valor del portafolio no positivo',
  within_band: 'Ningún peso se salió de la banda',
  unreconciled_split: 'Split sin reconciliar en el libro',
};
const EXIT_TEXT: Record<string, string> = {
  fell_out_of_top_n: 'Quedó fuera del ranking',
  left_filters: 'Dejó de cumplir los filtros',
  left_hold_filters: 'Dejó de cumplir los filtros de permanencia',
  left_universe: 'Salió del universo',
  pending_deal: 'Adquisición anunciada',
  stale_price_feed: 'Sin precio reciente',
  stop_loss: 'Stop loss',
  trailing_stop_atr: 'Trailing stop',
};

const ALL_EVENTS = [
  ev('ev-r1', 'rebalance', null, {
    reason: 'cadence',
    turnover_pct: '12.5',
    total_value: '101234.56',
    // el backend manda CONTEOS (strategy_tracker_service.rebalance_portfolio)
    entered: 2,
    exited: 1,
    fill_date: '2026-06-30',
    stale_priced: [{ ticker: 'OLDX', price_date: '2026-06-18', days_behind: 12 }],
    coverage_pct: '0.93',
    eligible_count: 48,
    data_as_of: '2026-07-01',
    warnings: [],
  }),
  // enter defensivo: sin rank/score/sort_by (pre backend#52)
  ev('ev-e1', 'enter', 'NVDA', { shares: 12, price: '175.50', weight_pct: '5.0' }),
  // enter enriquecido (backend#52)
  ev('ev-e2', 'enter', 'AMD', {
    shares: '8',
    price: '210.00',
    weight_pct: '3.2',
    rank: 3,
    score: '1.85',
    sort_by: 'rating',
  }),
  ev('ev-x1', 'exit', 'INTC', {
    shares_sold: '120',
    price: '21.10',
    reason: 'left_filters',
    detail: 'rating >= 1',
    realized_pnl_pct: '-4.20',
  }),
  ev('ev-s1', 'skip', null, { reason: 'empty_universe', coverage_pct: '0.10' }),
  ev('ev-er1', 'error', null, { error: 'FMP timeout al pedir precios' }),
  ev('ev-r2', 'rebalance', null, { reason: 'version_rebase', entered: 0, exited: 0 }, '2026-06-15'),
  ev('ev-r3', 'rebalance', null, { reason: 'initial_materialization' }, '2026-06-01'),
  ev('ev-e3', 'enter', 'MSFT', { shares: 70, price: '480.00', weight_pct: '35.0' }, '2026-06-01'),
  ev('ev-e4', 'enter', 'AAPL', { shares: 200, price: '180.00', weight_pct: '40.0' }, '2026-06-01'),
  ev('ev-x2', 'exit', 'F', { shares_sold: '300', price: '11.20' }, '2026-06-15'),
  ev('ev-s2', 'skip', null, { reason: 'low_coverage', coverage_pct: '0.55' }, '2026-06-20'),
];

interface EventsCall {
  type: string | null;
  limit: number;
  offset: number;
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

async function mockApi(
  page: Page,
  events: ReturnType<typeof ev>[] = ALL_EVENTS,
): Promise<EventsCall[]> {
  const calls: EventsCall[] = [];

  await page.route('**/portfolios/*/positions*', (route) =>
    route.fulfill({ json: { items: [], total: 0, limit: 200, offset: 0 } }),
  );
  await page.route('**/portfolios/*/performance/curve*', (route) =>
    route.fulfill({
      json: {
        portfolio_id: PORTFOLIO_ID,
        benchmark: 'SPY',
        return_basis: 'total_return',
        base_mode: 'index_100',
        base: 100,
        benchmark_available: false,
        start_date: null,
        end_date: null,
        points: [],
      },
    }),
  );
  await page.route('**/strategies/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/tracker/events')) {
      const type = url.searchParams.get('type');
      const limit = Number(url.searchParams.get('limit') ?? 10);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      calls.push({ type, limit, offset });
      const filtered = type ? events.filter((e) => e.event_type === type) : events;
      await route.fulfill({
        json: {
          events: filtered.slice(offset, offset + limit),
          total: filtered.length,
          limit,
          offset,
        },
      });
      return;
    }
    if (url.pathname.endsWith('/tracker') && route.request().method() === 'GET') {
      await route.fulfill({ json: TRACKER });
      return;
    }
    if (url.pathname.endsWith('/tracker/drift')) {
      await route.fulfill({
        json: { entries: [], exits: [], weight_drift: [], warnings: [] },
      });
      return;
    }
    if (url.pathname.endsWith('/holdings')) {
      await route.fulfill({
        json: { data_as_of: '2026-07-08', warnings: [], holdings: [] },
      });
      return;
    }
    await route.fulfill({ status: 404, json: { detail: 'Not mocked' } });
  });

  return calls;
}

const DETAIL_URL = `/dashboard/strategy/${STRATEGY_ID}`;

test.describe('Journal de eventos (#11)', () => {
  test('lista con subtítulos por tipo y filtro server-side que resetea offset', async ({
    page,
  }) => {
    await seedAuth(page);
    const calls = await mockApi(page);
    await page.goto(DETAIL_URL);

    const journal = page.getByTestId('events-journal');
    await expect(journal).toBeVisible();
    await expect(journal.getByTestId('events-pager')).toContainText('1–10 de 12');

    // Subtítulo compuesto del rebalanceo
    const reb = journal.getByTestId('event-ev-r1');
    await expect(reb).toContainText('Rebalanceo');
    await expect(reb).toContainText('turnover 12.5%');
    await expect(reb).toContainText('$101,234.56');
    await expect(reb).toContainText('2 entradas / 1 salidas');
    await expect(reb).toContainText('Jul 1, 2026');

    // Copy legible del skip
    await expect(journal.getByTestId('event-ev-s1')).toContainText(
      'El universo resolvió vacío',
    );

    // Ir a la página 2 y luego filtrar: el filtro debe resetear el offset
    await journal.getByRole('button', { name: 'Siguiente' }).click();
    await expect(journal.getByTestId('events-pager')).toContainText('11–12 de 12');

    await journal.getByRole('button', { name: 'Entradas' }).click();
    await expect(journal.getByTestId('events-pager')).toContainText('1–4 de 4');
    await expect(journal.getByTestId('event-ev-e1')).toBeVisible();

    const filtered = calls.find((c) => c.type === 'enter');
    expect(filtered?.offset).toBe(0);
  });

  test('paginación server-side estable con limit/offset', async ({ page }) => {
    await seedAuth(page);
    const calls = await mockApi(page);
    await page.goto(DETAIL_URL);

    const journal = page.getByTestId('events-journal');
    await expect(journal.getByTestId('events-pager')).toContainText('1–10 de 12');
    await expect(journal.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await journal.getByRole('button', { name: 'Siguiente' }).click();
    await expect(journal.getByTestId('events-pager')).toContainText('11–12 de 12');
    await expect(journal.getByTestId('event-ev-x2')).toBeVisible();
    await expect(journal.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    expect(calls.some((c) => c.offset === 10 && c.type === null)).toBe(true);

    await journal.getByRole('button', { name: 'Anterior' }).click();
    await expect(journal.getByTestId('events-pager')).toContainText('1–10 de 12');
  });

  test('detalle expandible por tipo, defensivo ante campos ausentes', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await page.goto(DETAIL_URL);

    const journal = page.getByTestId('events-journal');
    await expect(journal).toBeVisible();

    // Rebalanceo: motivo + cierre de llenado + precios viejos + cobertura (fracción → %)
    await journal.getByTestId('event-ev-r1').getByRole('button').click();
    const rebDetail = page.getByTestId('event-detail-ev-r1');
    await expect(rebDetail).toBeVisible();
    await expect(rebDetail).toContainText('por calendario');
    await expect(rebDetail).toContainText('Jun 30, 2026');
    await expect(rebDetail).toContainText('OLDX');
    await expect(rebDetail).toContainText('12 días');
    await expect(rebDetail.locator('.trk-event-chips')).toHaveCount(0);
    await expect(rebDetail).toContainText('93.0%');

    // Enter enriquecido (backend#52): rank + score con nombre del campo
    await journal.getByTestId('event-ev-e2').getByRole('button').click();
    const e2Detail = page.getByTestId('event-detail-ev-e2');
    await expect(e2Detail).toContainText('#3');
    await expect(e2Detail).toContainText('rating');
    await expect(e2Detail).toContainText('1.85');

    // Enter sin campos de backend#52: no crashea, detalle mínimo
    await journal.getByTestId('event-ev-e1').getByRole('button').click();
    await expect(page.getByTestId('event-detail-ev-e1')).toContainText(
      'Sin detalle adicional',
    );

    // Exit: P&L realizado con signo
    await journal.getByTestId('event-ev-x1').getByRole('button').click();
    const x1Detail = page.getByTestId('event-detail-ev-x1');
    await expect(x1Detail).toContainText('-4.20%');
    await expect(x1Detail).toContainText('Dejó de cumplir los filtros');
    await expect(x1Detail).toContainText('rating >= 1');
  });

  test('cada motivo de skip y de salida que emite el backend tiene texto (#363)', async ({
    page,
  }) => {
    // excepciones de la página (las peticiones sin mock de otras secciones
    // escriben en consola y no cuentan)
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    const events = [
      ...Object.keys(SKIP_TEXT).map((reason, i) =>
        ev(`sk-${i}`, 'skip', null, {
          reason,
          ...(reason === 'within_band' ? { drift_band_pct: 0.05 } : {}),
          ...(reason === 'unreconciled_split'
            ? {
                fill_date: '2026-06-30',
                positions: [{ ticker: 'SCCO', stored: 24, replay: 24.288 }],
              }
            : {}),
        }),
      ),
      ...Object.keys(EXIT_TEXT).map((reason, i) =>
        ev(`ex-${i}`, 'exit', `T${i}`, { shares_sold: 10, price: '20.00', reason }),
      ),
      ev('ex-unknown', 'exit', 'ZZZ', { shares_sold: 1, price: '1.00', reason: 'motivo_nuevo' }),
    ];
    await seedAuth(page);
    await mockApi(page, events);
    await page.goto(DETAIL_URL);
    const journal = page.getByTestId('events-journal');
    await expect(journal).toBeVisible();

    await journal.getByRole('button', { name: 'Días omitidos' }).click();
    for (const [i, text] of Object.values(SKIP_TEXT).entries()) {
      await expect(journal.getByTestId(`event-sk-${i}`)).toContainText(text);
    }
    const splitIdx = Object.keys(SKIP_TEXT).indexOf('unreconciled_split');
    await journal.getByTestId(`event-sk-${splitIdx}`).getByRole('button').click();
    const splitDetail = page.getByTestId(`event-detail-sk-${splitIdx}`);
    await expect(splitDetail).toContainText('SCCO');
    await expect(splitDetail).toContainText('24.288');
    const bandIdx = Object.keys(SKIP_TEXT).indexOf('within_band');
    await journal.getByTestId(`event-sk-${bandIdx}`).getByRole('button').click();
    await expect(page.getByTestId(`event-detail-sk-${bandIdx}`)).toContainText('5.0%');

    await journal.getByRole('button', { name: 'Salidas' }).click();
    for (const [i, text] of Object.values(EXIT_TEXT).entries()) {
      await expect(journal.getByTestId(`event-ex-${i}`)).toContainText(text);
      await expect(journal.getByTestId(`event-ex-${i}`)).not.toContainText(
        Object.keys(EXIT_TEXT)[i],
      );
    }
    // motivo desconocido: se muestra el código, sin romper
    await expect(journal.getByTestId('event-ex-unknown')).toContainText('motivo_nuevo');
    expect(pageErrors).toEqual([]);
  });

  test('empty state por filtro sin resultados', async ({ page }) => {
    await seedAuth(page);
    await mockApi(
      page,
      ALL_EVENTS.filter((e) => e.event_type !== 'error'),
    );
    await page.goto(DETAIL_URL);

    const journal = page.getByTestId('events-journal');
    await expect(journal).toBeVisible();

    await journal.getByRole('button', { name: 'Errores' }).click();
    await expect(journal.getByTestId('events-empty')).toBeVisible();
    await expect(journal.getByTestId('events-empty')).toContainText(
      'Sin eventos para este filtro',
    );
  });
});
