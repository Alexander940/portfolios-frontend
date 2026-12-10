import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * E2E portfolios-backend#377 — aviso de tilts y topes de sectores que quedaron
 * fuera del universo resuelto (capa 2 del builder). API mockeada por
 * `page.route` (harness de builder-296 / builder-131).
 *
 * Oráculo (docs/loops-history/issue-377/design.md):
 *  E1: tilt huérfano (Energy) → aviso «Energy +20%»; «Clear» lo oculta y el
 *      spec guardado ya no lleva `deltas.Energy`.
 *  E2: resolve-universe pendiente o 500 → no hay aviso.
 *  E3: sin huérfanos no hay aviso y el spec guardado es byte-idéntico al
 *      snapshot grabado contra el código de la rama antes de este loop.
 *  E4: guardar sin pulsar «Clear» conserva `deltas.Energy = 0.2`.
 *  E5: «Net tilt» suma solo los sectores resueltos (+10, no +30).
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

/** Snapshot del spec que guarda una estrategia NUEVA con el universo por
 *  defecto y un tilt Technology +10 % (sin huérfanos). Grabado contra
 *  `feat/issue-377` @ 969c228, ANTES de tocar `src/` en este loop. */
const NO_ORPHANS_SNAPSHOT =
  '{"general":{"instrument_type":"stocks","currency":"USD","benchmark":"SPY","performance_metric":"total_return"},"universe":{"country":["US"]},"entry_exit":{"mode":"trade_state","min_er":0.3,"max_sm_atr_mult":10,"atr_spike_mult":2,"trail_atr_mult":3,"emergency_atr_mult":4,"exit_rating_long":-1,"exit_rating_short":1,"use_trail_stop":true},"selection":{"sort_by":"rating","sort_order":"desc","top_n":25,"per_sector":null},"weighting":{"method":"equal"},"layered":{"layer1":{"method":"universe_marketcap"},"layer2":{"method":"user_increment","deltas":{"Technology":0.1}},"layer3":{"method":"equal"}},"rebalance":{"cadence":"monthly","min_trade_pct":0.005},"costs":{"commission_bps":5,"slippage_bps":8},"validation":{"start":"2019-01-01","end":"2024-01-01","oos_split":0.2,"min_n_trades":30}}';

const BASE_SPEC = {
  general: { instrument_type: 'stocks', currency: 'USD', benchmark: 'SPY', performance_metric: 'total_return' },
  universe: { country: ['US'] },
  entry_exit: {
    mode: 'trade_state', min_er: 0.3, max_sm_atr_mult: 10, atr_spike_mult: 2,
    trail_atr_mult: 3, emergency_atr_mult: 4, exit_rating_long: -1, exit_rating_short: 1,
    use_trail_stop: false,
  },
  selection: { sort_by: 'rating', sort_order: 'desc', top_n: 25 },
  weighting: { method: 'equal' },
  rebalance: { cadence: 'monthly' },
  costs: { commission_bps: 5, slippage_bps: 8 },
  validation: { start: '2024-01-02', end: '2024-06-28', oos_split: 0.2, min_n_trades: 30 },
};

function strategyRow(sid: string, name: string, deltas: Record<string, number>) {
  return {
    strategy_id: sid,
    name,
    description: null,
    latest_version: 1,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-02T00:00:00Z',
    spec: {
      ...BASE_SPEC,
      layered: {
        layer1: { method: 'universe_marketcap' },
        layer2: { method: 'user_increment', deltas },
        layer3: { method: 'equal' },
      },
    },
    template_slug: null,
    template_version: null,
  };
}

/** E1/E2/E4: un tilt sobre Energy, que el universo resuelto ya no contiene. */
const ORPHAN_ROW = strategyRow('sid-orphan', 'E2E 377 Orphan', { Energy: 0.2 });
/** E5: Technology resuelto (+10) y Energy huérfano (+20). */
const MIXED_ROW = strategyRow('sid-mixed', 'E2E 377 Mixed', { Technology: 0.1, Energy: 0.2 });

const RESOLVE_BASE = {
  as_of: '2026-12-10',
  alpha_window: '12m',
  alpha_metric: 'median_member_alpha',
  alpha_pit_safe: false,
  base_method: 'universe_marketcap',
  top_n: null,
  total_market_cap: 1000e9,
  eligible_count: 50,
  coverage_pct: 1,
};
const TECH_ONLY = {
  ...RESOLVE_BASE,
  sectors: [{ sector: 'Technology', member_count: 50, alpha_coverage: 50, base_weight_pct: 100, alpha_vs_spy: 1.5 }],
};
const TECH_AND_ENERGY = {
  ...RESOLVE_BASE,
  sectors: [
    { sector: 'Technology', member_count: 30, alpha_coverage: 30, base_weight_pct: 70, alpha_vs_spy: 1.5 },
    { sector: 'Energy', member_count: 20, alpha_coverage: 20, base_weight_pct: 30, alpha_vs_spy: -0.5 },
  ],
};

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
  // SOLO /alerts/events/** — `**/alerts/**` interceptaría los módulos de Vite.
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
  /** Body of resolve-universe; `'pending'` holds the response forever, a number answers that status. */
  resolve: Record<string, unknown> | 'pending' | number;
}

async function mockApi(page: Page, opts: MockOpts): Promise<{ calls: Recorded[] }> {
  const calls: Recorded[] = [];

  await page.route((url) => /^(\/api\/v1)?\/baskets(\/|$)/.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    return route.fulfill({ json: [] });
  });
  await page.route((url) => /^(\/api\/v1)?\/backtests\//.test(url.pathname), async (route) => {
    if (route.request().method() === 'OPTIONS') return preflight(route);
    return route.fulfill({ json: { job_id: 'j1', status: 'running', error: null, result: null } });
  });

  await page.route('**/strategies/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return preflight(route);
    const url = new URL(req.url());
    const body = method === 'POST' || method === 'PUT' ? (req.postDataJSON() as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith('/resolve-universe')) {
      if (opts.resolve === 'pending') return; // nunca responde: la resolución queda «cargando»
      if (typeof opts.resolve === 'number') {
        return route.fulfill({ status: opts.resolve, json: { detail: 'boom' } });
      }
      return route.fulfill({ json: opts.resolve });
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

async function openEdit(page: Page, name: string): Promise<void> {
  await page.goto('/dashboard/builder');
  await page.locator('.sb-card', { hasText: name }).locator('button[title="Edit"]').click();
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

type Layered = { layer2?: { deltas?: Record<string, number>; sector_caps?: Record<string, number> } };

/** The Technology row of the Layer-2 table — proof the resolve was consumed. */
const techRow = (page: Page) => page.locator('.sb-sw-table tbody tr', { hasText: 'Technology' });

test.describe('Builder — sectores huérfanos en la capa 2 (#377)', () => {
  test('E1 — tilt huérfano: aviso «Energy +20%», «Clear» lo quita del estado y del spec', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [ORPHAN_ROW], resolve: TECH_ONLY });
    await openEdit(page, 'E2E 377 Orphan');

    await expect(techRow(page)).toBeVisible();
    const notice = page.getByTestId('sb-sector-orphans');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Not in the current universe:');
    await expect(notice).toContainText('Energy +20%');

    await page.getByTestId('sb-sector-orphans-clear').click();
    await expect(notice).toHaveCount(0);

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const layered = savedSpec(calls, 'PUT')!.layered as Layered | undefined;
    expect(layered?.layer2?.deltas?.Energy).toBeUndefined();
  });

  test('E2a — resolve-universe pendiente: no hay aviso', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, { list: [ORPHAN_ROW], resolve: 'pending' });
    await openEdit(page, 'E2E 377 Orphan');

    await expect(page.locator('.sb-sw-note', { hasText: 'Resolving the universe' })).toBeVisible();
    // Más allá del debounce (400 ms): la petición ya salió y sigue sin respuesta.
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('sb-sector-orphans')).toHaveCount(0);
  });

  test('E2b — resolve-universe 500: no hay aviso', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, { list: [ORPHAN_ROW], resolve: 500 });
    await openEdit(page, 'E2E 377 Orphan');

    await expect(page.locator('.sb-sw-note.err')).toBeVisible();
    await expect(page.getByTestId('sb-sector-orphans')).toHaveCount(0);
  });

  test('E3 — sin huérfanos: no hay aviso y el spec es byte-idéntico al snapshot', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { resolve: TECH_AND_ENERGY });
    await page.goto('/dashboard/builder');
    await page.getByRole('button', { name: 'New strategy' }).first().click();
    await page.getByPlaceholder('Strategy name').fill('E2E 377 No orphans');

    await expect(techRow(page)).toBeVisible();
    await techRow(page).locator('.sb-sw-delta input').first().fill('10');
    await expect(page.getByTestId('sb-sector-orphans')).toHaveCount(0);

    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'POST')).toBeTruthy();
    expect(JSON.stringify(savedSpec(calls, 'POST'))).toBe(NO_ORPHANS_SNAPSHOT);
  });

  test('E4 — guardar sin «Clear» conserva el tilt huérfano (sin borrado automático)', async ({ page }) => {
    await seedAuth(page);
    const { calls } = await mockApi(page, { list: [ORPHAN_ROW], resolve: TECH_ONLY });
    await openEdit(page, 'E2E 377 Orphan');

    await expect(techRow(page)).toBeVisible();
    await saveAndBacktest(page);
    await expect.poll(() => savedSpec(calls, 'PUT')).toBeTruthy();
    const layered = savedSpec(calls, 'PUT')!.layered as Layered | undefined;
    expect(layered?.layer2?.deltas?.Energy).toBe(0.2);
  });

  test('E5 — «Net tilt» suma solo los sectores resueltos', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page, { list: [MIXED_ROW], resolve: TECH_ONLY });
    await openEdit(page, 'E2E 377 Mixed');

    await expect(techRow(page)).toBeVisible();
    const foot = page.locator('.sb-sw-foot');
    await expect(foot).toContainText('Net tilt +10% across 1 sector');
    await expect(page.getByTestId('sb-sector-orphans')).toContainText('Energy +20%');
  });
});
