import { expect, expectExamQuestion, installMediaFixture, isolateProctorSignals, openPracticeAgreement, test } from './browser-fixtures';
import type { Page } from '@playwright/test';
import { CHECKIN_KEY } from '../src/checkin-state';

test.use({ baseURL: 'http://127.0.0.1:4174' });
test.beforeEach(async ({ page }) => { await installMediaFixture(page); });

async function queue(page: Page, scenario: string, key: string) {
  await page.goto('/exam-details');
  await page.getByLabel('Greeter scenario').selectOption(scenario);
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.evaluate(key => { const photos = Object.fromEntries(['headshot', 'id-front', 'front', 'back', 'left', 'right'].map(k => [k, 'data:image/jpeg;base64,AA=='])); sessionStorage.setItem(key, JSON.stringify({ version: 1, step: 11, code: '123-456-789', idType: 'passport', photos, queueEnd: Date.now() + 60000 })); }, key);
  await page.reload(); await page.getByRole('button', { name: 'Skip wait (practice)' }).click();
}
test('rejected headshot must be retaken and resubmitted; other photos preserved', async ({ page, candidate }) => {
  const key = candidate.storageKey(CHECKIN_KEY);
  await queue(page, 'headshot', key);
  await expect(page.getByRole('heading', { name: 'Greeter action required' })).toBeVisible();
  await page.getByRole('button', { name: /Greeter chat/ }).click();
  await page.getByLabel('Chat message').fill('help'); await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('typing'); await expect(page.getByRole('log')).toContainText('Follow the instructions');
  await page.getByRole('button', { name: /Greeter chat/ }).click();
  await page.getByRole('button', { name: 'Retake requested photo' }).click();
  await page.getByRole('button', { name: 'Capture', exact: true }).click(); await page.getByRole('button', { name: 'Confirm photo' }).click();
  const photos = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).photos, key);
  expect(photos.front).toBe('data:image/jpeg;base64,AA=='); expect(photos.headshot.length).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Submit photos', exact: true }).click(); await page.getByRole('button', { name: 'Join greeter queue' }).click();
  await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible();
});
test('room scan gates approval on checklist and countdown', async ({ page, candidate }) => {
  await queue(page, 'room', candidate.storageKey(CHECKIN_KEY)); await page.clock.install();
  await expect(page.getByLabel('Live room scan webcam')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete room scan' })).toBeDisabled();
  for (const name of ['Left', 'Right', 'Behind', 'Desk surface', 'Under desk']) await page.getByLabel(name, { exact: true }).check();
  await expect(page.getByRole('button', { name: 'Complete room scan' })).toBeDisabled();
  await page.screenshot({ path: 'test-results/greeter-room-scan.png', fullPage: true });
  await page.clock.fastForward(31000); await page.getByRole('button', { name: 'Complete room scan' }).click();
  await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible();
});
test('elapsed time alone produces no proctor warnings', async ({ page, candidate }) => {
  await isolateProctorSignals(page);
  await page.goto('/exam-details');
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ frequency: 'normal' })), candidate.storageKey('certiprep.practice.settings'));
  await page.reload();
  await expect(page.getByLabel('Proctor message frequency')).toHaveCount(0);
  await openPracticeAgreement(page);
  await page.getByLabel('I have read and accept this practice agreement.').check();
  await page.clock.install();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expectExamQuestion(page, 1);
  await page.clock.runFor(181000);
  await expect(page.locator('.proctor-warning')).toHaveCount(0);
  await expectExamQuestion(page, 1);
});

test('mobile retake replaces only rejected photo and QR host is selectable', async ({ page, browser, candidate }) => {
  const key = candidate.storageKey(CHECKIN_KEY);
  const edge = process.env.CERTIPREP_BROWSER_RUNTIME === 'edge';
  if (!edge) {
    await page.route('**/__lan', route => route.fulfill({ json: { ip: '192.168.1.2', candidates: [{ name: 'Wi-Fi', ip: '192.168.1.2' }, { name: 'Ethernet', ip: '10.0.0.2' }] } }));
  }
  await queue(page, 'id', key);
  await page.getByRole('button', { name: 'Retake requested photo' }).click(); await page.getByRole('button', { name: 'Retake on mobile' }).click();
  const link = page.getByTestId('mobile-url');
  if (edge) {
    await expect(page.getByLabel('QR host')).toHaveCount(0);
    await expect(link).toHaveAttribute('href', /^http:\/\/127\.0\.0\.1:4174\/m\/[a-f0-9]{32}\?retake=id-front#/);
  } else {
    await page.getByLabel('QR host').selectOption('10.0.0.2');
    await expect(link).toHaveAttribute('href', /10\.0\.0\.2.*retake=id-front/);
  }
  const url = new URL((await link.getAttribute('href'))!);
  const phone = await browser.newPage();
  await installMediaFixture(phone);
  await phone.goto(`http://127.0.0.1:4174${url.pathname}${url.search}${url.hash}`);
  await expect(phone.getByRole('heading', { name: 'ID front', exact: true })).toBeVisible();
  await phone.getByRole('button', { name: 'Capture', exact: true }).click(); await phone.getByRole('button', { name: 'Confirm photo' }).click();
  await expect(phone.getByRole('heading', { name: 'Mobile check-in complete' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Review your photos' })).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).photos.headshot, key)).toBe('data:image/jpeg;base64,AA==');
  await page.getByRole('button', { name: 'Submit photos', exact: true }).click(); await page.getByRole('button', { name: 'Join greeter queue' }).click(); await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible(); await phone.close();
});

test('Vietnamese translates the greeter scenario options', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByRole('button', { name: /Switch language to Vietnamese/ }).click();
  const scenario = page.getByLabel('Kịch bản tiếp đón');
  await expect(scenario.getByRole('option', { name: 'Duyệt ngay', exact: true })).toBeAttached();
  await expect(scenario.getByRole('option', { name: 'Ảnh chân dung bị mờ', exact: true })).toBeAttached();
  await expect(scenario.getByRole('option', { name: 'Ngắt màn hình thứ hai', exact: true })).toBeAttached();
});
