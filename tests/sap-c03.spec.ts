import { test, expect } from './browser-fixtures';

test('the SAP release is reachable from the bell and the legacy catalog', async ({ page }) => {
  await page.goto('/courses/SAP-C02');
  const compare = page.locator('.sap-compare');
  await expect(compare.getByText('SAP-C03 is available')).toBeVisible();
  await compare.getByRole('button', { name: /View SAP-C03/ }).click();
  await expect(page).toHaveURL(/courses\/SAP-C03$/);
  await expect(compare.getByRole('table')).toBeVisible();
  await expect(page.getByRole('button', { name: /Mock Exam A/ })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Announcements', exact: true }).click();
  await page.getByRole('link', { name: /Explore SAP-C03/ }).click();
  await expect(compare.getByRole('table')).toBeVisible();
  await page.getByRole('button', { name: /Mock Exam A/ }).click();
  await expect(page).toHaveURL(/exam-details$/);
});
