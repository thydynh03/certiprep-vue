import { expect, test } from './browser-fixtures';

test('candidate F12 locks practice on the server even when the dialog is removed', async ({ page, request, baseURL, candidate }) => {
  test.setTimeout(55_000);
  const origin = new URL(baseURL!).origin;
  const path = '/api/auth/devtools-shortcut';
  const headers = { Origin: origin };
  expect((await request.post(path, { headers, data: {} })).status()).toBe(401);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  const reported = page.waitForResponse(response => response.url() === origin + path);
  await page.keyboard.press('F12');
  const response = await reported;
  expect(response.status()).toBe(200);
  expect((await response.json()).examLockMs).toBe(30_000);
  const dialog = page.getByRole('dialog', { name: 'Practice temporarily locked' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await dialog.evaluate(element => element.remove());
  const active = await page.request.get('/api/attempts/active');
  expect(active.status()).toBe(423);
  expect((await active.json()).code).toBe('exam_locked');
  expect((await page.request.post('/api/attempts', { headers, data: {} })).status()).toBe(423);
  expect((await page.request.post(path, { headers, data: {} })).status()).toBe(429);
  await page.reload();
  await expect(dialog).toBeVisible();

  const login = await request.post('/api/auth/login', {
    headers, data: { email: 'admin-browser@example.test', password: 'certiprep-browser-admin-fixture' },
  });
  expect(login.status()).toBe(200);
  expect(await (await request.post(path, { headers, data: {} })).json()).toEqual({ examLockMs: 0 });
  expect((await request.get('/api/attempts/active')).status()).toBe(200);
  const audit = await request.get('/api/admin/overview');
  expect(audit.status()).toBe(200);
  const { events } = await audit.json();
  expect(events.filter((event: { action: string }) => event.action === 'security.devtools_shortcut')).toEqual([
    expect.objectContaining({ actorId: candidate.id, outcome: 'denied' }),
  ]);
  await expect(dialog).toBeHidden({ timeout: 34_000 });
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  expect((await page.request.get('/api/attempts/active')).status()).toBe(200);
});
