import { chooseAnswer, expect, expectExamQuestion, openPracticeAgreement, readActiveAttempt, test } from './browser-fixtures';
import { readFileSync } from 'node:fs';
import type { Question } from '../src/exam';

const bank: Question[] = JSON.parse(readFileSync(new URL('../src/data/exams/saa-c03.json', import.meta.url), 'utf8'));
const demo: Question[] = JSON.parse(readFileSync(new URL('../src/data/exams/demo-advanced.json', import.meta.url), 'utf8'));

test('dashboard → NDA → all 65 questions → review → double confirmation → report', async ({ page, context }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/exam-details');
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard.png', fullPage: true });
  await openPracticeAgreement(page);
  await expect(page.getByRole('button', { name: 'Accept and Begin Exam' })).toBeDisabled();
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
  await expect(page.getByRole('timer')).toHaveText(/^(02:10:00|02:09:\d{2})$/);
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Flag for Review' }).click();
  await page.screenshot({ path: 'test-results/exam.png', fullPage: true });
  const origin = new URL(page.url()).origin;
  const active = await readActiveAttempt(context.request, origin);
  expect(active?.status).toBe('active');
  expect(active?.questions.every(item => !('answer' in item) && !('explanation' in item))).toBe(true);
  const ids = active!.attempt.ids;
  expect(ids).toHaveLength(65);
  for (let i = 0; i < ids.length; i++) {
    await expect(page.getByRole('heading', { name: `Question ${i + 1}`, exact: true })).toBeVisible();
    const question = bank.find(q => q.id === ids[i])!;
    for (const key of question.answer) await chooseAnswer(page.locator(`input[value="${key}"]`));
    if (i === 0) {
      await expect.poll(async () => (await readActiveAttempt(context.request, origin))?.attempt.answers[question.id]).toEqual(question.answer);
      await page.reload();
      await expectExamQuestion(page, 1);
      await expect(page.getByRole('button', { name: 'Flag for Review' })).toHaveAttribute('aria-pressed', 'true');
      for (const key of question.answer) await expect(page.locator(`input[value="${key}"]`)).toBeChecked();
    }
    const next = page.getByRole('button', { name: i === ids.length - 1 ? 'Review' : 'Next', exact: true });
    if (i === ids.length - 1) {
      const box = (await next.boundingBox())!;
      const footer = (await page.locator('.exam-bottom').boundingBox())!;
      expect(box.x - footer.x).toBeLessThan(24);
    }
    await next.click();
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

test('multi-select limit, partial answers, incorrect report and server-owned deadline', async ({ page, context }) => {
  const multi = demo[1];
  await page.goto('/exam-details');
  await page.getByLabel('Exam', { exact: true }).selectOption('demo');
  await page.getByLabel('Mode', { exact: true }).selectOption('practice');
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expectExamQuestion(page, 2);
  await chooseAnswer(page.locator(`input[value="${multi.answer[0]}"]`));
  await expect(page.getByRole('button', { name: 'End Exam', exact: true })).toHaveCount(0);
  for (let question = 2; question < demo.length; question++) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    if (question === 9) await page.getByRole('button', { name: 'Leave section', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByText('10 incomplete · 0 flagged')).toBeVisible();
  await page.getByRole('button', { name: 'Question 2 Incomplete', exact: true }).click();
  for (const key of multi.answer) await chooseAnswer(page.locator(`input[value="${key}"]`));
  const unselected = multi.options.find(o => !multi.answer.includes(o.key))!;
  await expect(page.locator(`input[value="${unselected.key}"]`)).toBeDisabled();
  await chooseAnswer(page.locator(`input[value="${multi.answer[0]}"]`), false);
  await expect(page.locator(`input[value="${unselected.key}"]`)).toBeEnabled();
  await page.clock.setFixedTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
  await expectExamQuestion(page, 2);
  await expect(page.getByRole('timer')).not.toHaveText('00:00:00');
  const active = await readActiveAttempt(context.request, new URL(page.url()).origin);
  expect(active?.status).toBe('active');
  expect(active?.attempt.deadline).toBeGreaterThan(active?.serverNow ?? 0);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'End Review', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Exam result: FAIL' })).toBeVisible();
  await page.getByText('Question 2 — Incorrect', { exact: true }).click();
  await expect(page.locator('details[open]').getByText(multi.explanation!, { exact: false })).toBeVisible();
});

test('narrow viewport stays within the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/exam-details');
  await expect(page.getByRole('button', { name: 'Begin Exam', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
});
