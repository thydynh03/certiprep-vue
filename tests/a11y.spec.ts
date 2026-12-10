import { expect, openPracticeAgreement, test } from './browser-fixtures';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function expectNoSeriousViolations(page: Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  const summary = serious.map(v => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`);
  expect(summary, `${name} has serious/critical axe violations`).toEqual([]);
}

test('dashboard has no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  await expectNoSeriousViolations(page, 'dashboard');
});

test('system test has no serious accessibility violations', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await expectNoSeriousViolations(page, 'system test');
});

test('check-in step 1 has no serious accessibility violations', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admission and privacy policies' })).toBeVisible();
  await expectNoSeriousViolations(page, 'check-in step 1');
});

test('exam question, review and report have no serious accessibility violations', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByLabel('Exam', { exact: true }).selectOption('demo');
  await page.getByLabel('Mode', { exact: true }).selectOption('practice');
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('heading', { name: /^Question 1 ·/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Question 1 ·/ })).toBeFocused();
  await expectNoSeriousViolations(page, 'exam question');
  for (let question = 1; question < 10; question++) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    if (question === 9) await page.getByRole('button', { name: 'Leave section', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exam Review' })).toBeVisible();
  await expectNoSeriousViolations(page, 'review');
  await page.getByRole('button', { name: 'End Review', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exam result: FAIL' })).toBeVisible();
  await expectNoSeriousViolations(page, 'report');
});

test('settings reset asks for confirmation and clears saved data', async ({ page, candidate }) => {
  await page.goto('/exam-details');
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  const key = candidate.storageKey('certiprep.delivery');
  await page.evaluate(key => localStorage.setItem(key, 'center'), key);
  await page.getByRole('button', { name: 'Reset all practice data' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Reset all practice data?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Reset all practice data' }).click();
  await dialog.getByRole('button', { name: 'Yes, reset everything' }).click();
  await expect(page.getByRole('heading', { name: 'Practice courses' })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
});

test('PWA manifest and service worker are served', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.short_name).toBe('CertiPrep');
  expect((await request.get('/sw.js')).ok()).toBe(true);
});
