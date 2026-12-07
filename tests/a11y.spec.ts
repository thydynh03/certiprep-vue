import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { Question } from '../src/exam';
import { createAttempt, STORAGE_KEY } from '../src/exam';

const bank: Question[] = JSON.parse(readFileSync(new URL('../src/data/exams/saa-c03.json', import.meta.url), 'utf8'));

async function expectNoSeriousViolations(page: Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  const summary = serious.map(v => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`);
  expect(summary, `${name} has serious/critical axe violations`).toEqual([]);
}

test('dashboard has no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  await expectNoSeriousViolations(page, 'dashboard');
});

test('system test has no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await expectNoSeriousViolations(page, 'system test');
});

test('check-in step 1 has no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admission and privacy policies' })).toBeVisible();
  await expectNoSeriousViolations(page, 'check-in step 1');
});

test('exam question, review and report have no serious accessibility violations', async ({ page }) => {
  const attempt = createAttempt(bank, 'Axe Candidate');
  await page.addInitScript(({ key, state }) => { if (!sessionStorage.getItem('axe-seeded')) { localStorage.setItem(key, JSON.stringify(state)); sessionStorage.setItem('axe-seeded', '1'); } }, { key: STORAGE_KEY, state: { version: 1, screen: 'exam', attempt } });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeFocused();
  await expectNoSeriousViolations(page, 'exam question');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exam Review' })).toBeVisible();
  await expectNoSeriousViolations(page, 'review');
  await page.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key: STORAGE_KEY, state: { version: 1, screen: 'report', attempt: { ...attempt, completedAt: Date.now() } } });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expectNoSeriousViolations(page, 'report');
});

test('settings reset asks for confirmation and clears saved data', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('certiprep.delivery', 'center'));
  await page.getByRole('button', { name: 'Reset all practice data' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Reset all practice data?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Reset all practice data' }).click();
  await dialog.getByRole('button', { name: 'Yes, reset everything' }).click();
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('certiprep.delivery'))).toBeNull();
});

test('PWA manifest and service worker are served', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.short_name).toBe('P | Sim');
  expect((await request.get('/sw.js')).ok()).toBe(true);
});
