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
