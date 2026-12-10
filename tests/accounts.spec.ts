import { expect, test } from '@playwright/test';
import { skipStudyNotice } from './browser-fixtures';

test('account portal registers, signs out, and signs in again', async ({ page, context }) => {
  await skipStudyNotice(context);
  const email = `browser-${crypto.randomUUID()}@example.test`;
  const password = 'browser-fixture-passphrase';

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to CertiPrep' })).toBeVisible();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Sign in to CertiPrep' })).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel('Display name')).toBeVisible();
  await page.getByLabel('Display name').fill('Browser Candidate');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect((await context.cookies()).find(cookie => cookie.name.endsWith('certiprep-session'))?.httpOnly).toBe(true);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to CertiPrep' })).toBeVisible();
  expect((await context.cookies()).some(cookie => cookie.name.endsWith('certiprep-session'))).toBe(false);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  const catalog = page.getByRole('region', { name: 'Practice courses' });
  for (const code of ['SAA-C03', 'AIF-C01', 'CLF-C02', 'AZ-900', 'AI-900', 'AI-102', 'GCP-CDL', 'DEMO']) {
    await expect(catalog.getByRole('button', { name: new RegExp(code) })).toBeVisible();
  }
  await page.screenshot({ path: 'test-results/course-catalog.png', fullPage: false });
  await catalog.getByRole('button', { name: /AI-102/ }).click();
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeFocused();
  await expect(page.getByLabel('Exam', { exact: true })).toHaveValue('ai-102');
});
