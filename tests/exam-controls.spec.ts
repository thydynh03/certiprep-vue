import { expect, expectExamQuestion, test } from './browser-fixtures';

test('skip system test, local camera, text highlights, zoom, and movable chat', async ({ page }) => {
  await page.goto('/exam-details');
  await page.getByRole('button', { name: 'run the system test', exact: true }).click();
  await page.getByRole('button', { name: 'Skip system test', exact: true }).click();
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
  await expect(navigation.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
  const footer = await page.locator('.exam-bottom').boundingBox();
  const next = navigation.getByRole('button', { name: 'Next' });
  const nextBox = await next.boundingBox();
  expect(footer!.x + footer!.width - nextBox!.x - nextBox!.width).toBeLessThan(25);

  await page.getByLabel('Highlight color').selectOption('pink');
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

  await page.getByRole('button', { name: 'End Exam', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Submit' }).click();
  await page.getByRole('button', { name: 'Submit Exam', exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect.poll(() => track.evaluate(media => media.readyState)).toBe('ended');
});
