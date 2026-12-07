import type { Page } from '@playwright/test';
import { CLOUDFLARE_DOWNLOAD_BYTES } from '../src/systemtest-helpers';

export async function mockCloudflare(page: Page, fail = false) {
  await page.route('https://speed.cloudflare.com/**', route => {
    if (fail) return route.abort('failed');
    const url = new URL(route.request().url());
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' },
      body: url.searchParams.get('bytes') === String(CLOUDFLARE_DOWNLOAD_BYTES) ? Buffer.alloc(CLOUDFLARE_DOWNLOAD_BYTES) : '' });
  });
}
