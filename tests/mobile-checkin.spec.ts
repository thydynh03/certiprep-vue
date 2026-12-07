import { expect, test } from '@playwright/test';
import { CHECKIN_KEY } from '../src/checkin-state';
for (const idType of ['passport', 'national-id']) {
  test(`mobile ${idType} photos reach desktop Final Steps`, async ({ page, context }) => {
    await page.goto('http://127.0.0.1:4174');
    await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
    await page.evaluate(key => sessionStorage.setItem(key, JSON.stringify({ version: 1, step: 4, code: '123-456-789', idType: 'passport', photos: {} })), CHECKIN_KEY);
    await page.reload();
    await page.getByRole('button', { name: 'Use mobile phone', exact: true }).click();
    const link = page.getByTestId('mobile-url');
    await expect(link).toHaveAttribute('href', /\/m\/[a-f0-9]{32}$/);
    await expect(page.getByRole('img', { name: 'Scan QR code for mobile check-in' })).toBeVisible();
    await page.getByRole('button', { name: 'Text me a link' }).click();
    await expect(page.getByText(/no SMS was sent/)).toBeVisible();
    const url = new URL((await link.getAttribute('href'))!);
    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(`http://127.0.0.1:4174${url.pathname}`);
    await expect(mobile.getByText('Connecting to your computer.', { exact: false })).toHaveCount(0);
    const count = idType === 'passport' ? 6 : 7;
    for (let i = 0; i < count; i++) {
      if (i === 1) await mobile.getByLabel('Identification type').selectOption(idType);
      await mobile.getByRole('button', { name: 'Capture', exact: true }).click();
      await mobile.getByRole('button', { name: 'Confirm photo', exact: true }).click();
      if (i === 0) await expect(page.getByText('Headshot received')).toBeVisible();
    }
    await expect(mobile.getByRole('heading', { name: 'Mobile check-in complete' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Review your photos' })).toBeVisible();
    await expect(page.locator('.review-photos img')).toHaveCount(count);
    await expect(page.locator('[aria-current="step"]')).toHaveAttribute('aria-label', 'FINAL STEPS step 1');
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await mobile.screenshot({ path: `test-results/mobile-complete-${idType}.png`, fullPage: true });
    await page.screenshot({ path: `test-results/mobile-desktop-${idType}.png`, fullPage: true });
    await mobile.close();
  });
}
test('file fallback downsizes portrait photos without camera access', async ({ page, context }) => {
  await page.goto('http://127.0.0.1:4174');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.evaluate(key => sessionStorage.setItem(key, JSON.stringify({ version: 1, step: 4, code: '123-456-789', idType: 'passport', photos: {} })), CHECKIN_KEY);
  await page.reload();
  await page.getByRole('button', { name: 'Use mobile phone', exact: true }).click();
  const link = page.getByTestId('mobile-url'); await expect(link).toHaveAttribute('href', /\/m\//);
  const mobile = await context.newPage();
  await mobile.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await mobile.goto(`http://127.0.0.1:4174${new URL((await link.getAttribute('href'))!).pathname}`);
  const photo = await mobile.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 2400; canvas.getContext('2d')!.fillRect(0, 0, 1600, 2400); return canvas.toDataURL('image/png').split(',')[1]; });
  await mobile.getByLabel('Take or choose a photo').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  const img = mobile.getByRole('img', { name: /confirmation thumbnail/ });
  await expect(img).toBeVisible();
  expect(await img.evaluate(el => Math.max((el as HTMLImageElement).naturalWidth, (el as HTMLImageElement).naturalHeight))).toBeLessThanOrEqual(1280);
  await mobile.getByRole('button', { name: 'Confirm photo', exact: true }).click();
  await expect(page.getByText('Headshot received')).toBeVisible();
  await mobile.close();
});
