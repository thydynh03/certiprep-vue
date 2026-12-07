import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mockCloudflare } from './network-mock';
import { SYSTEM_TEST_KEY } from '../src/systemtest-helpers';

test.use({ baseURL: 'http://127.0.0.1:4174' });
test.beforeEach(async ({ page }) => { await mockCloudflare(page); });

async function openTest(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
}
async function singleMonitor(page: Page) {
  await page.addInitScript(() => Object.defineProperty(window.screen, 'isExtended', { configurable: true, value: false }));
}
async function closeApps(page: Page) {
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
}
async function trackMedia(page: Page) {
  await page.addInitScript(() => {
    const captured: MediaStreamTrack[] = [];
    Object.assign(window, { capturedTracks: captured });
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      const stream = await original(constraints);
      captured.push(...stream.getTracks());
      return stream;
    };
  });
}
async function allTracksStopped(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const tracks = (window as unknown as { capturedTracks: MediaStreamTrack[] }).capturedTracks;
    return tracks.length > 0 && tracks.every(track => track.readyState === 'ended');
  })).toBe(true);
}

test('fake media, mocked Cloudflare download/upload, retry, persistence, cleanup, and exam entry', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await singleMonitor(page);
  await trackMedia(page);
  const receiver = await request.post('/__upload', { data: Buffer.alloc(128) });
  expect(await receiver.json()).toEqual({ bytes: 128 });
  expect((await request.get('/__upload')).status()).toBe(405);
  await openTest(page);
  await page.getByRole('button', { name: 'Run all checks', exact: true }).click();
  await closeApps(page);
  await expect(page.getByTestId('check-microphone').getByRole('status')).toHaveText('pass', { timeout: 15000 });
  await expect(page.getByTestId('check-webcam').getByRole('status')).toHaveText('pass');
  await expect(page.getByTestId('check-internet').getByRole('status')).toHaveText('pass');
  await expect(page.getByRole('heading', { name: 'Your system meets the requirements' })).toBeVisible();
  expect(await page.locator('video').evaluate(el => (el as HTMLVideoElement).videoWidth)).toBeGreaterThanOrEqual(640);
  await page.screenshot({ path: 'test-results/systemtest.png', fullPage: true });
  await page.getByRole('button', { name: 'Run again: Webcam', exact: true }).click();
  await expect(page.getByTestId('check-webcam').getByRole('status')).toHaveText('pass');
  expect(await page.evaluate(() => (window as unknown as { capturedTracks: MediaStreamTrack[] }).capturedTracks.filter(t => t.kind === 'video' && t.readyState === 'live').length)).toBe(1);
  await page.getByRole('button', { name: 'Return to Dashboard' }).first().click();
  await allTracksStopped(page);
  await expect(page.getByText('System test: passed')).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).passed, SYSTEM_TEST_KEY)).toBe(true);
  await page.reload();
  await expect(page.getByText('System test: passed')).toBeVisible();
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('static preview', () => {
  test.use({ baseURL: 'http://127.0.0.1:4173' });
  test('unavailable upload and unknown monitors warn and persist a failed result', async ({ page }) => {
    await mockCloudflare(page, true);
    await page.addInitScript(() => Object.defineProperty(window.screen, 'isExtended', { value: undefined }));
    await openTest(page);
    await page.getByRole('button', { name: 'Run all checks', exact: true }).click();
    await closeApps(page);
    await expect(page.getByTestId('check-internet').getByRole('status')).toHaveText('warn');
    await expect(page.getByTestId('check-internet')).toContainText('Upload: not measurable');
    await expect(page.getByTestId('check-screen').getByRole('status')).toHaveText('warn');
    await expect(page.getByRole('heading', { name: 'Your system needs attention' })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Return to Dashboard' }).first().click();
    await expect(page.getByText('System test: failed')).toBeVisible();
  });
});

test('permission denial and missing network payload fail with useful tips; retry recovers', async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let deny = true;
    navigator.mediaDevices.getUserMedia = constraints => {
      if (deny) { deny = false; return Promise.reject(new DOMException('Microphone permission denied.', 'NotAllowedError')); }
      return original(constraints);
    };
  });
  await mockCloudflare(page, true);
  await page.route('**/speedtest.bin?*', route => route.fulfill({ status: 200, body: '<html>fallback</html>' }));
  await openTest(page);
  await page.getByRole('button', { name: 'Run again: Microphone', exact: true }).click();
  await expect(page.getByTestId('check-microphone').getByRole('status')).toHaveText('fail');
  await expect(page.getByTestId('check-microphone')).toContainText('Allow microphone access');
  await page.getByRole('button', { name: 'Run again: Microphone', exact: true }).click();
  await expect(page.getByTestId('check-microphone').getByRole('status')).toHaveText('pass', { timeout: 15000 });
  await page.getByRole('button', { name: 'Run again: Internet connection' }).click();
  await expect(page.getByTestId('check-internet').getByRole('status')).toHaveText('fail');
  await expect(page.getByTestId('check-internet')).toContainText('Download test file unavailable or incomplete');
  await page.unroute('**/speedtest.bin?*');
  await mockCloudflare(page);
  await page.getByRole('button', { name: 'Run again: Internet connection' }).click();
  await expect(page.getByTestId('check-internet').getByRole('status')).toHaveText('pass');
});

test('silence fails after ten seconds and stops microphone capture', async ({ page }) => {
  await trackMedia(page);
  await page.addInitScript(() => { AnalyserNode.prototype.getFloatTimeDomainData = array => array.fill(0); });
  await openTest(page);
  await page.getByRole('button', { name: 'Run again: Microphone', exact: true }).click();
  await expect(page.getByTestId('check-microphone')).toContainText('No audible input detected within 10 seconds.', { timeout: 15000 });
  await expect(page.getByTestId('check-microphone').getByRole('status')).toHaveText('fail');
  await allTracksStopped(page);
});

test('leaving while a permission request is pending stops tracks delivered later', async ({ page }) => {
  await trackMedia(page);
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => {
      const stream = await original(constraints);
      await new Promise(resolve => setTimeout(resolve, 700));
      return stream;
    };
  });
  await openTest(page);
  await page.getByRole('button', { name: 'Run again: Webcam', exact: true }).click();
  await expect(page.getByTestId('check-webcam').getByRole('status')).toHaveText('running');
  await page.getByRole('button', { name: 'Return to Dashboard' }).first().click();
  await allTracksStopped(page);
  await expect(page.getByRole('heading', { name: 'Online Exam Details' })).toBeVisible();
});

test('screen reload and narrow layout remain usable', async ({ page }) => {
  await openTest(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Test your system' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/systemtest-mobile.png', fullPage: true });
});
