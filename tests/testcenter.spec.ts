import { chooseAnswer, expect, test } from './browser-fixtures';

test('test center check-in → exam with noteboard → report → history', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/exam-details');
  await page.getByLabel('Exam', { exact: true }).selectOption('clf-c02');
  await expect(page.getByRole('note')).toContainText('time is scaled proportionally');
  await page.getByLabel('Delivery', { exact: true }).selectOption('center');
  await page.getByLabel('Mode', { exact: true }).selectOption('practice');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Arrival checklist' })).toBeVisible();
  const proceed = page.getByRole('button', { name: 'Continue to reception' });
  await expect(proceed).toBeDisabled();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await proceed.click();

  await expect(page.getByRole('heading', { name: 'Sign-in at reception' })).toBeVisible();
  await expect(page.getByRole('img', { name: /palm held above a vein scanner/ })).toBeVisible();
  await page.getByRole('button', { name: 'Skip check-in (practice)' }).click();
  const skip = page.getByRole('dialog', { name: 'Skip test center check-in?' });
  await expect(skip).toBeVisible();
  await skip.getByRole('button', { name: 'Cancel' }).click();
  await expect(skip).toBeHidden();
  const complete = page.getByRole('button', { name: 'Complete sign-in' });
  const pad = await page.getByLabel('Signature pad').boundingBox();
  await page.mouse.move(pad!.x + 30, pad!.y + 60);
  await page.mouse.down();
  await page.mouse.move(pad!.x + 120, pad!.y + 90, { steps: 6 });
  await page.mouse.move(pad!.x + 220, pad!.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect(complete).toBeDisabled();
  await page.getByRole('button', { name: 'Scan palm (simulated)' }).click();
  await expect(page.getByText('Palm vein pattern captured')).toBeVisible();
  await complete.click();

  await expect(page.getByRole('heading', { name: 'Test administrator rules' })).toBeVisible();
  await page.getByLabel('I understand the test center rules.').check();
  await page.getByRole('button', { name: 'Follow the administrator' }).click();
  await expect(page.getByText('Workstation 7')).toBeVisible();
  await page.getByRole('button', { name: 'Sit down and start' }).click();

  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('heading', { name: /^Question 1 ·/ })).toBeVisible();
  await expect(page.getByText(/Question 1 of 26/)).toBeVisible();
  await expect(page.getByText('Your simulated proctor is available')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Whiteboard' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Noteboard' }).click();
  await page.getByLabel('Noteboard notes').fill('S3 = objects');
  await page.getByRole('button', { name: 'Erase all' }).click();
  await expect(page.getByLabel('Noteboard notes')).toHaveValue('');
  await page.getByRole('button', { name: 'Close noteboard' }).click();
  await chooseAnswer(page.locator('input[type="radio"], input[type="checkbox"]').first());

  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam' }).click();
  await expect(page.getByRole('heading', { name: 'Performance by domain' })).toBeVisible();
  await expect(page.getByText('Delivery: Test center')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Billing, Pricing, and Support' })).toBeVisible();
  await page.getByText(/Show all 26 explanations/).click();
  await expect(page.locator('.all-explanations li')).toHaveCount(26);

  await page.getByRole('button', { name: 'Return to Dashboard' }).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Practice history' })).toBeVisible();
  const row = page.locator('.history-table tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('CLF-C02');
  await expect(row).toContainText('Test center');
  await row.getByRole('button', { name: /view CLF-C02 score report/i }).click();
  await expect(page).toHaveURL(/\/report\/[a-zA-Z0-9-]+$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Performance by domain' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Practice history' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weakest domains' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('test center check-in can be skipped to the exam agreement', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByLabel('Delivery', { exact: true }).selectOption('center');
  await page.getByRole('button', { name: 'Begin Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Skip check-in (practice)' }).click();
  await page.getByRole('dialog', { name: 'Skip test center check-in?' }).getByRole('button', { name: 'Go to exam' }).click();
  await expect(page.getByRole('heading', { name: 'Non-Disclosure Agreement' })).toBeVisible();
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button', { name: 'Accept and Begin Exam' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Noteboard' })).toBeVisible();
});
