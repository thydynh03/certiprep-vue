import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { skipStudyNotice } from './browser-fixtures';

const edge = process.env.CERTIPREP_BROWSER_RUNTIME === 'edge';

test.beforeEach(async ({ context }) => { await skipStudyNotice(context); });

test('admin dashboard manages accounts and shows trace-linked audit history', async ({ page, request, baseURL }) => {
  const email = `admin-target-${crypto.randomUUID()}@example.test`;
  const registration = await request.post('/api/auth/register', {
    headers: { Origin: baseURL! },
    data: { email, displayName: 'Managed Candidate', password: 'candidate-browser-admin-test' },
  });
  expect(registration.status()).toBe(201);
  const { user: candidate } = await registration.json() as { user: { id: string } };
  expect((await request.get('/api/admin/overview')).status()).toBe(403);

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin-browser@example.test');
  await page.getByLabel('Password').fill('certiprep-browser-admin-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert$/);
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await page.getByRole('banner', { name: 'Account actions' }).getByRole('link', { name: 'CertiPrep' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await page.getByRole('button', { name: 'Admin dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert$/);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await page.goBack();

  await expect(page.getByRole('heading', { name: 'API and runtime' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'API and runtime' })).toBeVisible();
  await expect(page.getByText('Waiting to sign in', { exact: true }).locator('..').locator('dd')).toHaveText('0');
  await page.setViewportSize({ width: 320, height: 768 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: edge ? test.info().outputPath('admin-overview-mobile.png') : 'test-results/admin-overview-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.screenshot({ path: edge ? test.info().outputPath('admin-overview.png') : 'test-results/admin-overview.png', fullPage: true });
  await page.getByRole('button', { name: 'Users', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert\/users$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'API and runtime' })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/\/admin-cert\/users$/);
  await page.getByRole('searchbox', { name: 'Search users' }).fill(email);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.setViewportSize({ width: 360, height: 800 });

  const target = page.getByRole('row').filter({ hasText: email });
  await target.getByRole('button', { name: 'Edit account' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit account' });
  await edit.getByLabel('Status').selectOption('disabled');
  await edit.getByRole('button', { name: 'Review changes' }).click();
  const auditResponse = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith(`/api/admin/users/${candidate.id}`));
  await page.getByRole('dialog', { name: 'Confirm account changes' }).getByRole('button', { name: 'Confirm changes' }).click();
  const result = await auditResponse;
  expect(result.status()).toBe(200);
  const trace = await result.headerValue('x-certiprep-trace-id');
  expect(trace).toMatch(/^[a-f0-9]{32}$/);
  const traceparent = await result.request().headerValue('traceparent');
  expect(traceparent?.split('-')[1]).toBe(trace);
  await expect(target).toContainText(/disabled/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(await (await request.get('/api/auth/session')).json()).toEqual({ user: null });

  await page.getByRole('button', { name: 'Audit log' }).click();
  await expect(page.getByText(trace!, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
});

test('Edge administrator downloads an R2 report and candidates cannot access the same file', async ({ page, request, baseURL }) => {
  test.skip(!edge, 'Report export is backed by the Edge R2 binding.');
  const registration = await request.post('/api/auth/register', {
    headers: { Origin: baseURL! },
    data: { email: `report-candidate-${crypto.randomUUID()}@example.test`, displayName: 'Report Candidate', password: 'candidate-browser-admin-test' },
  });
  expect(registration.status()).toBe(201);
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin-browser@example.test');
  await page.getByLabel('Password').fill('certiprep-browser-admin-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert$/);

  const exported = page.waitForResponse(response => response.url().endsWith('/api/admin/reports') && response.request().method() === 'POST');
  const received = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export report', exact: true }).click();
  const response = await exported;
  expect(response.status()).toBe(201);
  const { download: path } = await response.json() as { download: string };
  expect(path).toMatch(/^\/api\/admin\/reports\/[a-f0-9-]{36}$/);
  const download = await received;
  expect(download.suggestedFilename()).toBe('certiprep-operations.json');
  expect(download.url()).toBe(new URL(path, baseURL!).href);
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({
    reportExport: true, authentication: { concurrency: 4 },
  });
  expect((await request.get(path)).status()).toBe(403);
});

test('Edge console filters users, examines an attempt and investigates a trace', async ({ page, request, baseURL }) => {
  test.skip(!edge, 'The operations catalog requires the Edge administration API.');
  const email = `ops-${crypto.randomUUID()}@example.test`;
  const headers = { Origin: baseURL! };
  const created = await request.post('/api/auth/register', { headers, data: { email, displayName: 'Operations Candidate', password: 'candidate-browser-admin-test' } });
  expect(created.status()).toBe(201);
  const started = await request.post('/api/attempts', { headers, data: { examId: 'demo', delivery: 'center', agreement: true } });
  expect(started.status()).toBe(201);
  const { id } = await started.json() as { id: string };
  const trace = started.headers()['x-certiprep-trace-id'];
  expect(trace).toMatch(/^[a-f0-9]{32}$/);
  expect((await request.get(`/api/admin/attempts/${id}`)).status()).toBe(403);

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin-browser@example.test');
  await page.getByLabel('Password').fill('certiprep-browser-admin-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert$/);
  await expect(page.getByRole('heading', { name: 'API and runtime' })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).include('.admin-dashboard').analyze();
  expect(accessibility.violations.filter(item => ['critical', 'serious'].includes(item.impact ?? ''))).toEqual([]);

  await page.getByRole('button', { name: 'Exams', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search exams' });
  await search.fill(id);
  await page.getByLabel('Status', { exact: true }).selectOption('active');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const attempt = page.getByRole('button', { name: `View attempt ${id}` });
  await expect(attempt).toBeVisible();
  await attempt.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Exam attempt' })).toContainText(email);
  await page.keyboard.press('Escape');
  await expect(attempt).toBeFocused();
  await expect(search).toHaveValue(id);

  await page.getByRole('button', { name: 'Users', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search users' }).fill(email);
  await page.getByLabel('Role', { exact: true }).selectOption('admin');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No results match these filters.')).toBeVisible();
  await page.getByLabel('Role', { exact: true }).selectOption('candidate');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole('button', { name: 'Audit log', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Trace ID' }).fill(trace!);
  await page.getByRole('button', { name: 'Apply filters' }).click();
  const row = page.getByRole('row').filter({ hasText: trace! });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'attempt.started', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Event details' })).toContainText(trace!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('admin sidebar remains visible and presence table paginates in dark mode', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('color-scheme', 'dark'));
  await page.route('**/api/admin/metrics', async route => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const users = Array.from({ length: 10 }, (_, i) => ({
      userId: String(i), displayName: `Presence Candidate ${i + 1}`, email: `p${i}@example.test`,
      role: 'candidate', online: i === 0, lastSeen: Date.now(),
    }));
    await route.fulfill({ response, json: { ...await response.json(), presence: { users, onlineCount: 1, offlineCount: 9, regions: [] } } });
  });
  await page.goto('/admin-cert');
  await page.getByLabel('Email').fill('admin-browser@example.test');
  await page.getByLabel('Password').fill('certiprep-browser-admin-fixture');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Admin dashboard' });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS('outline-style', 'none');
  const panel = page.locator('.ops-presence');
  const rows = panel.locator('tbody tr');
  await expect(rows).toHaveCount(8);
  await expect(panel.locator('.ops-presence-bar-wrap')).toHaveCSS('background-color', 'rgb(38, 54, 75)');
  await panel.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await panel.getByRole('button', { name: 'Online (1)', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(async () => Math.abs(Math.round((await page.locator('.admin-sidebar').boundingBox())!.y))).toBe(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(rows.first()).toHaveCSS('display', 'grid');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const kpis = page.locator('.ops-kpis > div');
  await expect(kpis).toHaveCount(5);
  expect((await kpis.last().boundingBox())!.width).toBeGreaterThan((await kpis.first().boundingBox())!.width);

});
