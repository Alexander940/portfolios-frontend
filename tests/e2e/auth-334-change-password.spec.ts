import { test, expect, type Page, type Request, type Route } from '@playwright/test';

/**
 * E2E issue #334 — «Change password» en el menú de usuario.
 *
 * Contrato (portfolios-backend `feat/password-change`):
 *   POST /auth/change-password  {current_password, new_password}
 *   200 → Token {access_token, token_type}; contraseña actual mala → 400.
 *
 * Toda la API está mockeada con `page.route`: las peticiones al origen de la
 * API que ningún mock atiende reciben un 404 y quedan anotadas en `unmocked`;
 * cualquier otro origen externo (fuentes) se aborta. Ninguna petición sale de
 * la máquina. Contraseñas y correos son ficticios.
 */

const USER = {
  user_id: '33433433-3343-3343-3343-333433343334',
  email: 'e2e-334@test.local',
  username: 'e2euser',
  first_name: 'E2E',
  last_name: 'User',
  subscription_tier: 'free',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const OLD_TOKEN = 'fake-e2e-token-old';
const NEW_TOKEN = 'fake-e2e-token-new';

// Ficticias: sólo existen en este spec.
const CURRENT = 'e2e-current-pass';
const NEXT = 'e2e-next-pass-1';

type Storage = 'local' | 'session';

interface Api {
  /** Cuerpos JSON enviados a /auth/change-password. */
  bodies: Record<string, unknown>[];
  /** Todas las peticiones al origen de la API, en orden. */
  requests: Request[];
  /** Peticiones a la API que ningún mock atendió (404). */
  unmocked: string[];
}

async function seedAuth(page: Page, where: Storage = 'local'): Promise<void> {
  await page.addInitScript(
    ([user, token, storage]) => {
      // Sólo la primera carga: una recarga debe leer lo que dejó la app.
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      const s = storage === 'local' ? localStorage : sessionStorage;
      s.setItem('access_token', token as string);
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }),
      );
    },
    [USER, OLD_TOKEN, where] as const,
  );
}

interface ChangeReply {
  status: number;
  json: unknown;
}

async function mockApi(
  page: Page,
  reply: ChangeReply = {
    status: 200,
    json: { access_token: NEW_TOKEN, token_type: 'bearer' },
  },
): Promise<Api> {
  const api: Api = { bodies: [], requests: [], unmocked: [] };
  // Catch-all (registrado primero → menor prioridad que los mocks de abajo):
  // los módulos de Vite (documento, scripts, css) siguen al servidor local;
  // cualquier xhr/fetch sin mock recibe un 404 y queda anotado; todo origen
  // externo se aborta.
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname);
    if (!local) return route.abort();
    const isApi = req.resourceType() === 'xhr' || req.resourceType() === 'fetch';
    if (!isApi) return route.fallback();
    api.unmocked.push(`${req.method()} ${url.pathname}`);
    return route.fulfill({ status: 404, json: { detail: 'not mocked' } });
  });

  page.on('request', (req) => {
    if (req.resourceType() === 'xhr' || req.resourceType() === 'fetch') {
      api.requests.push(req);
    }
  });

  // Los globs también casan con módulos de Vite (`/src/features/chat/…`):
  // sólo se atienden xhr/fetch, el resto sigue al catch-all.
  const api_ = (glob: string, handler: (route: Route) => Promise<void>) =>
    page.route(glob, (route) => {
      const t = route.request().resourceType();
      return t === 'xhr' || t === 'fetch' ? handler(route) : route.fallback();
    });

  await api_('**/auth/me', (route) => route.fulfill({ json: USER }));
  await api_('**/chat/sessions**', (route) => route.fulfill({ json: { items: [], total: 0 } }));
  await api_('**/portfolios/**', (route) =>
    route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } }),
  );
  await api_('**/alerts/events/unread-count', (route) =>
    route.fulfill({ json: { count: 0 } }),
  );
  await api_('**/auth/login', (route) =>
    route.fulfill({ json: { access_token: NEW_TOKEN, token_type: 'bearer' } }),
  );
  await api_('**/auth/change-password', (route) => {
    api.bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: reply.status, json: reply.json });
  });
  return api;
}

async function openChangePassword(page: Page) {
  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('menuitem', { name: 'Change password' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change password' });
  await expect(dialog).toBeVisible();
  // El menú se cierra al abrir el modal.
  await expect(page.getByRole('menu')).toHaveCount(0);
  return dialog;
}

async function fill(
  dialog: ReturnType<Page['getByRole']>,
  current: string,
  next: string,
  confirm = next,
) {
  await dialog.getByLabel('Current password', { exact: true }).fill(current);
  await dialog.getByLabel('New password', { exact: true }).fill(next);
  await dialog.getByLabel('Confirm new password', { exact: true }).fill(confirm);
}

function tokens(page: Page) {
  return page.evaluate(() => ({
    local: localStorage.getItem('access_token'),
    session: sessionStorage.getItem('access_token'),
  }));
}

test.describe('#334 change password', () => {
  test('el menú ofrece «Change password» encima de «Sign out» y el modal tiene campos accesibles', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await page.goto('/dashboard/assistant');

    await page.getByRole('button', { name: 'User menu' }).click();
    const items = page.getByRole('menu').getByRole('menuitem');
    await expect(items).toHaveText(['Change password', 'Sign out']);
    await items.first().click();

    const dialog = page.getByRole('dialog', { name: 'Change password' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('You will be signed out on other devices');

    const current = dialog.getByLabel('Current password', { exact: true });
    const next = dialog.getByLabel('New password', { exact: true });
    const confirm = dialog.getByLabel('Confirm new password', { exact: true });
    await expect(current).toHaveAttribute('type', 'password');
    await expect(current).toHaveAttribute('autocomplete', 'current-password');
    await expect(next).toHaveAttribute('type', 'password');
    await expect(next).toHaveAttribute('autocomplete', 'new-password');
    await expect(confirm).toHaveAttribute('type', 'password');
    await expect(confirm).toHaveAttribute('autocomplete', 'new-password');
  });

  test('camino feliz: envía {current_password, new_password}, guarda el token nuevo y sigue en el dashboard', async ({ page }) => {
    await seedAuth(page, 'local');
    const api = await mockApi(page);
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByText('Password updated')).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(api.bodies).toEqual([{ current_password: CURRENT, new_password: NEXT }]);
    expect(await tokens(page)).toEqual({ local: NEW_TOKEN, session: null });
    await expect(page).toHaveURL(/\/dashboard\/assistant$/);
    // Se envió con el token viejo.
    const changeReq = api.requests.find((r) => r.url().endsWith('/auth/change-password'));
    expect(changeReq?.headers()['authorization']).toBe(`Bearer ${OLD_TOKEN}`);
  });

  test('sin «Remember me»: el token nuevo queda en sessionStorage y no en localStorage', async ({ page }) => {
    await seedAuth(page, 'session');
    const api = await mockApi(page);
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByText('Password updated')).toBeVisible();
    expect(api.bodies).toHaveLength(1);
    expect(await tokens(page)).toEqual({ local: null, session: NEW_TOKEN });
  });

  test('la petición siguiente a un cambio correcto lleva Authorization: Bearer <token nuevo>', async ({ page }) => {
    await seedAuth(page, 'local');
    const api = await mockApi(page);
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText('Password updated')).toBeVisible();

    const idx = api.requests.findIndex((r) => r.url().endsWith('/auth/change-password'));
    const before = api.requests.length;
    // Al recargar, la app restaura la sesión desde el almacenamiento.
    await page.reload();
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible();
    await expect.poll(() => api.requests.length).toBeGreaterThan(before);

    const next = api.requests[idx + 1];
    expect(next, 'hubo una petición después del cambio').toBeTruthy();
    expect(next.headers()['authorization']).toBe(`Bearer ${NEW_TOKEN}`);
    for (const r of api.requests.slice(idx + 1)) {
      expect(r.headers()['authorization']).toBe(`Bearer ${NEW_TOKEN}`);
    }
  });

  test('400 «Current password is incorrect»: el motivo sale en el modal, sin redirección y sin cambiar el token', async ({ page }) => {
    await seedAuth(page, 'local');
    const api = await mockApi(page, {
      status: 400,
      json: { detail: 'Current password is incorrect' },
    });
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, 'e2e-wrong-pass', NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();

    await expect(dialog.getByRole('alert')).toHaveText('Current password is incorrect');
    await expect(dialog).toBeVisible();
    expect(api.bodies).toHaveLength(1);
    await expect(page).toHaveURL(/\/dashboard\/assistant$/);
    expect(await tokens(page)).toEqual({ local: OLD_TOKEN, session: null });
    await expect(page.getByRole('button', { name: 'Update password' })).toBeEnabled();
  });

  test('422 con detail en lista: mensaje genérico legible en el modal', async ({ page }) => {
    await seedAuth(page, 'local');
    await mockApi(page, {
      status: 422,
      json: { detail: [{ loc: ['body', 'new_password'], msg: 'too long', type: 'value_error' }] },
    });
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();

    await expect(dialog.getByRole('alert')).toHaveText(
      "Couldn't update the password. Please try again.",
    );
    expect(await tokens(page)).toEqual({ local: OLD_TOKEN, session: null });
  });

  for (const [name, next, confirm, message] of [
    ['confirmación distinta', NEXT, 'e2e-next-pass-2', 'Passwords do not match'],
    ['nueva de 7 caracteres', 'short-7', 'short-7', 'New password must be at least 8 characters'],
    // 40 caracteres, 80 bytes UTF-8: cabe por caracteres, no por bytes.
    ['nueva de más de 72 bytes', 'ñ'.repeat(40), 'ñ'.repeat(40), 'New password cannot exceed 72 bytes'],
    ['nueva igual a la actual', CURRENT, CURRENT, 'New password must be different from the current one'],
  ] as const) {
    test(`validación en cliente (${name}): no se llama a la API`, async ({ page }) => {
      await seedAuth(page);
      const api = await mockApi(page);
      await page.goto('/dashboard/assistant');

      const dialog = await openChangePassword(page);
      await fill(dialog, CURRENT, next, confirm);
      await dialog.getByRole('button', { name: 'Update password' }).click();

      await expect(dialog.getByText(message)).toBeVisible();
      await page.waitForTimeout(300);
      expect(api.bodies).toHaveLength(0);
      expect(api.requests.filter((r) => r.url().includes('/auth/change-password'))).toHaveLength(0);
    });
  }

  test('cerrar el modal limpia los campos', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    await page.goto('/dashboard/assistant');

    let dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    dialog = await openChangePassword(page);
    await expect(dialog.getByLabel('Current password', { exact: true })).toHaveValue('');
    await expect(dialog.getByLabel('New password', { exact: true })).toHaveValue('');
    await expect(dialog.getByLabel('Confirm new password', { exact: true })).toHaveValue('');
  });

  test('si la sesión se cierra con el modal abierto, no vuelve a aparecer al entrar de nuevo', async ({ page }) => {
    await seedAuth(page);
    // 401 en el cambio → el interceptor cierra la sesión.
    await mockApi(page, { status: 401, json: { detail: 'Could not validate credentials' } });
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.locator('#login-email').fill(USER.email);
    await page.locator('#login-password').fill('e2e-login-pass');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('si el usuario sale con el cambio en vuelo, la respuesta tardía no restaura la sesión', async ({ page }) => {
    await seedAuth(page);
    await mockApi(page);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/auth/change-password', async (route) => {
      await gate;
      await route.fulfill({ json: { access_token: NEW_TOKEN, token_type: 'bearer' } });
    });
    await page.goto('/dashboard/assistant');

    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    const replied = page.waitForResponse('**/auth/change-password');
    await dialog.getByRole('button', { name: 'Update password' }).click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'User menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);

    release();
    await replied;
    await page.waitForTimeout(300);
    expect(await tokens(page)).toEqual({ local: null, session: null });
  });

  test('ninguna petición escapa del mock', async ({ page }) => {
    await seedAuth(page);
    const api = await mockApi(page);
    await page.goto('/dashboard/assistant');
    const dialog = await openChangePassword(page);
    await fill(dialog, CURRENT, NEXT);
    await dialog.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText('Password updated')).toBeVisible();

    for (const r of api.requests) {
      expect(new URL(r.url()).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    }
  });
});
