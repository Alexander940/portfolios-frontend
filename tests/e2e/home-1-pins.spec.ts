import { test, expect, type Page } from '@playwright/test';
import {
  P,
  T,
  mockApi,
  pinsHandlers,
  portfolioPin,
  seedAuth,
  trackerPin,
  type Handler,
} from './home-helpers';

/**
 * E2E for portfolios-backend#433 — home: pinned row, picker and empty state.
 *
 * The body of each pinned element (#434, #435) and its alerts (#436) are other
 * specs; here every element endpoint answers 404 through `quiet`, so the page
 * shell is what is under test.
 */

const THREE = [portfolioPin(P.core), portfolioPin(P.momo), trackerPin(T.trendA)];

/** Element endpoints the body may call: answered, but not under test here. */
const quiet: Handler = ({ method, path }) =>
  method === 'GET' && /^\/(portfolios\/[^/]+(\/.*)?|strategies\/.+)$/.test(path) &&
  !['/portfolios/', '/portfolios/shared-with-me'].includes(path)
    ? { status: 404, json: { detail: 'Not under test' } }
    : undefined;

async function open(page: Page, pins = THREE, storage: Record<string, string> = {}) {
  const { handler, state } = pinsHandlers(pins);
  await seedAuth(page, storage);
  const mock = await mockApi(page, [handler, quiet]);
  await page.goto('/dashboard');
  return { mock, state };
}

const pinButtons = (page: Page) => page.getByTestId('home-pin');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test.describe('Home — pinned row (#433)', () => {
  test('shows the pins in order, with their kind, and selects the first', async ({ page }) => {
    const { mock } = await open(page);

    await expect(pinButtons(page)).toHaveCount(3);
    await expect(pinButtons(page).nth(0)).toHaveText(/Portfolio\s*Conservative Core/);
    await expect(pinButtons(page).nth(1)).toHaveText(/Portfolio\s*US Momentum/);
    await expect(pinButtons(page).nth(2)).toHaveText(/Tracker\s*Trend rating A, top 15/);

    await expect(pinButtons(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(pinButtons(page).nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'portfolio');
    await expect(heading(page)).toHaveText('Conservative Core');

    expect(mock.escaped).toEqual([]);
    expect(mock.unmocked).toEqual([]);
  });

  test('choosing another pin swaps the body and survives a reload', async ({ page }) => {
    await open(page);
    await pinButtons(page).nth(2).click();

    await expect(page.getByTestId('home-body')).toHaveAttribute('data-kind', 'tracker');
    await expect(heading(page)).toHaveText('Trend rating A, top 15');
    await expect(pinButtons(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(pinButtons(page).nth(0)).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(heading(page)).toHaveText('Trend rating A, top 15');
    await expect(pinButtons(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a remembered pin that is no longer pinned falls back to the first', async ({ page }) => {
    await open(page, THREE, { 'home:lastPin': `portfolio:${P.growth.id}` });
    await expect(heading(page)).toHaveText('Conservative Core');
    await expect(pinButtons(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Home — empty state and picker (#433)', () => {
  test('without pins it explains pinning, and the first pin can be added from there', async ({
    page,
  }) => {
    const { mock } = await open(page, []);

    await expect(page.getByTestId('home-empty')).toBeVisible();
    await expect(heading(page)).toHaveText('Home');
    await expect(page.getByTestId('home-pins')).toHaveCount(0);

    await page.getByTestId('home-empty-choose').click();
    const picker = page.getByTestId('home-picker');
    await expect(picker.getByTestId('home-picker-row')).toHaveCount(9); // 6 own + 1 shared + 2 trackers
    await expect(picker).toContainText('Shared by owner@test.local');
    await expect(picker).not.toContainText('Draft without tracker');
    await expect(page.getByTestId('home-picker-count')).toHaveText('0 of 6 pinned');

    await picker.getByRole('button', { name: 'Pin US Momentum' }).click();
    await expect(page.getByTestId('home-picker-count')).toHaveText('1 of 6 pinned');

    const puts = mock.callsTo('PUT', '/home/pins');
    expect(puts).toHaveLength(1);
    expect(puts[0].body).toEqual({ pins: [{ kind: 'portfolio', id: P.momo.id }] });

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('home-empty')).toHaveCount(0);
    await expect(pinButtons(page)).toHaveCount(1);
    await expect(heading(page)).toHaveText('US Momentum');
    expect(mock.escaped).toEqual([]);
    expect(mock.unmocked).toEqual([]);
  });

  test('pinning a tracker sends its strategy id; unpinning sends the list without it', async ({
    page,
  }) => {
    const { mock } = await open(page);
    await page.getByTestId('home-pin-add').click();
    const picker = page.getByTestId('home-picker');

    await picker.getByRole('button', { name: 'Pin Runway exits, challenger' }).click();
    await expect(page.getByTestId('home-picker-count')).toHaveText('4 of 6 pinned');
    await picker.getByRole('button', { name: 'Unpin US Momentum' }).click();
    await expect(page.getByTestId('home-picker-count')).toHaveText('3 of 6 pinned');

    const bodies = mock.callsTo('PUT', '/home/pins').map((c) => c.body);
    expect(bodies).toEqual([
      {
        pins: [
          { kind: 'portfolio', id: P.core.id },
          { kind: 'portfolio', id: P.momo.id },
          { kind: 'tracker', id: T.trendA.strategyId },
          { kind: 'tracker', id: T.runway.strategyId },
        ],
      },
      {
        pins: [
          { kind: 'portfolio', id: P.core.id },
          { kind: 'tracker', id: T.trendA.strategyId },
          { kind: 'tracker', id: T.runway.strategyId },
        ],
      },
    ]);

    await page.keyboard.press('Escape');
    await expect(pinButtons(page)).toHaveCount(3);
    await expect(pinButtons(page).nth(2)).toHaveText(/Tracker\s*Runway exits, challenger/);
  });

  test('unpinning the selected element moves the selection to the first one left', async ({
    page,
  }) => {
    await open(page);
    await page.getByTestId('home-pin-add').click();
    await page
      .getByTestId('home-picker')
      .getByRole('button', { name: 'Unpin Conservative Core' })
      .click();
    await page.keyboard.press('Escape');
    await expect(heading(page)).toHaveText('US Momentum');
  });

  test('with six pinned nothing else can be added', async ({ page }) => {
    const six = [P.core, P.momo, P.cop, P.quality, P.income, P.growth].map((p) =>
      portfolioPin(p),
    );
    const { mock } = await open(page, six);
    await page.getByTestId('home-pin-add').click();
    const picker = page.getByTestId('home-picker');

    await expect(page.getByTestId('home-picker-count')).toHaveText(
      '6 of 6 pinned · Unpin one to add another.',
    );
    await expect(picker.getByRole('button', { name: 'Pin Family Fund' })).toBeDisabled();
    await expect(
      picker.getByRole('button', { name: 'Pin Trend rating A, top 15' }),
    ).toBeDisabled();
    await expect(picker.getByRole('button', { name: 'Unpin Income Ladder' })).toBeEnabled();
    expect(mock.callsTo('PUT', '/home/pins')).toHaveLength(0);
  });
});

test.describe('Home — errors, layout and navigation (#433)', () => {
  test('a failed load shows an error and retrying asks again', async ({ page }) => {
    const { handler } = pinsHandlers(THREE, { failFirstGet: true });
    await seedAuth(page);
    const mock = await mockApi(page, [handler, quiet]);
    await page.goto('/dashboard');

    await expect(page.getByTestId('home-error')).toContainText("Couldn't load your pinned items");
    await expect(page.getByTestId('home-pins')).toHaveCount(0);

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(pinButtons(page)).toHaveCount(3);
    expect(mock.callsTo('GET', '/home/pins')).toHaveLength(2);
  });

  test('at 375 px nothing scrolls sideways, even with long names', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const long = {
      id: P.core.id,
      name: 'Conservative Core — dividend growers with a very long descriptive name '.repeat(2),
    };
    await open(page, [portfolioPin(long), portfolioPin(P.momo), trackerPin(T.trendA)]);
    await expect(pinButtons(page)).toHaveCount(3);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('the sidebar marks Home active on /dashboard only', async ({ page }) => {
    await open(page);
    const home = page.getByLabel('Primary navigation').getByRole('link', {
      name: 'Home',
    });
    await expect(home).toHaveClass(/active/);

    await page.goto('/dashboard/alerts');
    await expect(home).toBeVisible();
    await expect(home).not.toHaveClass(/active/);
  });
});
