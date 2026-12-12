import type { Page } from '@playwright/test';
import { HISTORY_KEY } from '../src/history';
import type { HistoryEntry } from '../src/history';
import { candidatePassword, chooseAnswer, expect, expectExamQuestion, openPracticeAgreement, readActiveAttempt, registerCandidate, test } from './browser-fixtures';

async function startDemo(page: Page, mode = 'exam') {
  await page.goto('/exam-details');
  await page.getByLabel('Exam', { exact: true }).selectOption('demo');
  await page.getByLabel('Mode', { exact: true }).selectOption(mode);
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
}

async function signIn(page: Page, origin: string, email: string) {
  await page.goto(new URL('/login', origin).href);
  await expect(page.getByRole('heading', { name: 'Sign in to CertiPrep' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(candidatePassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
}

const flag = (page: Page) => page.getByRole('button', { name: 'Flag for Review', exact: true });
const answer = (page: Page) => page.getByRole('radio').first();

test('the tutorial is untimed and creates no exam attempt until the agreement is accepted', async ({ page, context }) => {
  await page.goto('/exam-details');
  await openPracticeAgreement(page);
  const begin = page.getByRole('button', { name: 'Accept and Begin Exam' });
  await expect(begin).toBeDisabled();
  await page.getByRole('button', { name: 'Open exam tutorial' }).click();
  await expect(page.getByRole('heading', { name: 'Exam interface tutorial', exact: true })).toBeVisible();
  expect(await readActiveAttempt(context.request, new URL(page.url()).origin)).toBeNull();
  await page.getByRole('button', { name: 'Back to agreement' }).click();
  await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
  await expect(begin).toBeDisabled();
  await page.getByLabel('I have read and accept').check();
  await begin.click();
  await expectExamQuestion(page, 1);
});

test('another browser resumes saved answers for the same account and other accounts cannot read them', async ({ page, context, browser, candidate }) => {
  await startDemo(page, 'practice');
  const origin = new URL(page.url()).origin;
  const initial = await readActiveAttempt(context.request, origin);
  const firstId = initial!.attempt.ids[0];
  const choice = await answer(page).getAttribute('value');
  await chooseAnswer(answer(page));
  await flag(page).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expectExamQuestion(page, 2);
  await expect.poll(async () => {
    const latest = await readActiveAttempt(context.request, origin);
    return [latest?.attempt.current, latest?.attempt.flagged, latest?.attempt.answers[firstId]];
  }).toEqual([1, [firstId], [choice]]);

  const second = await browser.newContext();
  const other = await browser.newContext();
  try {
    const resumed = await second.newPage();
    await signIn(resumed, origin, candidate.email);
    await expect(resumed.getByRole('button', { name: 'Resume Exam', exact: true })).toBeVisible();
    await expectExamQuestion(resumed, 2);
    await resumed.getByRole('button', { name: 'Previous', exact: true }).click();
    await expectExamQuestion(resumed, 1);
    await expect(answer(resumed)).toBeChecked();
    await expect(flag(resumed)).toHaveAttribute('aria-pressed', 'true');
    const ownerAttempt = await second.request.get(`${origin}/api/attempts/${initial!.id}`);
    await expect(ownerAttempt).toBeOK();
    expect(ownerAttempt.headers()['cache-control']).toBe('no-store');

    await registerCandidate(other, origin);
    expect(await readActiveAttempt(other.request, origin)).toBeNull();
    const privateAttempt = await other.request.get(`${origin}/api/attempts/${initial!.id}`);
    expect(privateAttempt.status()).toBe(404);

    await resumed.getByRole('button', { name: 'Review', exact: true }).click();
    await resumed.getByRole('button', { name: 'End Review', exact: true }).click();
    await resumed.getByRole('button', { name: 'Continue to Submit' }).click();
    await resumed.getByRole('button', { name: 'Submit Exam', exact: true }).click();
    await resumed.getByRole('button', { name: 'Return to Dashboard' }).click();
    await resumed.getByRole('button', { name: 'History', exact: true }).click();
    await expect(resumed.locator('.history-table tbody tr')).toHaveCount(1);
    await expect(resumed.locator('.history-table tbody tr')).toContainText('Verified practice attempt');
    const peerHistory = await other.request.get(`${origin}/api/attempts/history`);
    await expect(peerHistory).toBeOK();
    expect((await peerHistory.json()).entries).toEqual([]);

    const secondAttempt = await second.request.post(`${origin}/api/attempts`, {
      headers: { Origin: origin },
      data: { examId: 'clf-c02', delivery: 'center', agreement: true, strict: false },
    });
    expect(secondAttempt.status()).toBe(201);
    const secondAttemptId = (await secondAttempt.json()).id;
    await resumed.getByRole('button', { name: /view .* score report/i }).click();
    await expect(resumed.getByRole('heading', { name: 'Exam result: FAIL' })).toBeVisible();
    await resumed.getByRole('button', { name: 'Return to Dashboard' }).click();
    await expect(resumed.getByRole('button', { name: 'Resume Exam', exact: true })).toBeVisible();
    await expectExamQuestion(resumed, 1);
    expect((await readActiveAttempt(second.request, origin))?.id).toBe(secondAttemptId);
  } finally {
    await Promise.all([second.close(), other.close()]);
  }
});

test('browser history is imported only after confirmation and keeps its original provenance', async ({ page, context }) => {
  const history: HistoryEntry = {
    id: 'legacy-browser-fixture', examId: 'clf-c02', examCode: 'CLF-C02', delivery: 'onvue', date: Date.now() - 60_000,
    score: 650, percent: 61, passed: false, timeUsedMs: 60_000, checkinMs: 0, incidents: 0,
    domains: { 'Cloud Concepts': { total: 5, correct: 3 } },
  };
  const source = JSON.stringify({ version: 1, entries: [history] });
  await page.goto('/exam-details');
  await page.evaluate(({ key, source }) => localStorage.setItem(key, source), { key: HISTORY_KEY, source });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  const origin = new URL(page.url()).origin;
  const endpoint = `${origin}/api/attempts/history`;
  const entries = async () => {
    const response = await context.request.get(endpoint);
    await expect(response).toBeOK();
    return (await response.json()).entries;
  };
  const beginImport = page.getByRole('button', { name: 'Import browser history', exact: true });
  await expect(beginImport).toBeVisible();
  expect(await entries()).toEqual([]);
  await beginImport.click();
  await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
  expect(await entries()).toEqual([]);
  await beginImport.click();
  await page.getByRole('button', { name: 'Confirm history import', exact: true }).click();
  await expect(page.locator('.history-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.history-table tbody tr')).toContainText('Imported browser history');
  expect(await entries()).toEqual([expect.objectContaining({ id: history.id, source: 'legacy' })]);
  expect(await page.evaluate(key => localStorage.getItem(key), HISTORY_KEY)).toBe(source);
});

test('a stale tab receives a revision conflict and reloads the saved progress', async ({ page, context }) => {
  await startDemo(page);
  const origin = new URL(page.url()).origin;
  const initial = await readActiveAttempt(context.request, origin);
  const firstId = initial!.attempt.ids[0];
  const stale = await context.newPage();
  try {
    await stale.goto(origin);
    await expect(stale.getByRole('button', { name: 'Resume Exam', exact: true })).toBeVisible();
    await expectExamQuestion(stale, 1);
    await flag(page).click();
    await expect.poll(async () => (await readActiveAttempt(context.request, origin))?.attempt.flagged).toEqual([firstId]);

    const conflict = stale.waitForResponse(response => new URL(response.url()).pathname === `/api/attempts/${initial!.id}/actions` && response.request().method() === 'POST');
    await answer(stale).click();
    const rejectedAction = await conflict;
    expect(rejectedAction.request().postDataJSON().revision).toBe(initial!.revision);
    expect(rejectedAction.status()).toBe(409);
    await expect(stale.getByText('This attempt changed in another tab. The latest saved progress is shown.')).toBeVisible();
    await expect(flag(stale)).toHaveAttribute('aria-pressed', 'true');
    await expect(answer(stale)).not.toBeChecked();
    await stale.reload();
    await expectExamQuestion(stale, 1);
    await expect(flag(stale)).toHaveAttribute('aria-pressed', 'true');
    await expect(answer(stale)).not.toBeChecked();
  } finally { await stale.close(); }
});
