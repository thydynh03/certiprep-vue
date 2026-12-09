import { expect, test } from './browser-fixtures';

test('candidate workspace keeps navigation visible and opens exam setup separately', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('color-scheme', 'dark'));
  await page.goto('/');
  const catalog = page.getByRole('heading', { name: 'Practice courses' });
  const sidebar = page.locator('.sidebar');
  const details = page.getByRole('heading', { name: 'Online Exam Details' });
  await expect(catalog).toBeVisible();
  await expect(details).toHaveCount(0);
  await expect(page.getByRole('banner')).toHaveCount(1);

  const link = page.locator('.course-link').first();
  await expect(link).toHaveCSS('color', 'rgb(126, 231, 213)');
  await page.evaluate(() => window.scrollTo(0, 700));
  await expect.poll(async () => Math.round((await sidebar.boundingBox())!.y)).toBe(0);

  await page.getByRole('button', { name: /AWS Certified Cloud Practitioner/ }).click();
  await expect(page).toHaveURL(/\/exam-details$/);
  await expect(details).toBeVisible();
  await expect(catalog).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Exam', exact: true })).toHaveValue('clf-c02');
  await page.goBack();
  await expect(catalog).toBeVisible();

  await page.setViewportSize({ width: 320, height: 780 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: /AWS Certified Cloud Practitioner/ }).click();
  await expect(details).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('profile exposes progress and preferences in a narrow dark viewport', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('color-scheme', 'dark'));
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Practice progress' })).toBeVisible();
  await expect(page.getByText('Submitted exams')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('candidate edits the account name and changes password from profile', async ({ page }) => {
  await page.goto('/profile');
  await expect(page.getByText('Active sessions', { exact: true }).locator('..').locator('dd')).toHaveText('1');
  await page.getByRole('textbox', { name: 'Display name' }).fill('Updated Practice Candidate');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('link', { name: 'Updated Practice Candidate' })).toBeVisible();
  await page.getByLabel('Current password', { exact: true }).fill('browser-fixture-passphrase');
  await page.getByLabel('New password', { exact: true }).fill('new-browser-fixture-password');
  await page.getByLabel('Confirm new password', { exact: true }).fill('new-browser-fixture-password');
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect(page.getByText('Password changed. Other sessions were signed out.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Updated Practice Candidate' })).toBeVisible();
});

test('workspace routes support Back, Forward and direct entry', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await expect(page).toHaveURL(/\/system-test$/);
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await page.goto('/courses/SAA-C03');
  await expect(page.getByRole('heading', { name: /AWS Certified Solutions Architect/ })).toBeVisible();
  await page.goto('/history');
  await expect(page.getByRole('heading', { level: 1, name: /history/i })).toBeVisible();
});
