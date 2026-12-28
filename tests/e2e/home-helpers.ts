import type { Page } from '@playwright/test';

/**
 * Shared mocks for the home specs (portfolios-backend#430).
 *
 * Every API call is answered here: VITE_API_URL points at the real API and an
 * unmocked request would 401 → log the test user out mid-test. A spec passes
 * its own handlers (first match wins); anything left falls to the defaults
 * below, and anything still unanswered is recorded in `unmocked`.
 */

export const USER = {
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

export interface Call {
  method: string;
  /** API path without the `/api/v1` prefix, e.g. `/home/pins`. */
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export interface Reply {
  status?: number;
  json?: unknown;
  /** Hold the response this long (to assert loading / stale-data states). */
  delayMs?: number;
}

export type Handler = (call: Call) => Reply | undefined;

export interface ApiMock {
  calls: Call[];
  /** Unanswered API calls aimed at a host other than localhost (never sent: they get a 404). */
  escaped: string[];
  /** API paths no handler answered. */
  unmocked: string[];
  callsTo: (method: string, path: string | RegExp) => Call[];
}

export async function seedAuth(page: Page, extraStorage: Record<string, string> = {}) {
  await page.addInitScript(
    ([user, token, extra]) => {
      localStorage.setItem('access_token', token as string);
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }),
      );
      for (const [k, v] of Object.entries(extra as Record<string, string>)) {
        // Sólo si no existe: un reload no debe pisar lo que la app guardó.
        if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      }
    },
    [USER, 'fake-e2e-token', extraStorage] as const,
  );
}

const EMPTY_PAGE = { items: [], total: 0, limit: 50, offset: 0 };

const DEFAULTS: Handler = ({ method, path }) => {
  if (method !== 'GET') return undefined;
  if (path === '/auth/me') return { json: USER };
  if (path === '/alerts/events/unread-count') return { json: { count: 0 } };
  if (path === '/alerts/events') return { json: { ...EMPTY_PAGE, limit: 30 } };
  if (path === '/alerts') return { json: EMPTY_PAGE };
  if (path === '/alerts/fields') return { json: [] };
  if (path === '/portfolios/events') return { json: { ...EMPTY_PAGE, limit: 30 } };
  return undefined;
};

export async function mockApi(page: Page, handlers: Handler[] = []): Promise<ApiMock> {
  const mock: ApiMock = {
    calls: [],
    escaped: [],
    unmocked: [],
    callsTo(method, path) {
      return this.calls.filter(
        (c) =>
          c.method === method &&
          (typeof path === 'string' ? c.path === path : path.test(c.path)),
      );
    },
  };

  // Toda llamada xhr/fetch a otro origen que el de la app es la API: con
  // VITE_API_URL sin definir va a localhost:8000 y, definida, a la API real con
  // el prefijo /api/v1. Lo demás (módulos de Vite, fuentes) sigue su curso.
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) {
      await route.continue();
      return;
    }
    const url = new URL(req.url());
    if (url.origin === new URL(req.frame().url()).origin) {
      await route.continue();
      return;
    }
    let body: unknown = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    const call: Call = {
      method: req.method(),
      path: url.pathname.replace(/^\/api\/v1/, ''),
      query: url.searchParams,
      body,
    };
    mock.calls.push(call);

    let reply: Reply | undefined;
    for (const handler of [...handlers, DEFAULTS]) {
      reply = handler(call);
      if (reply) break;
    }
    if (!reply) {
      mock.unmocked.push(`${call.method} ${call.path}`);
      if (url.hostname !== 'localhost') mock.escaped.push(req.url());
      await route.fulfill({ status: 404, json: { detail: 'Not mocked' } });
      return;
    }
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply!.delayMs));
    await route.fulfill({ status: reply.status ?? 200, json: reply.json ?? {} });
  });

  return mock;
}

// ---------------------------------------------------------------------------
// Catalog: what the test user owns
// ---------------------------------------------------------------------------

export interface PinFixture {
  pin_id: string;
  kind: 'portfolio' | 'tracker';
  portfolio_id: string;
  strategy_id: string | null;
  name: string;
  position: number;
}

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

export const P = {
  core: { id: uuid(101), name: 'Conservative Core' },
  momo: { id: uuid(102), name: 'US Momentum' },
  cop: { id: uuid(103), name: 'Colombia Dividends' },
  quality: { id: uuid(104), name: 'S&P 500 Quality' },
  income: { id: uuid(105), name: 'Income Ladder' },
  growth: { id: uuid(106), name: 'Global Growth' },
  shared: { id: uuid(107), name: 'Family Fund' },
};

export const T = {
  trendA: { strategyId: uuid(201), portfolioId: uuid(301), name: 'Trend rating A, top 15' },
  runway: { strategyId: uuid(202), portfolioId: uuid(302), name: 'Runway exits, challenger' },
};

export function portfolioRow(p: { id: string; name: string }, over: Record<string, unknown> = {}) {
  return {
    portfolio_id: p.id,
    user_id: USER.user_id,
    name: p.name,
    description: null,
    portfolio_type: 'custom',
    currency: 'USD',
    initial_cash: 100000,
    is_default: false,
    is_public: false,
    weighting_method: 'equal',
    screener_filters: null,
    last_rebalance_date: '2026-12-01',
    analysis_start_date: null,
    created_at: '2026-01-02T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    is_owner: true,
    permission: 'owner',
    owner_email: null,
    ...over,
  };
}

export function portfolioPin(p: { id: string; name: string }, position = 0): PinFixture {
  return {
    pin_id: `pin-${p.id}`,
    kind: 'portfolio',
    portfolio_id: p.id,
    strategy_id: null,
    name: p.name,
    position,
  };
}

export function trackerPin(
  t: { strategyId: string; portfolioId: string; name: string },
  position = 0,
): PinFixture {
  return {
    pin_id: `pin-${t.strategyId}`,
    kind: 'tracker',
    portfolio_id: t.portfolioId,
    strategy_id: t.strategyId,
    name: t.name,
    position,
  };
}

const OWN = [P.core, P.momo, P.cop, P.quality, P.income, P.growth];

/** GET/PUT /home/pins with server-side state, plus the lists the picker reads. */
export function pinsHandlers(initial: PinFixture[], opts: { failFirstGet?: boolean } = {}) {
  const state = { pins: initial.map((p, i) => ({ ...p, position: i })), gets: 0 };

  const resolve = (kind: string, id: string, position: number): PinFixture | null => {
    if (kind === 'portfolio') {
      const p = Object.values(P).find((x) => x.id === id);
      return p ? portfolioPin(p, position) : null;
    }
    const t = Object.values(T).find((x) => x.strategyId === id);
    return t ? trackerPin(t, position) : null;
  };

  const handler: Handler = ({ method, path, body }) => {
    if (path === '/home/pins' && method === 'GET') {
      state.gets += 1;
      if (opts.failFirstGet && state.gets === 1) {
        return { status: 500, json: { detail: 'boom' } };
      }
      return { json: { pins: state.pins, max_pins: 6 } };
    }
    if (path === '/home/pins' && method === 'PUT') {
      const wanted = (body as { pins: { kind: string; id: string }[] }).pins;
      if (wanted.length > 6) return { status: 422, json: { detail: 'Too many pins' } };
      const next = wanted.map((w, i) => resolve(w.kind, w.id, i));
      if (next.some((n) => n === null)) {
        return { status: 404, json: { detail: 'Pin target not found' } };
      }
      state.pins = next as PinFixture[];
      return { json: { pins: state.pins, max_pins: 6 } };
    }
    if (method !== 'GET') return undefined;
    if (path === '/portfolios/') {
      return { json: { items: OWN.map((p) => portfolioRow(p)), total: OWN.length, limit: 200, offset: 0 } };
    }
    if (path === '/portfolios/shared-with-me') {
      return {
        json: {
          items: [
            portfolioRow(P.shared, {
              is_owner: false,
              permission: 'viewer',
              owner_email: 'owner@test.local',
            }),
          ],
          total: 1,
          limit: 200,
          offset: 0,
        },
      };
    }
    if (path === '/trackers/') {
      return {
        json: {
          items: [
            ...Object.values(T).map((t, i) => ({
              tracked: true,
              tracker_id: uuid(400 + i),
              strategy_id: t.strategyId,
              strategy_name: t.name,
              status: 'active',
            })),
            { tracked: false, strategy_id: uuid(299), strategy_name: 'Draft without tracker' },
          ],
          data_as_of: '2026-12-24',
        },
      };
    }
    return undefined;
  };

  return { handler, state };
}

// ---------------------------------------------------------------------------
// One pinned element: portfolio detail, positions, curve, rebalances
// ---------------------------------------------------------------------------

export function positionRow(
  ticker: string,
  name: string,
  weight: number,
  value: number,
  pnl: number,
  pnlPct: number,
  rating: number | null,
  over: Record<string, unknown> = {},
) {
  return {
    position_id: `pos-${ticker}`,
    symbol_id: `sym-${ticker}`,
    ticker,
    name,
    sector: 'Technology',
    country: 'US',
    quantity: 10,
    average_cost: '100.0000',
    weight_pct: String(weight),
    entry_date: '2026-03-02',
    entry_rating: 2,
    current_price: '110.00',
    // Decimals llegan como string, igual que en el backend.
    current_value: value.toFixed(2),
    unrealized_pnl: pnl.toFixed(2),
    unrealized_pnl_pct: String(pnlPct),
    current_rating: rating,
    rating_changed: false,
    deal: null,
    ...over,
  };
}

/** `[date, portfolio return %, benchmark return % | null]` → curve response. */
export function curveOf(
  points: [string, number, number | null][],
  over: Record<string, unknown> = {},
) {
  return {
    portfolio_id: 'x',
    benchmark: 'SPY',
    return_basis: 'total_return',
    base_mode: 'index_100',
    base: 100,
    benchmark_available: points.some((p) => p[2] !== null),
    start_date: points[0]?.[0] ?? null,
    end_date: points[points.length - 1]?.[0] ?? null,
    points: points.map(([date, port, bench]) => ({
      date,
      portfolio_value: (100 + port).toFixed(4),
      portfolio_return_pct: String(port),
      benchmark_value: bench === null ? null : (100 + bench).toFixed(4),
      benchmark_return_pct: bench === null ? null : String(bench),
      relative_return_pct: bench === null ? null : String(port - bench),
    })),
    ...over,
  };
}

export function rebalanceRow(date: string, exits: number, entries: number, n = 0) {
  return {
    rebalance_id: `reb-${date}-${n}`,
    rebalance_date: date,
    executed_at: `${date}T15:00:00Z`,
    executed_by_email: USER.email,
    diff_summary: {
      exits,
      entries,
      increases: 0,
      reductions: 0,
      unchanged: 5,
      turnover_pct: 12.5,
      skipped: [],
      warnings: [],
    },
  };
}

export interface ElementFixture {
  portfolio?: Record<string, unknown>;
  positions?: ReturnType<typeof positionRow>[];
  /** Curve for a given `start` query value. */
  curve?: (start: string | null) => unknown;
  rebalances?: ReturnType<typeof rebalanceRow>[];
  /** Sections that answer 500 until `fail` is emptied. */
  fail?: Set<'portfolio' | 'positions' | 'curve' | 'rebalances'>;
  delayMs?: number;
}

/** GET handlers for the portfolio endpoints of each pinned element, by portfolio id. */
export function elementHandler(byPortfolio: Record<string, ElementFixture>): Handler {
  return ({ method, path, query }) => {
    const m = /^\/portfolios\/([^/]+)(\/.*)?$/.exec(path);
    if (method !== 'GET' || !m) return undefined;
    const fx = byPortfolio[m[1]];
    if (!fx) return undefined;
    const rest = m[2] ?? '';
    const boom = (part: 'portfolio' | 'positions' | 'curve' | 'rebalances') =>
      fx.fail?.has(part) ? { status: 500, json: { detail: 'boom' } } : null;
    const delayMs = fx.delayMs;

    if (rest === '') {
      return boom('portfolio') ?? { json: { ...portfolioRow({ id: m[1], name: 'x' }), ...fx.portfolio }, delayMs };
    }
    if (rest === '/positions') {
      const items = fx.positions ?? [];
      return (
        boom('positions') ?? {
          json: { items, total: items.length, limit: 200, offset: 0 },
          delayMs,
        }
      );
    }
    if (rest === '/performance/curve') {
      return boom('curve') ?? { json: (fx.curve ?? (() => curveOf([])))(query.get('start')), delayMs };
    }
    if (rest === '/rebalances') {
      const items = fx.rebalances ?? [];
      return (
        boom('rebalances') ?? {
          json: { items, total: items.length, limit: 50, offset: 0 },
          delayMs,
        }
      );
    }
    return undefined;
  };
}

// ---------------------------------------------------------------------------
// Tracker endpoints
// ---------------------------------------------------------------------------

export function trackerResponse(
  t: { strategyId: string; portfolioId: string; name: string },
  over: Record<string, unknown> = {},
) {
  return {
    tracker_id: `trk-${t.strategyId}`,
    strategy_id: t.strategyId,
    strategy_name: t.name,
    strategy_version_id: 'ver-1',
    portfolio_id: t.portfolioId,
    status: 'active',
    initial_cash: '100000.00',
    started_at: '2026-03-02',
    last_rebalance_date: '2026-12-01',
    next_rebalance_date: '2027-01-04',
    last_evaluated_date: '2026-12-24',
    force_rebalance: false,
    notifications_enabled: true,
    last_error: null,
    created_at: '2026-03-02T14:00:00Z',
    total_value: '118430.55',
    cash: '2310.40',
    pnl_total: '18430.55',
    pnl_total_pct: '18.43',
    pnl_day: '-212.10',
    pnl_day_pct: '-0.18',
    holdings_count: 15,
    ...over,
  };
}

export function trackerRebalanceRow(seq: number, date: string, trades: number, skipped = false) {
  return {
    seq,
    decision_date: date,
    fill_date: date,
    period_end: date,
    skipped,
    period_return: 0.012,
    bench_return: 0.01,
    excess: 0.002,
    max_drawdown: -0.03,
    turnover_pct: 14.2,
    costs: 12.5,
    n_entries: skipped ? null : Math.ceil(trades / 2),
    n_exits: skipped ? null : Math.floor(trades / 2),
    n_adjust: skipped ? null : 0,
    n_stops: 0,
    cash_after: 2000,
    value_after: 118000,
    n_positions_before: 15,
    n_positions_after: 15,
  };
}

export interface TrackerFixture {
  tracker?: Record<string, unknown>;
  rebalances?: ReturnType<typeof trackerRebalanceRow>[];
  failTracker?: boolean;
  delayMs?: number;
}

/** GET handlers for `/strategies/{id}/tracker` and its rebalances, by strategy id. */
export function trackerHandler(
  byStrategy: Record<
    string,
    TrackerFixture & { t: { strategyId: string; portfolioId: string; name: string } }
  >,
): Handler {
  return ({ method, path }) => {
    const m = /^\/strategies\/([^/]+)\/tracker(\/rebalances)?$/.exec(path);
    if (method !== 'GET' || !m) return undefined;
    const fx = byStrategy[m[1]];
    if (!fx) return undefined;
    if (m[2]) {
      const items = fx.rebalances ?? [];
      return {
        json: {
          items,
          total: items.length,
          summary: {
            n_executed: items.filter((r) => !r.skipped).length,
            n_skipped: items.filter((r) => r.skipped).length,
            pct_periods_beating_bench: null,
            median_turnover_pct: null,
            total_costs: 0,
          },
        },
      };
    }
    if (fx.failTracker) return { status: 500, json: { detail: 'boom' } };
    return { json: trackerResponse(fx.t, fx.tracker), delayMs: fx.delayMs };
  };
}

// ---------------------------------------------------------------------------
// Alerts of one element: alert events + portfolio events
// ---------------------------------------------------------------------------

export function alertEvent(
  n: number,
  ticker: string,
  date: string,
  title: string,
  read = false,
) {
  return {
    event_id: `evt-${n}`,
    alert_id: `alert-${n}`,
    symbol_id: `sym-${ticker}`,
    ticker,
    data_date: date,
    field: 'price',
    operator: 'gt',
    threshold: '100',
    observed_value: '101',
    title,
    read_at: read ? `${date}T12:00:00Z` : null,
    created_at: `${date}T09:00:00Z`,
  };
}

export function portfolioEvent(
  type: 'upgrade' | 'downgrade' | 'mover' | 'deal',
  ticker: string,
  date: string,
  over: Record<string, unknown> = {},
) {
  return {
    event_type: type,
    ticker,
    name: `${ticker} Inc.`,
    sector: 'Technology',
    portfolio_id: 'x',
    portfolio_name: 'x',
    previous_rating: type === 'upgrade' ? 1 : type === 'downgrade' ? 2 : null,
    current_rating: type === 'upgrade' ? 2 : type === 'downgrade' ? -1 : null,
    rating_delta: null,
    move_pct: type === 'mover' ? 5.2 : null,
    as_of: date,
    held_in_portfolios: 1,
    deal:
      type === 'deal'
        ? {
            status: 'announced',
            acquirer: 'Acme Corp',
            payment_type: 'cash',
            deal_price: 50,
            exchange_ratio: null,
            announced_date: date,
            expected_close_date: null,
            closed_date: null,
            spread_pct: 2.1,
          }
        : null,
    ...over,
  };
}

export interface AlertsFixture {
  alerts?: ReturnType<typeof alertEvent>[];
  events?: ReturnType<typeof portfolioEvent>[];
  failAlerts?: boolean;
  failEvents?: boolean;
  delayMs?: number;
}

/** Stateful alerts API: lists by `portfolio_id`, unread count, mark-read. */
export function alertsHandler(byPortfolio: Record<string, AlertsFixture>) {
  const state = { markRead: [] as string[][] };
  const all = () => Object.values(byPortfolio).flatMap((f) => f.alerts ?? []);
  const handler: Handler = ({ method, path, query, body }) => {
    if (method === 'GET' && path === '/alerts/events/unread-count') {
      return { json: { count: all().filter((a) => !a.read_at).length } };
    }
    if (method === 'POST' && path === '/alerts/events/mark-read') {
      const ids = ((body as { event_ids?: string[] })?.event_ids ?? []) as string[];
      state.markRead.push(ids);
      let marked = 0;
      for (const a of all()) {
        if (ids.includes(a.event_id) && !a.read_at) {
          a.read_at = '2026-12-28T12:00:00Z';
          marked += 1;
        }
      }
      return { json: { marked } };
    }
    const pid = query.get('portfolio_id');
    if (method !== 'GET' || !pid) return undefined;
    const fx = byPortfolio[pid] ?? {};
    if (path === '/alerts/events') {
      if (fx.failAlerts) return { status: 500, json: { detail: 'boom' } };
      const limit = Number(query.get('limit') ?? 30);
      const items = [...(fx.alerts ?? [])]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit);
      return {
        json: { items, total: (fx.alerts ?? []).length, limit, offset: 0 },
        delayMs: fx.delayMs,
      };
    }
    if (path === '/portfolios/events') {
      if (fx.failEvents) return { status: 500, json: { detail: 'boom' } };
      const items = fx.events ?? [];
      return { json: { items, total: items.length, limit: 30, offset: 0 }, delayMs: fx.delayMs };
    }
    return undefined;
  };
  return { handler, state };
}
