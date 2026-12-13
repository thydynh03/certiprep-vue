import { expect, test } from '@playwright/test';

test('guests browse the catalog and return to their chosen exam after signing in', async ({ page, request, baseURL }) => {
  const email = `guest-catalog-${crypto.randomUUID()}@example.test`;
  const password = 'guest-catalog-fixture-password';
  const registration = await request.post('/api/auth/register', {
    headers: { Origin: new URL(baseURL!).origin },
    data: { email, password, displayName: 'Catalog Candidate' },
  });
  expect(registration.status()).toBe(201);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await page.getByRole('link', { name: 'Review mistakes', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Freview-mistakes$/);
  await expect(page.getByRole('heading', { name: 'Sign in to CertiPrep' })).toBeVisible();
  const catalog = await page.request.get('/api/catalog');
  await expect(catalog).toBeOK();
  expect((await catalog.json()).banks[0]).toEqual({ examId: expect.any(String), count: expect.any(Number) });
  expect((await page.request.get('/api/attempts/active')).status()).toBe(401);

  await page.getByRole('link', { name: 'Back to practice courses' }).click();
  await page.getByRole('button', { name: /AIF-C01/ }).click();
  await expect(page).toHaveURL(/\/courses\/AIF-C01$/);
  await expect(page.getByRole('button', { name: /Sign in to practice/ }).first()).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: /DVA-C02/ }).click();
  await expect(page).toHaveURL(/\/courses\/DVA-C02$/);
  await expect(page.getByRole('heading', { name: /DVA-C02/ })).toBeVisible();
  await page.getByRole('button', { name: /Source: SPM/ }).click();
  await expect(page).toHaveURL(/\/courses\/DVA-C02\?source=SPM$/);
  await page.getByRole('button', { name: /SPM.*Practice Set 2/ }).click();
  await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('next') === '/exam-details?exam=dva-c02-2');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/register' && url.searchParams.get('next') === '/exam-details?exam=dva-c02-2');
  await page.locator('button.account-switch').click();
  await expect(page).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('next') === '/exam-details?exam=dva-c02-2');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/exam-details$/);
  await expect(page.getByLabel('Exam', { exact: true })).toHaveValue('dva-c02-2');
});
