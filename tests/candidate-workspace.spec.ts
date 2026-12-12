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
  await expect(page).toHaveURL(/\/courses\/CLF-C02$/);
  await page.getByRole('button', { name: /Practice Set 1/ }).click();
  await expect(page).toHaveURL(/\/exam-details$/);
  await expect(details).toBeVisible();
  await expect(catalog).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Exam', exact: true })).toHaveValue('clf-c02');
  await page.goBack();
  await expect(page).toHaveURL(/\/courses\/CLF-C02$/);
  await page.goBack();
  await expect(catalog).toBeVisible();

  await page.setViewportSize({ width: 320, height: 780 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: /AWS Certified Cloud Practitioner/ }).click();
  await expect(page).toHaveURL(/\/courses\/CLF-C02$/);
  await page.getByRole('button', { name: /Practice Set 1/ }).click();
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

test('sidebar shortcuts navigate to tools, preferences and the latest result', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/');
  const menu = page.getByRole('navigation', { name: 'Navigation' });
  const toggle = menu.getByRole('button', { name: 'Navigation' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(menu.getByRole('link', { name: 'Latest result' })).toHaveCount(0);

  await menu.getByRole('button', { name: 'Exam details' }).click();
  await expect(page).toHaveURL(/\/exam-details$/);
  await menu.getByRole('button', { name: 'Test your system' }).click();
  await expect(page).toHaveURL(/\/system-test$/);
  await page.goBack();

  await menu.getByRole('link', { name: 'Practice settings' }).click();
  await expect(page).toHaveURL(/\/profile#practice-preferences$/);
  await expect(page.getByRole('heading', { name: 'Preferences', exact: true })).toBeFocused();

  const origin = new URL(baseURL!).origin;
  const start = await context.request.post(origin + '/api/attempts', {
    headers: { Origin: origin },
    data: { examId: 'demo', delivery: 'center', agreement: true },
  });
  expect(start.status()).toBe(201);
  const { id, revision } = await start.json();
  await page.goto('/');
  await expect(menu.getByRole('button', { name: 'Resume Exam', exact: true })).toBeVisible();

  const submitted = await context.request.post(origin + `/api/attempts/${id}/submit`, { headers: { Origin: origin }, data: { revision } });
  await expect(submitted).toBeOK();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await menu.getByRole('link', { name: 'Latest result' }).click();
  await expect(page).toHaveURL(new RegExp(`/report/${id}$`));
  await expect(page.getByRole('heading', { name: /exam result/i })).toBeVisible();
});
