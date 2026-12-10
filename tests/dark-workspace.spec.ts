import { test as guest, expect, type Page } from '@playwright/test';
import { test } from './browser-fixtures';

async function darkViewport(page: Page) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('color-scheme', 'dark'));
  await page.setViewportSize({ width: 320, height: 568 });
}

async function expectReadable(page: Page, selector: string) {
  const surface = page.locator(selector).first();
  await expect(surface).toBeVisible();
  const contrast = await surface.evaluate(element => {
    function luminance(color: string) {
      const rgb = color.match(/[\d.]+/g)?.slice(0, 3).map(value => Number(value) / 255) ?? [];
      return rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    }
    const computed = getComputedStyle(element);
    let background = computed.backgroundColor;
    for (let parent = element.parentElement; background === 'rgba(0, 0, 0, 0)' && parent; parent = parent.parentElement) {
      background = getComputedStyle(parent).backgroundColor;
    }
    const ink = luminance(computed.color);
    const paper = luminance(background);
    return { paper, ratio: (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05) };
  });
  expect(contrast.paper, `${selector} uses a dark surface`).toBeLessThan(0.2);
  expect(contrast.ratio, `${selector} meets AA contrast for normal text`).toBeGreaterThanOrEqual(4.5);
}

async function expectFits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
}

guest('dark auth and error screens have readable copy and a footer', async ({ page }) => {
  await darkViewport(page);
  for (const path of ['/login', '/register', '/missing-practice-page']) {
    await page.goto(path);
    await expectReadable(page, '.account-card p');
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expectFits(page);
  }
  await page.goto('/offline.html');
  await expectReadable(page, 'main p');
  await expect(page.getByRole('contentinfo')).toBeVisible();
  await expectFits(page);
  await page.route('**/api/auth/session', route => route.abort());
  await page.goto('/');
  await expectReadable(page, '.account-card .account-copy');
  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('candidate pages remain legible in dark mode at 320px', async ({ page, context, baseURL, candidate }) => {
  await darkViewport(page);
  await page.addInitScript(key => localStorage.setItem(key, 'practice'), candidate.storageKey('certiprep.mode'));
  let rejectFirstLaunch = true;
  await page.route('**/api/attempts', async route => {
    if (route.request().method() === 'POST' && rejectFirstLaunch) {
      rejectFirstLaunch = false;
      await route.fulfill({ status: 503, json: { error: 'Test fixture: retry launch.' } });
    } else await route.continue();
  });
  await page.goto('/');
  await expectReadable(page, '.course-link');
  await expectFits(page);

  await page.goto('/exam-details');
  await expectReadable(page, '.details-table td');
  await expectFits(page);
  await page.setViewportSize({ width: 820, height: 700 });
  await page.getByRole('combobox', { name: 'Exam', exact: true }).selectOption('ai-102');
  await expect(page.locator('.details-table td').last()).toHaveCSS('display', 'block');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(820);
  await page.getByRole('combobox', { name: 'Exam', exact: true }).selectOption('saa-c03');
  await darkViewport(page);


  await page.goto('/profile');
  await expectReadable(page, '.profile-account-status');
  await expectFits(page);

  await page.goto('/system-test');
  await expectReadable(page, '.system-intro');
  await expectFits(page);

  await page.goto('/checkin');
  await expectReadable(page, '.checkin-window');
  await expectReadable(page, '.step-group li[aria-current="step"]');
  await expectFits(page);

  await page.goto('/test-center');
  await expectReadable(page, '.tc-steps li.current');
  await expect(page.getByRole('contentinfo')).toBeVisible();
  await expectFits(page);

  await page.goto('/exam/tutorial');
  await expectReadable(page, '.report-section');
  await expect(page.getByRole('contentinfo')).toBeVisible();

  await page.goto('/exam/agreement');
  await expectReadable(page, '.exam-toolbar');
  await expectFits(page);
  const nda = await page.locator('.exam-content').boundingBox();
  expect(nda!.height).toBeGreaterThan(568 * 0.6);

  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('alert')).toContainText('Test fixture: retry launch.');
  await expectReadable(page, '.storage-warning');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(569);
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();

  await expect(page.getByRole('heading', { name: /^Question 1(?: ·.*)?$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'End Exam', exact: true })).toHaveCount(0);
  await expectReadable(page, '.exam-toolbar');
  await expectFits(page);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expectReadable(page, '.review-summary');
  await expectFits(page);
  await page.getByRole('button', { name: 'End Review' }).click();
  await expectReadable(page, '.modal');
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam' }).click();
  await expectReadable(page, '.score-summary');
  await expectReadable(page, '.domain-table');
  await expectFits(page);

  await page.goto('/history');
  await expectReadable(page, '.history-table tbody tr');
  await expect(page.getByRole('contentinfo')).toBeVisible();
  await expectFits(page);
  expect((await context.request.get(new URL('/healthz', baseURL).href)).ok()).toBe(true);
});
