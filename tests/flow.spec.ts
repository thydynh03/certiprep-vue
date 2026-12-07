import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Question } from '../src/exam';
import { createAttempt, STORAGE_KEY } from '../src/exam';

const bank: Question[] = JSON.parse(readFileSync(new URL('../src/data/exams/saa-c03.json', import.meta.url), 'utf8'));

test('dashboard → NDA → all 65 questions → review → double confirmation → report', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard.png', fullPage: true });
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Accept and Begin Exam' })).toBeDisabled();
  await page.getByLabel('Candidate name').fill('Practice Tester');
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('timer')).toHaveText('02:10:00');
  await page.getByRole('button', { name: 'Flag for Review' }).click();
  await page.screenshot({ path: 'test-results/exam.png', fullPage: true });
  const ids = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).attempt.ids as string[], STORAGE_KEY);
  for (let i = 0; i < ids.length; i++) {
    await expect(page.getByRole('heading', { name: `Question ${i + 1}`, exact: true })).toBeVisible();
    const question = bank.find(q => q.id === ids[i])!;
    for (const key of question.answer) await page.locator(`input[value="${key}"]`).check();
    if (i === 0) {
      await page.reload();
      await expect(page.getByRole('button', { name: 'Flag for Review' })).toHaveAttribute('aria-pressed', 'true');
      for (const key of question.answer) await expect(page.locator(`input[value="${key}"]`)).toBeChecked();
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: 'Exam Review' })).toBeVisible();
  await expect(page.getByText('0 incomplete · 1 flagged')).toBeVisible();
  await page.screenshot({ path: 'test-results/review.png', fullPage: true });
  await page.getByRole('button', { name: 'Incomplete (0)', exact: true }).click();
  await expect(page.getByText('No incomplete questions.')).toBeVisible();
  await page.getByRole('button', { name: 'Flagged (1)', exact: true }).click();
  await page.getByRole('button', { name: 'Flagged, Question 1 Complete', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'End Review', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Confirmation 1 of 2');
  await page.getByRole('button', { name: 'Return to Exam', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'End Review', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await expect(page.getByRole('dialog')).toContainText('Confirmation 2 of 2');
  await page.getByRole('button', { name: 'Submit Exam', exact: true }).click();
  await expect(page.getByText('65 of 65 questions correct')).toBeVisible();
  await expect(page.getByText('1000', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Exam result: PASS' })).toBeVisible();
  await page.screenshot({ path: 'test-results/report.png', fullPage: true });
  await page.getByRole('button', { name: 'Return to Dashboard' }).click();
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)', exact: true }).click();
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('multi-select limit, partial answers, incorrect report, and timer expiry', async ({ page }) => {
  const multi = bank.find(q => q.multi)!;
  const a = createAttempt(bank, 'Timed Candidate');
  a.ids = [multi.id, ...bank.filter(q => q.id !== multi.id).slice(0, 64).map(q => q.id)];
  await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key: STORAGE_KEY, state: { version: 1, screen: 'exam', attempt: a } });
  await page.goto('/');
  await page.locator(`input[value="${multi.answer[0]}"]`).check();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByText('65 incomplete · 0 flagged')).toBeVisible();
  await page.getByRole('button', { name: 'Question 1 Incomplete', exact: true }).click();
  for (const key of multi.answer) await page.locator(`input[value="${key}"]`).check();
  const unselected = multi.options.find(o => !multi.answer.includes(o.key))!;
  await expect(page.locator(`input[value="${unselected.key}"]`)).toBeDisabled();
  await page.locator(`input[value="${multi.answer[0]}"]`).uncheck();
  await expect(page.locator(`input[value="${unselected.key}"]`)).toBeEnabled();
  await page.clock.install();
  await page.clock.fastForward(130 * 60 * 1000 + 1000);
  await expect(page.getByText('Time expired. Your saved answers were submitted automatically.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Exam result: FAIL' })).toBeVisible();
  await page.getByText('Question 1 — Incorrect', { exact: true }).click();
  await expect(page.locator('details[open]').getByText('No explanation was supplied in the source question bank.', { exact: false })).toBeVisible();
});

test('narrow viewport stays within the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Begin Exam', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
});
