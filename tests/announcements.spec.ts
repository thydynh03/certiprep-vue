import { expect, test } from '@playwright/test';
import { candidatePassword, expectExamQuestion, openPracticeAgreement, registerCandidate } from './browser-fixtures';

test('the bell is signed-in only and read status follows the account', async ({ page, context, browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  const bell = page.getByRole('button', { name: 'Announcements', exact: true });
  await expect(bell).toHaveCount(0);
  await page.goto('/login');
  await expect(bell).toHaveCount(0);
  await expect(page.locator('.credentials-links')).toHaveCSS('column-gap', '20px');

  const candidate = await registerCandidate(context, origin);
  await page.goto('/profile');
  await expect(bell).toHaveAttribute('aria-description', 'Unread announcement');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const dropdown = page.getByRole('region', { name: 'System announcements' });
  await expect(dropdown).toBeHidden();
  await bell.click();
  await expect(dropdown.getByText(/Pinned/)).toBeVisible();
  const box = (await dropdown.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(dropdown).toBeHidden();
  await bell.click();
  await expect(dropdown.getByRole('article').first().getByRole('heading')).toHaveText(/new practice sets: /);
  await dropdown.getByRole('button', { name: 'View added exams' }).click();
  const release = page.getByRole('dialog', { name: /new practice sets: / });
  await expect(release.getByRole('link', { name: 'SAA-C03' }).first()).toHaveAttribute('href', '/courses/SAA-C03');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await release.getByRole('button', { name: 'Close' }).click();
  await expect(bell).toBeFocused();
  await bell.click();
  await dropdown.getByRole('button', { name: 'Read recommendation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Read English practice questions with more confidence' });
  await expect(dialog.getByRole('img', { name: 'Swipelate' })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Explore Swipelate' })).toHaveAttribute('href', 'https://swipelate.com/');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(bell).toBeFocused();
  await expect(bell).not.toHaveAttribute('aria-description', 'Unread announcement');

  const fresh = await browser.newContext();
  try {
    await expect(await fresh.request.post(origin + '/api/auth/login', {
      headers: { Origin: origin }, data: { email: candidate.email, password: candidatePassword },
    })).toBeOK();
    const otherPage = await fresh.newPage();
    const state = otherPage.waitForResponse(response => response.url() === origin + '/api/account-study-state');
    await otherPage.goto(origin + '/saved-exams');
    expect(await (await state).json()).toMatchObject({ noticeRead: true });
    const otherBell = otherPage.getByRole('button', { name: 'Announcements', exact: true });
    await expect(otherBell).toBeVisible();
    await expect(otherBell).not.toHaveAttribute('aria-description');
    await registerCandidate(fresh, origin);
    await otherPage.reload();
    await expect(otherBell).toHaveAttribute('aria-description', 'Unread announcement');
  } finally {
    await fresh.close();
  }
});

test('the bell stays available during setup and hidden during the exam', async ({ page, context, baseURL }) => {
  await registerCandidate(context, new URL(baseURL!).origin);
  await page.goto('/exam-details');
  const bell = page.getByRole('banner', { name: 'Account actions' }).getByRole('button', { name: 'Announcements' });
  await expect(bell).toBeVisible();
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
  await expect(bell).toBeHidden();
});
