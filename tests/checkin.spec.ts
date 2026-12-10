import { expect, installMediaFixture, test } from './browser-fixtures';
import type { Page } from '@playwright/test';
import { CHECKIN_KEY, PHOTO_LIMIT } from '../src/checkin-state';
import { SYSTEM_TEST_KEY } from '../src/systemtest-helpers';
import { mockCloudflare } from './network-mock';

test.beforeEach(async ({ page }) => {
  await mockCloudflare(page);
  await installMediaFixture(page);
  await page.addInitScript(() => {
    Object.defineProperty(window.screen, 'isExtended', { configurable: true, value: false });
  });
});
async function stopped(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { capturedTracks: MediaStreamTrack[] }).capturedTracks.every(t => t.readyState === 'ended'))).toBe(true);
}
async function begin(page: Page, recentPassKey?: string) {
  await page.goto('/exam-details');
  if (recentPassKey) await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ passed: true, date: new Date().toISOString(), checks: {} })), recentPassKey);
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admission and privacy policies' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agree and continue' })).toBeDisabled();
  await page.getByLabel('I agree to the admission policy.').check();
  await page.getByLabel('I agree to the privacy policy.').check();
  await page.getByRole('button', { name: 'Agree and continue' }).click();
  await page.getByLabel('Access code', { exact: true }).fill('000');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('does not match');
  const code = await page.getByTestId('access-code').innerText();
  await page.getByLabel('Access code', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}
async function toCamera(page: Page) {
  await expect(page.getByRole('heading', { name: 'Close prohibited applications' })).toBeVisible();
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use mobile phone', exact: true })).toBeEnabled();
  await page.screenshot({ path: 'test-results/checkin-method.png', fullPage: true });
  await page.getByRole('button', { name: 'Use webcam', exact: true }).click();
}

test('embedded system test requires confirmation before skipping to the agreement', async ({ page }) => {
  await begin(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Display preferences' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Skip system test', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skip the system test?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/checkin$/);
  await page.getByRole('button', { name: 'Skip system test', exact: true }).click();
  await dialog.getByRole('button', { name: 'Go to exam' }).click();
  await expect(page).toHaveURL(/\/exam\/agreement$/);
  await expect(page.getByRole('button', { name: 'Accept and Begin Exam' })).toBeDisabled();
});
async function capture(page: Page, retake = false) {
  await page.getByRole('button', { name: 'Capture', exact: true }).click();
  await stopped(page);
  await expect(page.getByRole('img', { name: /confirmation thumbnail/ })).toBeVisible();
  if (retake) {
    await page.getByRole('button', { name: 'Retake', exact: true }).click();
    await page.getByRole('button', { name: 'Capture', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Confirm photo', exact: true }).click();
}

for (const idType of ['passport', 'national-id', 'driver-licence']) {
  test(`full webcam ${idType} check-in, review retake, greeter and NDA`, async ({ page, candidate }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await begin(page, idType === 'passport' ? undefined : candidate.storageKey(SYSTEM_TEST_KEY));
    if (idType === 'passport') {
      await expect(page.getByRole('heading', { name: 'Same-day system test' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Continue check-in' })).toBeDisabled();
      await page.getByRole('button', { name: 'Run all checks', exact: true }).click();
      for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
      await expect(page.getByRole('heading', { name: 'Your system meets the requirements' })).toBeVisible({ timeout: 15000 });
      await page.getByRole('button', { name: 'Continue check-in' }).click();
      await stopped(page);
    }
    await toCamera(page);
    await expect(page.locator('[aria-current="step"]')).toHaveAttribute('aria-label', 'MOBILE CHECK-IN step 1');
    await page.getByRole('button', { name: 'Capture', exact: true }).waitFor();
    await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeEnabled();
    await page.screenshot({ path: `test-results/checkin-headshot-${idType}.png`, fullPage: true });
    await capture(page, true);
    await page.getByLabel('Identification type').selectOption(idType);
    await capture(page);
    if (idType !== 'passport') { await expect(page.getByRole('heading', { name: 'ID back', exact: true })).toBeVisible(); await capture(page); }
    for (const direction of ['front', 'back', 'left', 'right']) {
      await expect(page.getByRole('heading', { name: `Workspace ${direction}`, exact: true })).toBeVisible();
      if (direction === 'front') await page.screenshot({ path: 'test-results/checkin-workspace.png', fullPage: true });
      await capture(page);
    }
    await stopped(page);
    await page.getByRole('button', { name: 'Review photos', exact: true }).click();
    const expectedCount = idType === 'passport' ? 6 : 7;
    await expect(page.locator('.review-photos img')).toHaveCount(expectedCount);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Review your photos' })).toBeVisible();
    const stored = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!), candidate.storageKey(CHECKIN_KEY));
    expect(Object.values(stored.photos).every(data => typeof data === 'string' && data.startsWith('data:image/jpeg;base64,') && data.length <= PHOTO_LIMIT)).toBe(true);
    expect(await page.evaluate(() => JSON.stringify(localStorage).includes('data:image'))).toBe(false);
    await expect.poll(() => page.locator('.review-photos img').first().evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await page.locator('.review-photos img').first().evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeLessThanOrEqual(1280);
    await page.getByRole('button', { name: 'Retake Workspace left', exact: true }).click();
    await capture(page);
    await expect(page.getByRole('heading', { name: 'Review your photos' })).toBeVisible();
    await page.screenshot({ path: 'test-results/checkin-review.png', fullPage: true });
    if (idType === 'passport') {
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: 'test-results/checkin-mobile.png', fullPage: true });
      await page.setViewportSize({ width: 1366, height: 900 });
    }
    await page.getByRole('button', { name: 'Submit photos', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Photos submitted', exact: true })).toBeVisible();
    await page.clock.install();
    await page.getByRole('button', { name: 'Join greeter queue' }).click();
    await expect(page.getByRole('status')).toContainText('Queue position:');
    await page.screenshot({ path: 'test-results/checkin-queue.png', fullPage: true });
    if (idType === 'passport') await page.clock.fastForward(61000);
    else await page.getByRole('button', { name: 'Skip wait (practice)' }).click();
    await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible();
    await page.getByRole('button', { name: 'Launch exam', exact: true }).click();
    await stopped(page);
    await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('camera denial recovers; leaving an active capture stops tracks', async ({ page, candidate }) => {
  await begin(page, candidate.storageKey(SYSTEM_TEST_KEY));
  await page.evaluate(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let deny = true;
    navigator.mediaDevices.getUserMedia = constraints => { if (deny) { deny = false; return Promise.reject(new DOMException('Camera permission denied', 'NotAllowedError')); } return original(constraints); };
  });
  await toCamera(page);
  await expect(page.getByRole('alert')).toContainText('Camera permission denied');
  await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Try camera again' }).click();
  await expect(page.getByRole('button', { name: 'Capture', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Skip check-in (practice)' }).click();
  await stopped(page);
  await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
});

test('late camera permission is cleaned up when returning to dashboard', async ({ page, candidate }) => {
  await begin(page, candidate.storageKey(SYSTEM_TEST_KEY));
  await page.evaluate(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => { const stream = await original(constraints); await new Promise(resolve => setTimeout(resolve, 800)); return stream; };
  });
  await toCamera(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { capturedTracks: MediaStreamTrack[] }).capturedTracks.length)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Return to Dashboard', exact: true }).click();
  await stopped(page);
});
