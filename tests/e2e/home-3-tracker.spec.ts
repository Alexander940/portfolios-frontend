import { test, expect, type Page } from '@playwright/test';
import {
  P,
  T,
  curveOf,
  elementHandler,
  mockApi,
  pinsHandlers,
  portfolioPin,
  positionRow,
  rebalanceRow,
  seedAuth,
  trackerHandler,
  trackerPin,
  trackerRebalanceRow,
  type PinFixture,
  type TrackerFixture,
} from './home-helpers';

/**
 * E2E for portfolios-backend#435 — home body of a pinned tracker: status,
 * figures, curve and holdings of its portfolio, next rebalance, last rebalances.
 */

// Última fecha con precios: 2026-12-24. Desde el inicio: tracker +18.4 %, SPY +14.1 %.
const CURVE = curveOf([
  ['2026-03-02', 0, 0],
  ['2026-08-31', 9.2, 8.0],
  ['2026-12-23', 18.9, 14.0],
  ['2026-12-24', 18.4, 14.1],
]);

const HOLDINGS = [
  positionRow('NVDA', 'NVIDIA', 8.1, 9592.87, 2210.4, 29.9, 3),
  positionRow('AVGO', 'Broadcom', 7.4, 8763.86, 1320.0, 17.7, 2),
];

const PORTFOLIO_POSITIONS = [positionRow('JNJ', 'Johnson & Johnson', 5.4, 5314.69, 661.2, 14.2, 3)];

interface Setup {
  pins?: PinFixture[];
  tracker?: TrackerFixture;
}

async function open(page: Page, setup: Setup = {}) {
  const { handler } = pinsHandlers(setup.pins ?? [trackerPin(T.trendA)]);
  await seedAuth(page);
  const mock = await mockApi(page, [
    handler,
    trackerHandler({ [T.trendA.strategyId]: { t: T.trendA, ...setup.tracker } }),
    elementHandler({
      [T.trendA.portfolioId]: { positions: HOLDINGS, curve: () => CURVE },
      [P.core.id]: {
        portfolio: { name: P.core.name, last_rebalance_date: '2026-12-01' },
        positions: PORTFOLIO_POSITIONS,
        curve: () => curveOf([['2026-01-02', 0, 0], ['2026-12-24', 12.6, 14.1]]),
        rebalances: [rebalanceRow('2026-12-01', 2, 2)],
      },
    }),
  ]);
  await page.goto('/dashboard');
  return mock;
}

const kpi = (page: Page, id: string) => page.getByTestId(`home-kpi-${id}`);

test.describe('Home — pinned tracker (#435)', () => {
  test('the figures match the tracker and the curve of its portfolio', async ({ page }) => {
    const mock = await open(page);
    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'tracker');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(T.trendA.name);
    await expect(page.getByTestId('home-tracker-status')).toHaveText('Active');

    await expect(kpi(page, 'return')).toContainText('+18.4%');
    await expect(kpi(page, 'return')).toContainText('Since Mar 2, 2026');
    // 18.4 − 14.1 = +4.3 puntos
    await expect(kpi(page, 'vs')).toContainText('+4.3 pts');
    await expect(kpi(page, 'vs')).toContainText('SPY +14.1% in the same period');
    await expect(kpi(page, 'value')).toContainText('$118,430.55');
    await expect(kpi(page, 'value')).toContainText('$2,310.40 in cash');
    await expect(kpi(page, 'holdings').locator('.stat-value')).toHaveText('15');

    await expect(page.getByTestId('home-open')).toHaveText('Open tracker');
    await expect(page.getByTestId('home-open')).toHaveAttribute(
      'href',
      `/dashboard/strategy/${T.trendA.strategyId}`,
    );
    await expect(page.getByTestId('home-tracker-notice')).toHaveCount(0);
    expect(mock.escaped).toEqual([]);
    expect(mock.unmocked).toEqual([]);
  });

  test('curve and holdings are asked with the portfolio id of the tracker, never the strategy id', async ({
    page,
  }) => {
    const mock = await open(page);
    await expect(page.getByTestId('home-position-row')).toHaveCount(2);
    await expect(page.getByTestId('home-position-row').first()).toContainText('NVDA');
    await expect(page.getByTestId('home-chart-ret')).toHaveText('+18.4%');
    await expect(page.getByRole('link', { name: 'All holdings' })).toHaveAttribute(
      'href',
      `/dashboard/strategy/${T.trendA.strategyId}`,
    );

    expect(mock.callsTo('GET', `/portfolios/${T.trendA.portfolioId}/positions`)).toHaveLength(1);
    expect(
      mock.callsTo('GET', `/portfolios/${T.trendA.portfolioId}/performance/curve`).length,
    ).toBeGreaterThanOrEqual(1);
    const wrong = mock.calls.filter((c) => c.path.startsWith(`/portfolios/${T.trendA.strategyId}`));
    expect(wrong).toEqual([]);
  });

  test('a paused tracker shows the badge and a one-line notice with a link', async ({ page }) => {
    await open(page, { tracker: { tracker: { status: 'paused' } } });
    await expect(page.getByTestId('home-tracker-status')).toHaveText('Paused');
    const notice = page.getByTestId('home-tracker-notice');
    await expect(notice).toContainText('paused');
    await expect(notice.getByRole('link', { name: 'Open tracker' })).toHaveAttribute(
      'href',
      `/dashboard/strategy/${T.trendA.strategyId}`,
    );
  });

  test('a tracker whose last evaluation failed shows the error notice', async ({ page }) => {
    await open(page, {
      tracker: { tracker: { status: 'error', last_error: 'No prices for 2026-12-24' } },
    });
    await expect(page.getByTestId('home-tracker-status')).toHaveText('Error');
    await expect(page.getByTestId('home-tracker-notice')).toContainText(
      'The last evaluation failed: No prices for 2026-12-24',
    );
  });

  test('next rebalance: 5 days away is due soon, 20 is on schedule, none is not scheduled', async ({
    page,
  }) => {
    // 5 días después de la última fecha de precios (2026-12-24).
    await open(page, { tracker: { tracker: { next_rebalance_date: '2026-12-29' } } });
    await expect(page.getByTestId('home-rebalance-date')).toHaveText('Dec 29, 2026');
    await expect(page.getByTestId('home-rebalance-chip')).toHaveText('Due soon');
    await expect(page.getByTestId('home-rebalance')).toContainText('In 5 days');

    await page.unrouteAll();
    await open(page, { tracker: { tracker: { next_rebalance_date: '2027-01-13' } } });
    await expect(page.getByTestId('home-rebalance-date')).toHaveText('Jan 13, 2027');
    await expect(page.getByTestId('home-rebalance-chip')).toHaveText('On schedule');
    await expect(page.getByTestId('home-rebalance')).toContainText('In 20 days');

    await page.unrouteAll();
    await open(page, { tracker: { tracker: { next_rebalance_date: null } } });
    await expect(page.getByTestId('home-rebalance-date')).toHaveText('Not scheduled');
    await expect(page.getByTestId('home-rebalance-chip')).toHaveCount(0);
  });

  test('of six rebalances it shows the last four, newest first', async ({ page }) => {
    await open(page, {
      tracker: {
        rebalances: [
          trackerRebalanceRow(1, '2026-07-01', 15),
          trackerRebalanceRow(2, '2026-08-03', 4),
          trackerRebalanceRow(3, '2026-09-01', 6),
          trackerRebalanceRow(4, '2026-10-01', 0, true),
          trackerRebalanceRow(5, '2026-11-02', 1),
          trackerRebalanceRow(6, '2026-12-01', 5),
        ],
      },
    });
    const rows = page.getByTestId('home-activity-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Dec 1, 2026');
    await expect(rows.nth(0)).toContainText('5 trades');
    await expect(rows.nth(1)).toContainText('Nov 2, 2026');
    await expect(rows.nth(1)).toContainText('1 trade');
    await expect(rows.nth(2)).toContainText('Oct 1, 2026');
    await expect(rows.nth(2)).toContainText('Rebalance skipped');
    await expect(rows.nth(3)).toContainText('Sep 1, 2026');
  });

  test('switching from a portfolio to a slow tracker leaves no figure of the portfolio on screen', async ({
    page,
  }) => {
    await open(page, {
      pins: [portfolioPin(P.core, 0), trackerPin(T.trendA, 1)],
      tracker: { delayMs: 1500 },
    });
    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'portfolio');
    await expect(kpi(page, 'value')).toContainText('$5,314.69');

    await page.getByTestId('home-pin').filter({ hasText: T.trendA.name }).click();
    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'tracker');
    // Mientras el tracker carga: ni cifras ni filas del portafolio.
    await expect(page.getByTestId('home-body')).not.toContainText('$5,314.69');
    await expect(page.getByTestId('home-body')).not.toContainText('JNJ');
    await expect(page.getByTestId('home-kpi-pnl')).toHaveCount(0);
    await expect(kpi(page, 'value').locator('.stat-value')).toHaveText('—');
    await expect(page.getByTestId('home-tracker-status')).toHaveCount(0);

    await expect(kpi(page, 'value')).toContainText('$118,430.55');
    await expect(page.getByTestId('home-tracker-status')).toHaveText('Active');
  });

  test('a failing tracker request says so and keeps holdings and curve', async ({ page }) => {
    await open(page, { tracker: { failTracker: true } });
    await expect(page.getByTestId('home-tracker-error')).toContainText("Couldn't load this tracker");
    await expect(page.getByTestId('home-position-row')).toHaveCount(2);
    await expect(page.getByTestId('home-chart-ret')).toHaveText('+18.4%');
    await expect(kpi(page, 'vs')).toContainText('+4.3 pts');
  });

  test('at 375 px the page does not scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, { tracker: { tracker: { status: 'paused' } } });
    await expect(page.getByTestId('home-tracker-notice')).toBeVisible();
    await expect(page.getByTestId('home-position-row')).toHaveCount(2);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
