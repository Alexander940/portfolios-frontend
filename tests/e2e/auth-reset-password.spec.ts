import { test, expect, type Page, type Request, type Route } from '@playwright/test';

/**
 * E2E issue #399 — «Forgot password?» en el login y página /reset-password.
 *
 * Contrato (portfolios-backend `feat/password-reset`, plan de la épica #400):
 *   POST /auth/forgot-password {email}
 *     200 {"message": "If an account exists for that email, a reset link has been sent."}
 *   POST /auth/reset-password {token, new_password}
 *     200 {"message": "Password updated"}
 *     400 {"detail": "Reset link is invalid or has expired"}
 *     422 con `detail` en lista (sin `input`)
 *
 * Toda la API está mockeada con `page.route`: las peticiones al origen de la
 * API que ningún mock atiende reciben un 404 y quedan anotadas en `unmocked`;
 * cualquier otro origen externo se aborta. Ninguna petición sale de la
 * máquina. Correos, contraseñas y tokens son ficticios.
 */

const USER = {
  user_id: '39939939-3993-3993-3993-399339933993',
  email: 'e2e-399@test.local',
  username: 'e2euser',
  first_name: 'E2E',
  last_name: 'User',
  subscription_tier: 'free',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const OLD_TOKEN = 'fake-e2e-session-token';
const RESET_TOKEN = 'abc';
// Ficticia: sólo existe en este spec.
const NEXT = 'e2e-next-pass-1';

const NEUTRAL =
  "If an account exists for that email, we've sent a link to reset your password. It expires in 30 minutes.";
const UPDATED = 'Password updated. Sign in with your new password.';
const INVALID = 'Reset link is invalid or has expired';
const NO_TOKEN = 'This reset link is invalid or has expired';
const GENERIC_RESET = "Couldn't reset the password. Please try again.";
const GENERIC_FORGOT = "Couldn't send the reset link. Please try again.";

interface Reply {
  status: number;
  json: unknown;
}

interface Api {
  forgotBodies: Record<string, unknown>[];
  resetBodies: Record<string, unknown>[];
  /** Todas las xhr/fetch, en orden. */
  requests: Request[];
  /** Peticiones a la API que ningún mock atendió (404). */
  unmocked: string[];
}

async function seedAuth(page: Page): Promise<void> {
  await page.addInitScript(
    ([user, token]) => {
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.setItem('access_token', token as string);
      localStorage.setItem(
        'auth-storage',
        JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }),
      );
    },
    [USER, OLD_TOKEN] as const,
  );
}

async function mockApi(
  page: Page,
  opts: { forgot?: Reply; reset?: Reply } = {},
): Promise<Api> {
  const forgot = opts.forgot ?? {
    status: 200,
    json: { message: 'If an account exists for that email, a reset link has been sent.' },
  };
  const reset = opts.reset ?? { status: 200, json: { message: 'Password updated' } };
  const api: Api = { forgotBodies: [], resetBodies: [], requests: [], unmocked: [] };

  // Catch-all (registrado primero → menor prioridad): módulos de Vite siguen
  // al servidor local; xhr/fetch sin mock → 404 anotado; origen externo → abort.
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

  // Los globs también casan con módulos de Vite: sólo se atienden xhr/fetch.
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
  await api_('**/alerts/events/unread-count', (route) => route.fulfill({ json: { count: 0 } }));
  await api_('**/auth/forgot-password', (route) => {
    api.forgotBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: forgot.status, json: forgot.json });
  });
  await api_('**/auth/reset-password', (route) => {
    api.resetBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: reset.status, json: reset.json });
  });
  return api;
}

/** Errores de JavaScript: excepciones no capturadas y console.error ajenos al log de axios. */
function collectJsErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // El interceptor registra cada respuesta de error en desarrollo y el
    // navegador anota el 4xx: no son errores de la app.
    if (/^\[API Error\]|Failed to load resource/.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

async function openForgot(page: Page) {
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset your password' });
  await expect(dialog).toBeVisible();
  return dialog;
}

function tokens(page: Page) {
  return page.evaluate(() => ({
    local: localStorage.getItem('access_token'),
    session: sessionStorage.getItem('access_token'),
  }));
}

async function fillReset(page: Page, next: string, confirm = next) {
  await page.getByLabel('New password', { exact: true }).fill(next);
  await page.getByLabel('Confirm new password', { exact: true }).fill(confirm);
}

test.describe('#399 forgot password (modal en el login)', () => {
  test('«Forgot password?» abre el modal; envía {email} y muestra el texto neutro', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/login');

    const dialog = await openForgot(page);
    const email = dialog.getByLabel('Email', { exact: true });
    await expect(email).toHaveAttribute('type', 'email');
    await expect(email).toHaveAttribute('autocomplete', 'email');
    await email.fill('someone@test.local');
    await dialog.getByRole('button', { name: 'Send reset link' }).click();

    await expect(dialog.getByRole('status')).toHaveText(NEUTRAL);
    expect(api.forgotBodies).toEqual([{ email: 'someone@test.local' }]);
    expect(api.unmocked).toEqual([]);
  });

  test('el texto mostrado es idéntico para dos correos distintos y el campo se limpia al cerrar', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/login');

    const texts: string[] = [];
    for (const address of ['registered@test.local', 'nobody@test.local']) {
      const dialog = await openForgot(page);
      await expect(dialog.getByLabel('Email', { exact: true })).toHaveValue('');
      await dialog.getByLabel('Email', { exact: true }).fill(address);
      await dialog.getByRole('button', { name: 'Send reset link' }).click();
      const status = dialog.getByRole('status');
      await expect(status).toBeVisible();
      texts.push((await status.textContent()) ?? '');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
    expect(texts[0]).toBe(NEUTRAL);
    expect(texts[1]).toBe(texts[0]);
    expect(api.forgotBodies).toEqual([
      { email: 'registered@test.local' },
      { email: 'nobody@test.local' },
    ]);
  });

  test('correo mal formado: error accesible y ninguna petición', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/login');

    const dialog = await openForgot(page);
    const email = dialog.getByLabel('Email', { exact: true });
    await email.fill('not-an-email');
    await dialog.getByRole('button', { name: 'Send reset link' }).click();

    await expect(dialog.getByText('Enter a valid email')).toBeVisible();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await page.waitForTimeout(300);
    expect(api.forgotBodies).toHaveLength(0);
    expect(api.requests.filter((r) => r.url().includes('/auth/forgot-password'))).toHaveLength(0);
  });

  test('un 5xx muestra un mensaje genérico y deja reintentar', async ({ page }) => {
    const api = await mockApi(page, { forgot: { status: 503, json: { detail: 'down' } } });
    await page.goto('/login');

    const dialog = await openForgot(page);
    await dialog.getByLabel('Email', { exact: true }).fill('someone@test.local');
    await dialog.getByRole('button', { name: 'Send reset link' }).click();

    await expect(dialog.getByRole('alert')).toHaveText(GENERIC_FORGOT);
    await expect(dialog.getByRole('status')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Send reset link' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Send reset link' }).click();
    await expect.poll(() => api.forgotBodies.length).toBe(2);
  });
});

test.describe('#399 página /reset-password', () => {
  test('camino feliz con sesión guardada: envía {token, new_password}, cierra la sesión y avisa en el login', async ({ page }) => {
    await seedAuth(page);
    const api = await mockApi(page);
    const jsErrors = collectJsErrors(page);
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);

    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    const next = page.getByLabel('New password', { exact: true });
    const confirm = page.getByLabel('Confirm new password', { exact: true });
    await expect(next).toHaveAttribute('type', 'password');
    await expect(next).toHaveAttribute('autocomplete', 'new-password');
    await expect(confirm).toHaveAttribute('type', 'password');
    await expect(confirm).toHaveAttribute('autocomplete', 'new-password');

    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('status')).toHaveText(UPDATED);
    expect(api.resetBodies).toEqual([{ token: RESET_TOKEN, new_password: NEXT }]);
    expect(await tokens(page)).toEqual({ local: null, session: null });
    // Sigue en el login (no lo manda al dashboard un estado de sesión rancio).
    await page.waitForTimeout(400);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('status')).toHaveText(UPDATED);
    expect(jsErrors).toEqual([]);
  });

  test('camino feliz sin sesión: termina en el login con el aviso de éxito', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);

    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('status')).toHaveText(UPDATED);
    expect(api.resetBodies).toEqual([{ token: RESET_TOKEN, new_password: NEXT }]);
    expect(await tokens(page)).toEqual({ local: null, session: null });
  });

  test('tras cargar la página la barra de direcciones ya no contiene el token', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();

    await expect.poll(() => page.url()).not.toContain('token');
    expect(page.url()).not.toContain(RESET_TOKEN);
    expect(new URL(page.url()).pathname).toBe('/reset-password');
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    // El token sigue en memoria: el envío lo lleva.
    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(api.resetBodies).toEqual([{ token: RESET_TOKEN, new_password: NEXT }]);
    // Nunca se guardó en el almacenamiento del navegador.
    const stored = await page.evaluate(() =>
      JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
    );
    expect(stored).not.toContain(RESET_TOKEN);
  });

  test('400: muestra el motivo y el botón para pedir otro enlace, que abre el modal en el login', async ({ page }) => {
    const api = await mockApi(page, { reset: { status: 400, json: { detail: INVALID } } });
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);

    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByRole('alert')).toHaveText(INVALID);
    expect(api.resetBodies).toHaveLength(1);
    await expect(page).toHaveURL(/\/reset-password$/);

    await page.getByRole('button', { name: 'Request a new link' }).click();
    await expect(page).toHaveURL(/\/login$/);
    const dialog = page.getByRole('dialog', { name: 'Reset your password' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Email', { exact: true })).toHaveValue('');
  });

  test('sin fragmento: no hay formulario, se explica y no sale ninguna petición', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/reset-password');

    await expect(page.getByText(NO_TOKEN)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Request a new link' })).toBeVisible();
    await expect(page.getByLabel('New password', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Update password' })).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(api.requests).toHaveLength(0);
  });

  for (const [name, next, confirm, message] of [
    ['confirmación distinta', NEXT, 'e2e-next-pass-2', 'Passwords do not match'],
    ['7 caracteres', 'short-7', 'short-7', 'New password must be at least 8 characters'],
    // 40 caracteres, 80 bytes UTF-8: cabe por caracteres, no por bytes.
    ['más de 72 bytes', 'ñ'.repeat(40), 'ñ'.repeat(40), 'New password cannot exceed 72 bytes'],
  ] as const) {
    test(`validación en cliente (${name}): ninguna petición`, async ({ page }) => {
      const api = await mockApi(page);
      await page.goto(`/reset-password#token=${RESET_TOKEN}`);

      await fillReset(page, next, confirm);
      await page.getByRole('button', { name: 'Update password' }).click();

      await expect(page.getByText(message)).toBeVisible();
      await page.waitForTimeout(300);
      expect(api.resetBodies).toHaveLength(0);
      expect(api.requests).toHaveLength(0);
    });
  }

  test('422 con detail en lista: mensaje genérico, sin errores de JavaScript', async ({ page }) => {
    await mockApi(page, {
      reset: {
        status: 422,
        json: { detail: [{ loc: ['body', 'new_password'], msg: 'too long', type: 'value_error' }] },
      },
    });
    const jsErrors = collectJsErrors(page);
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);

    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByRole('alert')).toHaveText(GENERIC_RESET);
    // El formulario sigue disponible para corregir y reintentar.
    await expect(page.getByRole('button', { name: 'Update password' })).toBeEnabled();
    await page.waitForTimeout(300);
    expect(jsErrors).toEqual([]);
  });

  test('ninguna petición sale de localhost', async ({ page }) => {
    await seedAuth(page);
    const api = await mockApi(page);
    await page.goto(`/reset-password#token=${RESET_TOKEN}`);
    await fillReset(page, NEXT);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page).toHaveURL(/\/login$/);
    const dialog = await openForgot(page);
    await dialog.getByLabel('Email', { exact: true }).fill('someone@test.local');
    await dialog.getByRole('button', { name: 'Send reset link' }).click();
    await expect(dialog.getByRole('status')).toHaveText(NEUTRAL);

    expect(api.requests.length).toBeGreaterThan(0);
    for (const r of api.requests) {
      expect(new URL(r.url()).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    }
  });
});
