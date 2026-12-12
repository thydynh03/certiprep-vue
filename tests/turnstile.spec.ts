import { expect, test } from '@playwright/test';
import { openPracticeAgreement, registerCandidate } from './browser-fixtures';

test('credentials form waits for verification and obtains a fresh token after a rejection', async ({ page }) => {
  test.skip(process.env.CERTIPREP_BROWSER_RUNTIME !== 'edge', 'Turnstile protects credentials on the Cloudflare Worker.');
  await page.route('**/api/auth/session', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), turnstileSiteKey: 'fixture-sitekey' } });
  });
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      let count = 0;
      window.turnstile = {
        render(container, options) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Complete fixture verification';
          button.onclick = () => options.callback(options.action + '-proof-' + ++count);
          container.replaceChildren(button);
          return 'fixture-widget';
        },
        remove() {
          document.querySelectorAll('.account-verification button').forEach(button => button.remove());
        }
      };`,
  }));
  const proofs: string[] = [];
  await page.route('**/api/auth/register', async route => {
    proofs.push(route.request().postDataJSON().turnstileToken);
    if (proofs.length === 1) {
      await route.fulfill({ status: 403, json: { error: 'Verification expired.', code: 'turnstile_invalid' } });
    } else await route.continue();
  });

  await page.goto('/login');
  const challenge = page.getByRole('button', { name: 'Complete fixture verification' });
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
  await challenge.click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const register = page.locator('form').getByRole('button', { name: 'Create account', exact: true });
  await expect(register).toBeDisabled();
  await page.getByLabel('Display name').fill('Turnstile Candidate');
  await page.getByLabel('Email').fill(`turnstile-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password').fill('turnstile-fixture-password');
  await challenge.click();
  await register.click();
  await expect(page.getByRole('alert')).toHaveText('Verification expired.');
  await expect(register).toBeDisabled();
  await challenge.click();
  await register.click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect(proofs).toEqual(['register-proof-2', 'register-proof-3']);
});

test('exam verification survives agreement changes and only retries after an explicit action', async ({ page, context, baseURL }) => {
  test.skip(process.env.CERTIPREP_BROWSER_RUNTIME !== 'edge', 'Turnstile protects exam start on the Cloudflare Worker.');
  await registerCandidate(context, new URL(baseURL!).origin);
  await page.route('**/api/auth/session', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), turnstileSiteKey: 'fixture-sitekey' } });
  });
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.turnstile = {
        render(container, options) {
          const render = Number(container.dataset.renders || 0) + 1;
          container.dataset.renders = render;
          container.dataset.action = options.action;
          container.dataset.refreshTimeout = options['refresh-timeout'];
          container.innerHTML = '<button type="button">Verify fixture</button><button type="button">Expire fixture</button>';
          container.children[0].onclick = () => options.callback('proof-' + render);
          container.children[1].onclick = options['expired-callback'];
          return 'fixture-widget';
        },
        remove() {}
      };`,
  }));
  await page.goto('/exam-details');
  await openPracticeAgreement(page);
  const widget = page.locator('[data-action="start_exam"]');
  const accept = page.getByLabel('I have read and accept');
  const begin = page.getByRole('button', { name: 'Accept and Begin Exam' });
  await accept.check();
  await expect(begin).toBeDisabled();
  await widget.getByRole('button', { name: 'Verify fixture' }).click();
  await expect(begin).toBeEnabled();
  await accept.uncheck();
  await accept.check();
  await expect(begin).toBeEnabled();
  await expect(widget).toHaveAttribute('data-renders', '1');
  await expect(widget).toHaveAttribute('data-refresh-timeout', 'never');
  await widget.getByRole('button', { name: 'Expire fixture' }).click();
  await expect(begin).toBeDisabled();
  await expect(widget).toHaveAttribute('data-renders', '1');
  await page.locator('.account-verification').getByRole('button', { name: "Try verification again" }).click();
  await expect(widget).toHaveAttribute('data-renders', '2');
  await widget.getByRole('button', { name: 'Verify fixture' }).click();
  await expect(begin).toBeEnabled();
});
