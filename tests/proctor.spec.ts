import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
async function queue(page: Page, scenario: string, url = '/') {
  await page.goto(url);
  await page.getByLabel('Greeter scenario').selectOption(scenario);
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.evaluate(() => { const photos = Object.fromEntries(['headshot', 'id-front', 'front', 'back', 'left', 'right'].map(k => [k, 'data:image/jpeg;base64,AA=='])); sessionStorage.setItem('certiprep-vue.checkin.v1', JSON.stringify({ version: 1, step: 11, code: '123-456-789', idType: 'passport', photos, queueEnd: Date.now() + 60000 })); });
  await page.reload(); await page.getByRole('button', { name: 'Skip wait (practice)' }).click();
}
test('rejected headshot must be retaken and resubmitted; other photos preserved', async ({ page }) => {
  await queue(page, 'headshot');
  await expect(page.getByRole('heading', { name: 'Greeter action required' })).toBeVisible();
  await page.getByRole('button', { name: /Greeter chat/ }).click();
  await page.getByLabel('Chat message').fill('help'); await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('typing'); await expect(page.getByRole('log')).toContainText('Follow the instructions');
  await page.getByRole('button', { name: /Greeter chat/ }).click();
  await page.getByRole('button', { name: 'Retake requested photo' }).click();
  await page.getByRole('button', { name: 'Capture', exact: true }).click(); await page.getByRole('button', { name: 'Confirm photo' }).click();
  const photos = await page.evaluate(() => JSON.parse(sessionStorage.getItem('certiprep-vue.checkin.v1')!).photos);
  expect(photos.front).toBe('data:image/jpeg;base64,AA=='); expect(photos.headshot.length).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Submit photos', exact: true }).click(); await page.getByRole('button', { name: 'Join greeter queue' }).click();
  await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible();
});
test('room scan gates approval on checklist and countdown', async ({ page }) => {
  await queue(page, 'room'); await page.clock.install();
  await expect(page.getByLabel('Live room scan webcam')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete room scan' })).toBeDisabled();
  for (const name of ['Left', 'Right', 'Behind', 'Desk surface', 'Under desk']) await page.getByLabel(name, { exact: true }).check();
  await expect(page.getByRole('button', { name: 'Complete room scan' })).toBeDisabled();
  await page.screenshot({ path: 'test-results/greeter-room-scan.png', fullPage: true });
  await page.clock.fastForward(31000); await page.getByRole('button', { name: 'Complete room scan' }).click();
  await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible();
});
for (const strict of [false, true]) test(`exam warnings strict=${strict}`, async ({ page }) => {
  await page.goto('/'); await page.getByLabel('Proctor message frequency').selectOption('normal'); if (strict) await page.getByLabel('Proctoring monitor').selectOption('strict');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click(); await page.getByRole('button', { name: 'Skip check-in (practice)' }).click(); await page.getByLabel('I have read and accept this practice agreement.').check(); await page.clock.install(); await page.getByRole('button', { name: 'Accept and Begin Exam' }).click(); await page.clock.runFor(181000);
  if (strict) await expect(page.getByRole('heading', { name: 'Exam revoked (simulation)' })).toBeVisible(); else { await expect(page.getByRole('alert')).toContainText('Proctor warning 3'); await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible(); }
});

test('mobile retake replaces only rejected photo and QR host is selectable', async ({ page, context }) => {
  await page.route('**/__lan', route => route.fulfill({ json: { ip: '192.168.1.2', candidates: [{ name: 'Wi-Fi', ip: '192.168.1.2' }, { name: 'Ethernet', ip: '10.0.0.2' }] } }));
  await queue(page, 'id', 'http://127.0.0.1:4174');
  await page.getByRole('button', { name: 'Retake requested photo' }).click(); await page.getByRole('button', { name: 'Retake on mobile' }).click();
  await page.getByLabel('QR host').selectOption('10.0.0.2');
  const link = page.getByTestId('mobile-url'); await expect(link).toHaveAttribute('href', /10\.0\.0\.2.*retake=id-front/);
  const url = new URL((await link.getAttribute('href'))!); const phone = await context.newPage();
  await phone.goto(`http://127.0.0.1:4174${url.pathname}${url.search}`);
  await expect(phone.getByRole('heading', { name: 'ID front', exact: true })).toBeVisible();
  await phone.getByRole('button', { name: 'Capture', exact: true }).click(); await phone.getByRole('button', { name: 'Confirm photo' }).click();
  await expect(phone.getByRole('heading', { name: 'Mobile check-in complete' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Review your photos' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('certiprep-vue.checkin.v1')!).photos.headshot)).toBe('data:image/jpeg;base64,AA==');
  await page.getByRole('button', { name: 'Submit photos', exact: true }).click(); await page.getByRole('button', { name: 'Join greeter queue' }).click(); await expect(page.getByRole('heading', { name: 'Greeter approved' })).toBeVisible(); await phone.close();
});
