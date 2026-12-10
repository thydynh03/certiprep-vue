import { expect, test } from '@playwright/test';
import { expectExamQuestion, openPracticeAgreement, registerCandidate } from './browser-fixtures';

test('a first visit shows the Swipelate recommendation and pins it in system announcements', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Read English practice questions with more confidence' });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 160)).toBeLessThan(1);
  expect(Math.abs(box.y + box.height / 2 - 284)).toBeLessThan(1);
  const link = dialog.getByRole('link', { name: 'Explore Swipelate' });
  await expect(link).toHaveAttribute('href', 'https://swipelate.com/');
  await expect(link).toHaveAttribute('target', '_blank');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const bell = page.getByRole('button', { name: 'Announcements', exact: true });
  await expect(bell).toBeFocused();
  await page.reload();
  await expect(bell).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await bell.click();
  const dropdown = page.getByRole('region', { name: 'System announcements' });
  await expect(dropdown.getByText(/Pinned/)).toBeVisible();
  const dropdownBox = (await dropdown.boundingBox())!;
  expect(dropdownBox.x).toBeGreaterThanOrEqual(0);
  expect(dropdownBox.x + dropdownBox.width).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(dropdown).toBeHidden();
  await bell.click();
  await dropdown.getByRole('button', { name: 'Read recommendation' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Maybe later' }).click();
  await page.getByRole('button', { name: /Switch language to Vietnamese/ }).click();
  await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
  await page.getByRole('region', { name: 'Thông báo hệ thống' }).getByRole('button', { name: 'Xem gợi ý' }).click();
  await expect(page.getByRole('dialog', { name: 'Đọc đề tiếng Anh tự tin hơn' })).toBeVisible();
});

test('the catalog shows the recommendation for signed-in candidates without interrupting the exam', async ({ page, context, baseURL }) => {
  await registerCandidate(context, new URL(baseURL!).origin, { showStudyNotice: true });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Read English practice questions with more confidence' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Maybe later' }).click();
  const bell = page.getByRole('banner', { name: 'Account actions' }).getByRole('button', { name: 'Announcements' });
  await expect(bell).toBeVisible();
  await page.goto('/exam-details');
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
  await expect(bell).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
});
