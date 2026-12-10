import { readFileSync } from 'node:fs';
import type { Question } from '../src/exam';
import { candidatePassword, expect, registerCandidate, test } from './browser-fixtures';

const demo: Question[] = JSON.parse(readFileSync(new URL('../src/data/exams/demo-advanced.json', import.meta.url), 'utf8'));

test('saved exams and mistakes follow the same account to a fresh browser', async ({ page, context, browser, candidate, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin };
  await page.goto('/exam-details');
  await page.getByRole('combobox', { name: 'Exam', exact: true }).selectOption('demo');
  await page.getByRole('button', { name: 'Save exam', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove saved exam', exact: true })).toBeVisible();

  const start = await context.request.post(origin + '/api/attempts', {
    headers, data: { examId: 'demo', delivery: 'center', agreement: true },
  });
  expect(start.status()).toBe(201);
  const attempt = await start.json();
  const original = demo.find(question => question.id === attempt.questions[0].id)!;
  const wrong = original.options.find(option => !original.answer.includes(option.key))!;
  const answered = await context.request.post(origin + `/api/attempts/${attempt.id}/actions`, {
    headers, data: { type: 'answer', questionId: original.id, choices: [wrong.key], revision: attempt.revision },
  });
  await expect(answered).toBeOK();
  const updated = await answered.json();
  const submitted = await context.request.post(origin + `/api/attempts/${attempt.id}/submit`, {
    headers, data: { revision: updated.revision },
  });
  await expect(submitted).toBeOK();

  const fresh = await browser.newContext();
  const another = await browser.newContext();
  try {
    expect((await fresh.request.get(origin + '/api/saved-exams')).status()).toBe(401);
    await expect(await fresh.request.post(origin + '/api/auth/login', {
      headers, data: { email: candidate.email, password: candidatePassword },
    })).toBeOK();
    const second = await fresh.newPage();
    await second.setViewportSize({ width: 320, height: 740 });
    await second.goto(origin + '/saved-exams');
    await expect(second.getByRole('heading', { name: 'Saved exams', exact: true })).toBeVisible();
    await expect(second.getByRole('heading', { name: /DEMO/ })).toBeVisible();
    await second.getByRole('link', { name: 'Review mistakes', exact: true }).click();
    await expect(second.getByText(/10 incorrect or unanswered/)).toBeVisible();
    const glossary = second.getByRole('link', { name: 'Look it up with Swipelate' });
    await expect(glossary).toHaveAttribute('href', 'https://swipelate.com/');
    await expect(glossary).toHaveAttribute('target', '_blank');
    const first = second.locator('.study-questions > li').first();
    await second.getByRole('button', { name: 'Continue reviewing' }).click();
    await expect(first.locator(':scope > details')).toHaveAttribute('open', '');
    await first.getByLabel(wrong.text, { exact: false }).check();
    await first.getByRole('button', { name: 'Check answer' }).click();
    await expect(first.getByText('Still incorrect. Try again.')).toBeVisible();
    await expect(second.getByText('0/10 reviewed')).toBeVisible();
    const correct = original.options.find(option => original.answer.includes(option.key))!;
    await first.getByLabel(correct.text, { exact: false }).check();
    await first.getByRole('button', { name: 'Check answer' }).click();
    await expect(second.getByText('1/10 reviewed')).toBeVisible();

    const next = second.locator('.study-questions > li').nth(1);
    await expect(next.locator(':scope > details > summary')).toBeFocused();
    await expect(first.locator(':scope > details')).not.toHaveAttribute('open');
    await first.locator(':scope > details > summary').click();
    await first.getByText('Show answer and explanation', { exact: true }).click();
    await expect(first.locator('.study-answer p').first()).toContainText(wrong.text);
    await expect(first.getByText('Correct answer:', { exact: false })).toBeVisible();
    await expect.poll(() => second.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.goto('/review-mistakes');
    await expect(page.getByText('1/10 reviewed')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Show only questions left to review' }).check();
    await expect(page.locator('.study-questions > li')).toHaveCount(9);
    await page.getByRole('button', { name: 'Continue reviewing' }).click();
    await expect(page.locator('.study-questions > li').first().locator(':scope > details > summary')).toBeFocused();
    const fourth = second.locator('.study-questions > li').nth(3).locator(':scope > details');
    await fourth.locator('summary').first().click();
    await expect(fourth).toHaveAttribute('open', '');

    await page.reload();
    await page.getByRole('button', { name: 'Continue reviewing' }).click();
    await expect(page.locator('.study-questions > li').nth(3).locator(':scope > details > summary')).toBeFocused();
    expect(await (await context.request.get(origin + '/api/account-study-state')).json()).toMatchObject({
      attemptId: attempt.id, questionId: attempt.questions[3].id,
    });

    await registerCandidate(another, origin);
    expect((await another.request.post(origin + '/api/mistake-review', {
      headers, data: { attemptId: attempt.id, questionId: original.id, answer: original.answer },
    })).status()).toBe(404);

    expect((await another.request.post(origin + '/api/review-position', {
      headers, data: { attemptId: attempt.id, questionId: original.id },
    })).status()).toBe(404);
    expect(await (await another.request.get(origin + '/api/account-study-state')).json()).toMatchObject({ attemptId: null });
    expect(await (await another.request.get(origin + '/api/saved-exams')).json()).toEqual({ entries: [] });
    expect((await another.request.get(origin + `/api/attempts/${attempt.id}`)).status()).toBe(404);
    const otherPage = await another.newPage();
    await otherPage.goto(origin + '/review-mistakes');
    await expect(otherPage.getByText(/No mistakes to review yet/)).toBeVisible();

    await second.goto(origin + '/saved-exams');
    await second.getByRole('button', { name: 'Remove saved exam', exact: true }).click();
    await expect(second.getByText(/Save an exam from Exam details/)).toBeVisible();
    await page.goto('/saved-exams');
    await expect(page.getByText(/Save an exam from Exam details/)).toBeVisible();
  } finally {
    await Promise.all([fresh.close(), another.close()]);
  }
});

test('light is the default on dark systems and explicit theme choices persist', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/profile');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Theme', exact: true })).toHaveValue('system');
});
