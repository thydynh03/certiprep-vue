import { expect, isolateProctorSignals, test } from './browser-fixtures';
import type { Page } from '@playwright/test';

const edge = process.env.CERTIPREP_BROWSER_RUNTIME === 'edge';
test.use({ baseURL: 'http://127.0.0.1:4174' });

async function start(page: Page, mode: 'warn' | 'strict') {
  await page.addInitScript(() => { window.__proctorFakeDetector = true; });
  await page.goto('/exam-details');
  await page.getByLabel('Proctor message frequency').selectOption('off');
  await page.getByLabel('Proctoring monitor').selectOption(mode);
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)' }).click();
  await page.getByLabel('I have read and accept this practice agreement.').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Monitoring active' })).toBeVisible();
  if (edge) await expect(page.getByText(/Audio monitoring (?:active|unavailable)/)).toBeVisible();
  else await page.waitForFunction(() => typeof window.__proctorObserve === 'function');
}

test('tab switch raises a proctor warning', async ({ page }) => {
  await start(page, 'warn');
  await page.evaluate(() => { Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true }); window.dispatchEvent(new Event('blur')); });
  await expect(page.locator('.proctor-warning')).toContainText('Please stay in the exam tab');
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible();
});

test('leaving fullscreen raises a proctor warning', async ({ page }) => {
  await isolateProctorSignals(page);
  await start(page, 'warn');
  await page.evaluate(() => {
    for (const fullscreenElement of [document.documentElement, null]) {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: fullscreenElement });
      document.dispatchEvent(new Event('fullscreenchange'));
    }
  });
  await expect(page.locator('.proctor-warning')).toContainText('Please return to fullscreen');
});

test(`strict mode revokes after three ${edge ? 'focus' : 'injected no-face'} violations and logs incidents`, async ({ page }) => {
  await isolateProctorSignals(page);
  await start(page, 'strict');
  if (edge) {
    await page.evaluate(() => {
      for (let episode = 0; episode < 3; episode++) {
        for (const active of [false, true]) {
          Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => active });
          window.dispatchEvent(new Event(active ? 'focus' : 'blur'));
        }
      }
    });
  } else await page.evaluate(() => {
    let at = Date.now();
    for (let episode = 0; episode < 3; episode++) {
      for (let i = 0; i <= 12; i++) { window.__proctorObserve?.({ at, type: 'face', count: 0 }); at += 500; }
      window.__proctorObserve?.({ at, type: 'face', count: 1 }); at += 500;
    }
  });
  await expect(page.getByRole('heading', { name: 'Exam revoked (simulation)' })).toBeVisible();
  await page.getByRole('button', { name: 'View Score Report' }).click();
  const incidents = page.locator('.report-section', { hasText: 'Proctoring incidents' }).locator('li');
  await expect(incidents).toHaveCount(3);
  await expect(incidents.first()).toContainText(edge ? 'Please stay in the exam tab' : 'Please keep your face in view of the camera');
});
