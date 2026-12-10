import { expect, expectExamQuestion, test } from './browser-fixtures';

test('skip system test, local camera, text highlights, zoom, and movable chat', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByLabel('Mode', { exact: true }).selectOption('practice');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await page.getByRole('button', { name: 'Skip system test', exact: true }).click();
  await page.getByRole('dialog', { name: 'Skip the system test?' }).getByRole('button', { name: 'Go to exam' }).click();
  const begin = page.getByRole('button', { name: 'Accept and Begin Exam' });
  await expect(begin).toBeDisabled();
  await page.getByLabel('I have read and accept').check();
  await begin.click();
  await expectExamQuestion(page, 1);
  const preview = page.getByLabel('Local camera preview', { exact: true });
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
  const track = await preview.evaluateHandle(video => ((video as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]);

  const navigation = page.getByRole('navigation', { name: 'Exam navigation' });
  await expect(navigation.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'End Exam', exact: true })).toHaveCount(0);
  const footer = await page.locator('.exam-bottom').boundingBox();
  const next = navigation.getByRole('button', { name: 'Next' });
  const nextBox = await next.boundingBox();
  expect(footer!.x + footer!.width - nextBox!.x - nextBox!.width).toBeLessThan(25);

  const swatches = page.getByRole('group', { name: 'Highlight color' });
  await swatches.getByRole('button', { name: 'Pink' }).click();
  await expect(swatches.getByRole('button', { name: 'Pink' })).toHaveAttribute('aria-pressed', 'true');
  const stem = page.locator('.question-stem [data-highlight-part]');
  const selected = await stem.evaluate(element => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 8);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    return range.toString();
  });
  await page.getByRole('button', { name: 'Highlight selection' }).click();
  await expect(stem.locator('mark[data-highlight-color="pink"]')).toHaveText(selected);
  await next.click();
  await expectExamQuestion(page, 2);
  await expect(stem.locator('mark')).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Previous' }).click();
  await expectExamQuestion(page, 1);
  await expect(stem.locator('mark')).toHaveText(selected);
  await page.getByRole('button', { name: 'Clear highlights' }).click();
  await expect(stem.locator('mark')).toHaveCount(0);

  const reset = page.getByRole('button', { name: /Reset zoom/ });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(reset).toHaveText('110%');
  await page.keyboard.press('Control+-');
  await expect(reset).toHaveText('100%');
  await page.keyboard.press('Control+=');
  await expect(reset).toHaveText('110%');
  await reset.click();
  await expect(reset).toHaveText('100%');

  const handle = page.getByRole('button', { name: 'Move chat with the mouse or arrow keys' });
  const chat = page.getByRole('complementary', { name: 'Proctor chat' });
  const original = (await chat.boundingBox())!;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x - 150, grip.y - 130, { steps: 5 });
  await page.mouse.up();
  expect((await chat.boundingBox())!.x).toBeLessThan(original.x - 100);
  const moved = (await chat.boundingBox())!;
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  expect((await chat.boundingBox())!.y).toBeLessThan(moved.y);
  await page.setViewportSize({ width: 390, height: 780 });
  await expect.poll(async () => {
    const box = (await chat.boundingBox())!;
    return box.x + box.width;
  }).toBeLessThanOrEqual(390);

  await page.goBack();
  await expect(page).toHaveURL(/\/exam$/);
  await expectExamQuestion(page, 1);
  await page.getByRole('button', { name: 'Calculator', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Calculator' })).toBeVisible();
  const lcd = page.getByRole('dialog', { name: 'Calculator' }).locator('output');
  await expect(lcd).toHaveCSS('color', 'rgb(20, 39, 53)');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(lcd).toHaveCSS('color', 'rgb(20, 39, 53)');
  await expect(lcd).toHaveCSS('background-color', 'rgb(219, 228, 200)');

  await expect(chat).toBeHidden();
  await page.getByRole('button', { name: 'Whiteboard', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Calculator' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Whiteboard' })).toBeVisible();
  await page.getByRole('button', { name: /close whiteboard/i }).click();
  await expect(chat).toBeVisible();

  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'End Review', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam', exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect.poll(() => track.evaluate(media => media.readyState)).toBe('ended');
});
