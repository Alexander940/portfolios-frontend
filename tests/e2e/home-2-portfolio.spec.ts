import { test, expect, type Page } from '@playwright/test';
import { rangeStart } from '../../src/features/home/ranges';
import {
  P,
  curveOf,
  elementHandler,
  mockApi,
  pinsHandlers,
  portfolioPin,
  positionRow,
  rebalanceRow,
  seedAuth,
  type ElementFixture,
} from './home-helpers';

/**
 * E2E for portfolios-backend#434 — home body of a pinned portfolio: figures,
 * curve vs benchmark, top positions, last rebalance and recent activity.
 */

const YTD = curveOf([
  ['2026-01-02', 0, 0],
  ['2026-06-30', 8.4, 7.2],
  ['2026-12-23', 13.17, 14.0],
  ['2026-12-24', 12.6, 14.1],
]);
const ONE_MONTH = curveOf([
  ['2026-11-24', 0, 0],
  ['2026-12-23', 1.8, 1.2],
  ['2026-12-24', 2.1, 1.4],
]);

const THREE_POSITIONS = [
  positionRow('JNJ', 'Johnson & Johnson', 5.4, 5314.69, 661.2, 14.2, 3),
  positionRow('PG', 'Procter & Gamble', 5.1, 5019.43, 410.3, 8.9, 2),
  positionRow('PEP', 'PepsiCo', 4.5, 4428.9, -108.9, -2.4, -1),
];

function core(over: ElementFixture = {}): ElementFixture {
  return {
    portfolio: { name: P.core.name, last_rebalance_date: '2026-12-01' },
    positions: THREE_POSITIONS,
    curve: (start) => (start === rangeStart('1M') ? ONE_MONTH : YTD),
    rebalances: [rebalanceRow('2026-12-01', 2, 2), rebalanceRow('2026-11-02', 1, 3)],
    ...over,
  };
}

async function open(page: Page, fixture: ElementFixture = core()) {
  const { handler } = pinsHandlers([portfolioPin(P.core)]);
  await seedAuth(page);
  const mock = await mockApi(page, [handler, elementHandler({ [P.core.id]: fixture })]);
  await page.goto('/dashboard');
  await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'portfolio');
  return mock;
}

const kpi = (page: Page, id: string) => page.getByTestId(`home-kpi-${id}`);

test.describe('Home — pinned portfolio (#434)', () => {
  test('the four figures match the API, and negatives carry a sign', async ({ page }) => {
    const mock = await open(page);

    await expect(kpi(page, 'value')).toContainText('$14,763.02');
    await expect(kpi(page, 'value')).toContainText('3 positions');
    // (112.60 / 113.17 − 1) = −0.50 %
    await expect(kpi(page, 'day')).toContainText('−0.50%');
    await expect(kpi(page, 'day')).toContainText('vs Dec 23, 2026');
    await expect(kpi(page, 'day').locator('.stat-value')).toHaveClass(/neg/);
    await expect(kpi(page, 'return')).toContainText('Return YTD');
    await expect(kpi(page, 'return')).toContainText('+12.6%');
    await expect(kpi(page, 'return')).toContainText('1.5 pts behind SPY');
    await expect(kpi(page, 'pnl')).toContainText('+$962.60');
    await expect(kpi(page, 'pnl')).toContainText('+7.0% on cost');

    await expect(page.getByTestId('home-open')).toHaveAttribute(
      'href',
      `/dashboard/analysis/${P.core.id}`,
    );
    expect(mock.escaped).toEqual([]);
    expect(mock.unmocked).toEqual([]);
  });

  test('changing the range asks for the curve from the right start and updates both returns', async ({
    page,
  }) => {
    const mock = await open(page);
    const curveCalls = () => mock.callsTo('GET', `/portfolios/${P.core.id}/performance/curve`);

    await expect(page.getByTestId('home-chart-ret')).toHaveText('+12.6%');
    await expect(page.getByTestId('home-chart-bench')).toHaveText('+14.1%');
    expect(curveCalls()).toHaveLength(1);
    expect(curveCalls()[0].query.get('start')).toBe(rangeStart('YTD'));
    expect(curveCalls()[0].query.get('benchmark')).toBe('SPY');

    await page.getByRole('button', { name: '1M', exact: true }).click();
    await expect(page.getByTestId('home-chart-ret')).toHaveText('+2.1%');
    await expect(page.getByTestId('home-chart-bench')).toHaveText('+1.4%');
    await expect(kpi(page, 'return')).toContainText('Return 1M');
    await expect(kpi(page, 'return')).toContainText('0.7 pts ahead of SPY');
    await expect(page.getByRole('button', { name: '1M', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(curveCalls()).toHaveLength(2);
    expect(curveCalls()[1].query.get('start')).toBe(rangeStart('1M'));
  });

  test('the table shows the six heaviest positions, in the order of the API', async ({ page }) => {
    const many = Array.from({ length: 22 }, (_, i) =>
      positionRow(`T${String(i).padStart(2, '0')}`, `Company ${i}`, 9 - i * 0.3, 1000 - i, 10, 1, 2),
    );
    const mock = await open(page, core({ positions: many }));

    const rows = page.getByTestId('home-position-row');
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(0)).toContainText('T00');
    await expect(rows.nth(5)).toContainText('T05');
    await expect(page.getByTestId('home-positions-count')).toHaveText('6 of 22, by weight');
    await expect(kpi(page, 'value')).toContainText('22 positions');

    const call = mock.callsTo('GET', `/portfolios/${P.core.id}/positions`)[0];
    expect(call.query.get('sort_by')).toBe('weight');
    expect(call.query.get('sort_order')).toBe('desc');
  });

  test('with fewer positions it shows those; with none, an empty state', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('home-position-row')).toHaveCount(3);
    await expect(page.getByTestId('home-positions-count')).toHaveText('3 of 3, by weight');
    const first = page.getByTestId('home-position-row').first();
    await expect(first).toContainText('JNJ');
    await expect(first).toContainText('5.4%');
    await expect(first).toContainText('$5,314.69');
    await expect(first).toContainText('+14.2%');
    await expect(page.getByTestId('home-position-row').nth(2)).toContainText('−2.4%');
  });

  test('a portfolio without positions says so', async ({ page }) => {
    await open(page, core({ positions: [] }));
    await expect(page.getByTestId('home-positions-empty')).toBeVisible();
    await expect(page.getByTestId('home-position-row')).toHaveCount(0);
    await expect(kpi(page, 'value')).toContainText('0 positions');
  });

  test('a peso-quoted holding is flagged; values stay in dollars like the positions page', async ({
    page,
  }) => {
    await open(
      page,
      core({
        portfolio: { name: P.core.name, currency: 'COP' },
        positions: [
          positionRow('ECOPETROL.CL', 'Ecopetrol', 12, 4200.5, 120, 2.9, 1, {
            currency: 'COP',
            price_local: '2150.00',
            fx_rate: '4085.20',
          }),
          positionRow('JNJ', 'Johnson & Johnson', 5.4, 5314.69, 661.2, 14.2, 3),
        ],
      }),
    );
    const rows = page.getByTestId('home-position-row');
    await expect(rows.nth(0).getByTestId('currency-badge')).toHaveText('COP');
    await expect(rows.nth(0)).toContainText('$4,200.50');
    await expect(rows.nth(1).getByTestId('currency-badge')).toHaveCount(0);
  });

  test('the rebalance card shows the last date and hides the action from a viewer', async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByTestId('home-rebalance-date')).toHaveText('Dec 1, 2026');
    await expect(page.getByTestId('home-rebalance-action')).toHaveAttribute(
      'href',
      `/dashboard/analysis/${P.core.id}`,
    );

    await page.unrouteAll();
    await open(
      page,
      core({
        portfolio: {
          name: P.core.name,
          last_rebalance_date: null,
          is_owner: false,
          permission: 'viewer',
        },
      }),
    );
    await expect(page.getByTestId('home-rebalance-date')).toHaveText('Never rebalanced');
    await expect(page.getByTestId('home-rebalance-action')).toHaveCount(0);
  });

  test('recent activity lists the last four rebalances, newest first', async ({ page }) => {
    await open(
      page,
      core({
        rebalances: [
          rebalanceRow('2026-09-01', 1, 1),
          rebalanceRow('2026-12-01', 3, 2),
          rebalanceRow('2026-07-01', 1, 0),
          rebalanceRow('2026-11-02', 0, 1),
          rebalanceRow('2026-10-01', 2, 2),
          rebalanceRow('2026-08-03', 1, 1),
        ],
      }),
    );
    const rows = page.getByTestId('home-activity-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Dec 1, 2026');
    await expect(rows.nth(0)).toContainText('3 sells, 2 buys');
    await expect(rows.nth(1)).toContainText('Nov 2, 2026');
    await expect(rows.nth(1)).toContainText('0 sells, 1 buy');
    await expect(rows.nth(3)).toContainText('Sep 1, 2026');
  });

  test('a failing curve shows its own notice; the rest stays, and retrying recovers', async ({
    page,
  }) => {
    const fail = new Set<'curve'>(['curve']);
    await open(page, core({ fail }));

    const chart = page.getByTestId('home-chart');
    await expect(chart.getByTestId('home-section-error')).toContainText(
      "Couldn't load the performance curve",
    );
    await expect(kpi(page, 'value')).toContainText('$14,763.02');
    await expect(kpi(page, 'return')).toContainText('—');
    await expect(page.getByTestId('home-position-row')).toHaveCount(3);
    await expect(page.getByTestId('home-activity-row')).toHaveCount(2);

    fail.clear();
    await chart.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('home-chart-ret')).toHaveText('+12.6%');
    await expect(chart.getByTestId('home-section-error')).toHaveCount(0);
  });

  test('at 375 px the page does not scroll sideways; the table scrolls in its own box', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page);
    await expect(page.getByTestId('home-position-row')).toHaveCount(3);
    await expect(page.getByTestId('home-chart-ret')).toHaveText('+12.6%');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
