import { test, expect, type Page } from '@playwright/test';
import {
  P,
  T,
  alertEvent,
  alertsHandler,
  curveOf,
  elementHandler,
  mockApi,
  pinsHandlers,
  portfolioEvent,
  portfolioPin,
  positionRow,
  seedAuth,
  trackerHandler,
  trackerPin,
  type AlertsFixture,
  type PinFixture,
} from './home-helpers';

/**
 * E2E for portfolios-backend#436 — alerts panel of the pinned element: alert
 * events of its holdings + rating changes and deals, newest first, max 6.
 */

const CORE_POSITIONS = [
  positionRow('JNJ', 'Johnson & Johnson', 5.4, 5314.69, 661.2, 14.2, 3),
  positionRow('PG', 'Procter & Gamble', 5.1, 5019.43, 410.3, 8.9, 2),
  positionRow('KO', 'Coca-Cola', 4.9, 4822.58, 145.0, 3.1, -1),
  positionRow('PEP', 'PepsiCo', 4.5, 4428.9, -108.9, -2.4, -1),
];
const TRACKER_POSITIONS = [positionRow('NVDA', 'NVIDIA', 8.1, 9592.87, 2210.4, 29.9, 3)];

// 4 eventos de alerta + 5 del portafolio (uno es `mover`): 8 visibles, se muestran 6.
function coreAlerts(): AlertsFixture {
  return {
    alerts: [
      alertEvent(1, 'JNJ', '2026-12-24', 'JNJ crossed above $160'),
      alertEvent(2, 'PG', '2026-12-22', 'PG rating fell to +1', true),
      alertEvent(3, 'KO', '2026-12-19', 'KO 52-week high'),
      alertEvent(4, 'PEP', '2026-12-10', 'PEP earnings surprise', true),
    ],
    events: [
      portfolioEvent('upgrade', 'PG', '2026-12-23'),
      portfolioEvent('mover', 'JNJ', '2026-12-24'),
      portfolioEvent('deal', 'KO', '2026-12-21'),
      portfolioEvent('downgrade', 'PEP', '2026-12-18'),
      portfolioEvent('upgrade', 'JNJ', '2026-12-15'),
    ],
  };
}

interface Setup {
  pins?: PinFixture[];
  core?: AlertsFixture;
  tracker?: AlertsFixture;
}

async function open(page: Page, setup: Setup = {}) {
  const { handler } = pinsHandlers(setup.pins ?? [portfolioPin(P.core)]);
  const alerts = alertsHandler({
    [P.core.id]: setup.core ?? coreAlerts(),
    [T.trendA.portfolioId]: setup.tracker ?? {},
  });
  await seedAuth(page);
  const mock = await mockApi(page, [
    alerts.handler,
    handler,
    trackerHandler({ [T.trendA.strategyId]: { t: T.trendA } }),
    elementHandler({
      [P.core.id]: {
        portfolio: { name: P.core.name },
        positions: CORE_POSITIONS,
        curve: () => curveOf([['2026-01-02', 0, 0], ['2026-12-24', 12.6, 14.1]]),
      },
      [T.trendA.portfolioId]: {
        positions: TRACKER_POSITIONS,
        curve: () => curveOf([['2026-03-02', 0, 0], ['2026-12-24', 18.4, 14.1]]),
      },
    }),
  ]);
  await page.goto('/dashboard');
  return { mock, alerts };
}

const rows = (page: Page) => page.getByTestId('home-alert-row');

test.describe('Home — alerts of the pinned element (#436)', () => {
  test('both requests carry the portfolio id; six rows, newest first, no movers', async ({
    page,
  }) => {
    const { mock } = await open(page);
    await expect(rows(page)).toHaveCount(6);

    const expected = [
      ['alert', 'JNJ', 'Dec 24, 2026', 'JNJ crossed above $160'],
      ['trend', 'PG', 'Dec 23, 2026', 'Upgraded from +1 to +2'],
      ['alert', 'PG', 'Dec 22, 2026', 'PG rating fell to +1'],
      ['deal', 'KO', 'Dec 21, 2026', 'Acquisition announced by Acme Corp'],
      ['alert', 'KO', 'Dec 19, 2026', 'KO 52-week high'],
      ['trend', 'PEP', 'Dec 18, 2026', 'Downgraded from +2 to -1'],
    ];
    for (const [i, [kind, ticker, date, text]] of expected.entries()) {
      const row = rows(page).nth(i);
      await expect(row).toHaveAttribute('data-kind', kind);
      await expect(row).toContainText(ticker);
      await expect(row).toContainText(date);
      await expect(row).toContainText(text);
    }
    // La etiqueta de tipo se lee como texto, no sólo por color.
    await expect(rows(page).nth(0)).toContainText('Alert');
    await expect(rows(page).nth(1)).toContainText('Trend');
    await expect(rows(page).nth(3)).toContainText('Deal');
    await expect(page.getByTestId('home-alerts')).not.toContainText('5.2');

    // Sin leer: punto y negrita. Leídas: ninguno.
    await expect(rows(page).nth(0).getByTestId('home-alert-unread')).toHaveCount(1);
    await expect(rows(page).nth(0).locator('.home-alert-text')).toHaveClass(/unread/);
    await expect(rows(page).nth(2).getByTestId('home-alert-unread')).toHaveCount(0);
    await expect(page.getByTestId('home-alerts-unread')).toHaveText('2 unread');

    const a = mock.callsTo('GET', '/alerts/events').filter((c) => c.query.get('portfolio_id'));
    const e = mock.callsTo('GET', '/portfolios/events');
    expect(a).toHaveLength(1);
    expect(a[0].query.get('portfolio_id')).toBe(P.core.id);
    expect(a[0].query.get('limit')).toBe('6');
    expect(e).toHaveLength(1);
    expect(e[0].query.get('portfolio_id')).toBe(P.core.id);
    expect(mock.escaped).toEqual([]);
    expect(mock.unmocked).toEqual([]);
  });

  test('with a tracker, both requests carry the portfolio id of the tracker', async ({ page }) => {
    const { mock } = await open(page, {
      pins: [trackerPin(T.trendA)],
      tracker: { alerts: [alertEvent(9, 'NVDA', '2026-12-24', 'NVDA crossed above $900')] },
    });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('NVDA crossed above $900');

    const a = mock.callsTo('GET', '/alerts/events').filter((c) => c.query.get('portfolio_id'));
    const e = mock.callsTo('GET', '/portfolios/events');
    expect(a.map((c) => c.query.get('portfolio_id'))).toEqual([T.trendA.portfolioId]);
    expect(e.map((c) => c.query.get('portfolio_id'))).toEqual([T.trendA.portfolioId]);
  });

  test('switching pins with a slow answer leaves no row of the previous element', async ({
    page,
  }) => {
    await open(page, {
      pins: [portfolioPin(P.core, 0), trackerPin(T.trendA, 1)],
      tracker: {
        alerts: [alertEvent(9, 'NVDA', '2026-12-24', 'NVDA crossed above $900')],
        delayMs: 1500,
      },
    });
    await expect(rows(page)).toHaveCount(6);

    await page.getByTestId('home-pin').filter({ hasText: T.trendA.name }).click();
    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'tracker');
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId('home-alerts')).not.toContainText('JNJ');

    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('NVDA');
  });

  test('opening an unread alert marks it read, lowers the bell count and opens the symbol', async ({
    page,
  }) => {
    const { alerts } = await open(page);
    await expect(page.getByTestId('bell-badge')).toHaveText('2');

    await rows(page).nth(0).getByRole('button').click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('symbol-ticker')).toHaveText('JNJ');
    await expect(dialog.getByTestId('symbol-name')).toHaveText('Johnson & Johnson');
    await expect(page.getByTestId('bell-badge')).toHaveText('1');
    expect(alerts.state.markRead).toEqual([['evt-1']]);
    await expect(rows(page).nth(0).getByTestId('home-alert-unread')).toHaveCount(0);
    await expect(page.getByTestId('home-alerts-unread')).toHaveText('1 unread');
  });

  test('opening a rating change or an already read alert sends no mark-read', async ({ page }) => {
    const { alerts } = await open(page);
    await rows(page).nth(1).getByRole('button').click();
    await expect(page.getByRole('dialog').getByTestId('symbol-ticker')).toHaveText('PG');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await rows(page).nth(2).getByRole('button').click();
    await expect(page.getByRole('dialog').getByTestId('symbol-ticker')).toHaveText('PG');

    expect(alerts.state.markRead).toEqual([]);
    await expect(page.getByTestId('bell-badge')).toHaveText('2');
  });

  test('without events it shows the empty state with a way to create an alert', async ({
    page,
  }) => {
    await open(page, { core: {} });
    const empty = page.getByTestId('home-alerts-empty');
    await expect(empty).toContainText('No alerts on this portfolio');
    await expect(empty.getByRole('link', { name: 'Create an alert' })).toHaveAttribute(
      'href',
      '/dashboard/alerts',
    );
    await expect(
      page.getByTestId('home-alerts').getByRole('link', { name: 'Manage alerts' }),
    ).toHaveAttribute('href', '/dashboard/alerts');
  });

  test('if the alert events fail, the portfolio rows stay with a one-line notice', async ({
    page,
  }) => {
    await open(page, { core: { ...coreAlerts(), failAlerts: true } });
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).first()).toContainText('Upgraded from +1 to +2');
    await expect(page.getByTestId('home-alerts-partial')).toContainText(
      "Couldn't load your alert events",
    );
    // El resto de la home sigue en pie.
    await expect(page.getByTestId('home-position-row')).toHaveCount(4);
  });

  test('if both fail, a notice with retry; retrying brings the rows', async ({ page }) => {
    const core: AlertsFixture = { ...coreAlerts(), failAlerts: true, failEvents: true };
    await open(page, { core });
    const error = page.getByTestId('home-alerts-error');
    await expect(error).toContainText("Couldn't load the alerts");
    await expect(rows(page)).toHaveCount(0);

    core.failAlerts = false;
    core.failEvents = false;
    await error.getByRole('button', { name: 'Try again' }).click();
    await expect(rows(page)).toHaveCount(6);
  });

  test('at 375 px the page does not scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page);
    await expect(rows(page)).toHaveCount(6);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
