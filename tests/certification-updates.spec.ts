import { expect, test } from './browser-fixtures';

test('catalog updates show the roadmap and send a request to the admin audit', async ({ page, request, baseURL, candidate }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const path = '/api/certification-requests';
  expect((await request.post(path, { headers, data: { certification: 'SOA-C03' } })).status()).toBe(401);
  expect((await page.request.post(path, { headers, data: { certification: ' ' } })).status()).toBe(400);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'View updates' }).click();
  const dialog = page.getByRole('dialog', { name: 'Certification updates' });
  await expect(dialog.locator('details').first().getByRole('link', { name: 'SAA-C03', exact: true }).first()).toBeVisible();
  await dialog.getByText('In progress and planned', { exact: true }).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Claude Certified Architect: Foundations' })).toBeVisible();
  await dialog.getByLabel('Certification name or code').fill('SOA-C03');
  await dialog.getByLabel('What should we add or update?').fill('Please include CloudWatch troubleshooting scenarios.');
  const sent = page.waitForResponse(response => response.url().endsWith(path));
  await dialog.getByRole('button', { name: 'Send request' }).click();
  expect((await sent).status()).toBe(204);
  await expect(dialog.getByRole('status')).toHaveText(/Request sent/);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Certification updates' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View updates' })).toHaveCount(0);
  expect((await page.request.get('/api/admin/overview?action=certification.update_requested')).status()).toBe(403);

  const login = await page.request.post('/api/auth/login', {
    headers, data: { email: 'admin-browser@example.test', password: 'certiprep-browser-admin-fixture' },
  });
  expect(login.status()).toBe(200);
  const audit = await page.request.get('/api/admin/overview?action=certification.update_requested');
  expect(audit.status()).toBe(200);
  expect((await audit.json()).events).toEqual([
    expect.objectContaining({ actorId: candidate.id, action: 'certification.update_requested',
      detail: { certification: 'SOA-C03', note: 'Please include CloudWatch troubleshooting scenarios.' } }),
  ]);
  await page.reload();
  await page.getByRole('button', { name: 'Admin dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-cert$/);
  await page.getByRole('button', { name: 'Audit log', exact: true }).click();
  await page.getByRole('combobox', { name: 'Event', exact: true }).selectOption('certification.update_requested');
  const filtered = page.waitForResponse(response => new URL(response.url()).searchParams.get('action') === 'certification.update_requested');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  expect((await filtered).status()).toBe(200);
  await page.getByRole('button', { name: 'certification.update_requested', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Event details' });
  await expect(detail.getByText('SOA-C03')).toBeVisible();
  await expect(detail.getByText('Please include CloudWatch troubleshooting scenarios.')).toBeVisible();
});
